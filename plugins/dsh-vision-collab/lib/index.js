/**
 * @deepseek-ai/dsh-vision-collab
 *
 * TRUE multi-model collaboration keeping deepseek as the sole conversation
 * model. Registers a `visionBridge` service consumed by the patched pi-ai
 * adapter: when a request contains image blocks, the adapter asks this bridge
 * to read each image via a separate multimodal model (mimo-v2.5) and replace
 * the image blocks with their text description. deepseek then receives ONLY
 * text and answers — it never receives image bytes (no image_url error), and
 * it alone answers.
 *
 * v0.4: provider failover chain (primary opencode-go endpoint, then any
 * configured fallbacks), promise-based description cache (concurrent readers
 * join one run; failures evict), optional structured-evidence output, and
 * actionable failure placeholders.
 * v0.4.1: injected descriptions carry an explicit provenance prefix so the
 * conversation model treats them as image content instead of user-typed prose.
 * Design inspiration: @liustack/modlens (MIT) — failover chain, promise cache,
 * structured evidence, actionable failures; implemented independently.
 */

import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import z from '@deepseek-ai/schemastery';
import { contentHasImage } from '@deepseek-ai/dsh-llm';
import { installSettingsSection, settingsNamespace } from '@deepseek-ai/dsh-settings';

const name = 'dsh-vision-collab';
const inject = [];

const providerProfile = z.object({
  baseUrl: z.string(),
  model: z.string(),
  apiKeyEnv: z.string(),
  credentialsPath: z.string(),
  timeoutMs: z.number(),
  maxTokens: z.number()
});

const Config = z.object({
  baseUrl: z.string().default('https://opencode.ai/zen/go/v1'),
  model: z.string().default('mimo-v2.5'),
  apiKeyEnv: z.string().default('OPENCODE_GO_API_KEY'),
  credentialsPath: z.string().default(join(homedir(), '.dsh', '.credentials.yaml')),
  timeoutMs: z.number().default(120000),
  maxTokens: z.number().default(4096),
  language: z.string().default('zh'),
  output: z.union(['prose', 'evidence']).default('prose'),
  providers: z.array(providerProfile).default([])
});

function defaults(c){
  return Object.assign({
    baseUrl: 'https://opencode.ai/zen/go/v1',
    model: 'mimo-v2.5',
    apiKeyEnv: 'OPENCODE_GO_API_KEY',
    credentialsPath: join(homedir(), '.dsh', '.credentials.yaml'),
    timeoutMs: 120000,
    maxTokens: 4096,
    language: 'zh',
    output: 'prose',
    providers: []
  }, c || {});
}

/** Settings section backing the plugin-config card: the vision provider and
 * model chosen from the user's configured providers. */
const SectionSchema = z.object({
  provider: z.string(),
  model: z.string()
});

/** Resolve the effective vision endpoint from the card's selection. */
function resolveVisionSelection(sec, cfg, piProviders){
  const providerId = sec && sec.provider;
  const profile = providerId && piProviders ? piProviders[providerId] : void 0;
  return {
    model: (sec && sec.model) || cfg.model,
    apiKeyEnv: (profile && profile.apiKeyEnv) || cfg.apiKeyEnv,
    baseUrl: (profile && profile.baseURL) || cfg.baseUrl
  };
}

/** Read the llm-pi-ai settings section (guarded: no settings service in bare contexts). */
function readPiProviders(ctx){
  try {
    const descriptors = ctx.settings.describe();
    const pi = descriptors.find((d) => d.ns === 'llm-pi-ai');
    return pi && pi.value && pi.value.providers ? pi.value.providers : void 0;
  } catch (e){ return void 0; }
}

// attachmentId -> { promise }. Images are content-addressed, so the same id
// always means the same bytes. Storing the PROMISE (not the string) means
// concurrent steps of one session share a single engine run; failed runs
// evict themselves so a transient failure gets a fresh chance next turn.
const descriptionCache = new Map();
const CACHE_MAX = 128;function cacheGet(id){
  const entry = descriptionCache.get(id);
  return entry ? entry.promise.catch(() => undefined) : undefined;
}
function cacheSet(id, run){
  const existing = descriptionCache.get(id);
  if (existing) return existing.promise;
  const promise = (async () => {
    try {
      return await run();
    } catch (error) {
      if (descriptionCache.get(id)?.promise === promise) descriptionCache.delete(id);
      throw error;
    }
  })();
  descriptionCache.set(id, { promise });
  while (descriptionCache.size > CACHE_MAX) descriptionCache.delete(descriptionCache.keys().next().value);
  return promise;
}

async function tryRead(p){ try { return await readFile(p, 'utf8'); } catch(e){ return ''; } }

function escapeRegExp(s){ return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function parseKeyValue(doc, key){
  const re = new RegExp('^[ \\t]*' + escapeRegExp(key) + '[ \\t]*:[ \\t]*([^\\r\\n#]+)', 'm');
  const m = re.exec(doc);
  return m && m[1] ? m[1].trim().replace(/^["'`]|["'`]$/g, '') : '';
}

async function resolveKey(p){
  if (process.env.DSH_VISION_API_KEY && process.env.DSH_VISION_API_KEY.trim()) return process.env.DSH_VISION_API_KEY.trim();
  if (p.apiKeyEnv && process.env[p.apiKeyEnv] && process.env[p.apiKeyEnv].trim()) return process.env[p.apiKeyEnv].trim();
  const doc = await tryRead(p.credentialsPath);
  if (doc) { const k = parseKeyValue(doc, p.apiKeyEnv); if (k) return k; }
  throw new Error('dsh-vision-collab: no harness provider credential for ' + p.apiKeyEnv);
}

async function attachmentToDataUrl(attachments, block){
  if (!attachments || !block || !block.attachment) return null;
  try {
    const stored = await attachments.readImage(block.attachment);
    const mime = stored && stored.ref ? (stored.ref.mediaType || 'image/png') : 'image/png';
    const b64 = Buffer.from(stored ? (stored.data || []) : []).toString('base64');
    return 'data:' + mime + ';base64,' + b64;
  } catch(e){ return null; }
}

function extractJson(text){
  const s = String(text).trim();
  if (s.startsWith('{')) { try { return JSON.parse(s); } catch(e){} }
  const m = s.match(/\{[\s\S]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch(e){} }
  return null;
}

/** Render structured evidence (output: 'evidence') into an injectable text block. */
function renderEvidence(v){
  const lines = [v.summary || '（无摘要）'];
  const t = v.ocr && typeof v.ocr.full_text === 'string' ? v.ocr.full_text.trim() : '';
  if (t) lines.push('', 'Transcription:', t.length > 4000 ? t.slice(0, 4000) + '…' : t);
  if (Array.isArray(v.layout) && v.layout.length) lines.push('', 'Layout: ' + v.layout.join('; '));
  if (Array.isArray(v.semantics) && v.semantics.length) lines.push('', 'Semantics: ' + v.semantics.join('; '));
  const u = Array.isArray(v.uncertainty) ? v.uncertainty : [];
  if (u.length) lines.push('', 'Uncertain: ' + u.join('; '));
  return lines.join('\n');
}

/** One provider, one image. Retries once on an empty (HTTP 200) reply and
 * falls back to reasoning_content when the gateway answered only in reasoning. */
async function describeOne(p, dataUrl){
  const key = await resolveKey(p);
  const isEvidence = p.output === 'evidence';
  const instruction = isEvidence
    ? 'Read the attached image and return STRICT JSON only (no markdown) with this exact shape: {"summary":"one-paragraph description","ocr":{"full_text":"every visible word transcribed"},"layout":["regions in reading order"],"semantics":["entities and relations"],"uncertainty":["anything uncertain"]}. Answer in ' + p.language + '.'
    : 'Describe the attached image in detail: colors, text, layout, elements, objects, annotations, and category. Answer in ' + p.language + '.';
  const content = [{ type:'text', text: instruction }, { type:'image_url', image_url:{ url:dataUrl } }];
  const endpoint = p.baseUrl.replace(/\/+$/, '') + '/chat/completions';
  const attempt = async () => {
    const ctrl = new AbortController();
    const timer = setTimeout(function(){ ctrl.abort(); }, p.timeoutMs);
    let resp;
    try {
      resp = await fetch(endpoint, {
        method:'POST',
        headers:{ Authorization:'Bearer ' + key, 'Content-Type':'application/json' },
        body: JSON.stringify({ model:p.model, messages:[{ role:'user', content:content }], temperature:0.3, max_tokens:p.maxTokens }),
        signal: ctrl.signal
      });
    } finally { clearTimeout(timer); }
    const body = await resp.json().catch(function(){ return null; });
    if (!resp.ok) throw new Error('vision HTTP ' + resp.status);
    const msg = body && body.choices && body.choices[0] && body.choices[0].message ? body.choices[0].message : null;
    if (msg && typeof msg.content === 'string' && msg.content.trim()) return msg.content.trim();
    if (msg && typeof msg.reasoning_content === 'string' && msg.reasoning_content.trim()) return msg.reasoning_content.trim();
    return null;
  };
  let text = await attempt();
  if (!text) text = await attempt(); // transient empty replies
  if (!text) throw new Error('vision empty');
  if (isEvidence){
    const parsed = extractJson(text);
    if (parsed) return renderEvidence(parsed);
    // The model answered prose despite the JSON instruction; degrade to it.
    return text;
  }
  return text;
}

/** Try the primary provider, then each configured fallback, in order. */
async function describeWithChain(chain, dataUrl){
  const errors = [];
  for (const p of chain){
    try {
      return await describeOne(p, dataUrl);
    } catch (error){
      errors.push(p.model + '@' + p.baseUrl + ': ' + ((error && error.message) || String(error)));
    }
  }
  throw new Error(errors.join(' | '));
}

function imageIdOf(block, message){
  const a = block && block.attachment;
  return (a && (a.attachmentId || a.id)) || ('m' + String(message && message.id || ''));
}

function replaceImagesWithText(message, describeBlock){
  const out = [];
  for (const block of (message && message.content ? message.content : [])) {
    if (block && block.type === 'image') {
      const text = describeBlock(block);
      // collapse consecutive descriptions into one text block
      if (out.length > 0 && out[out.length-1].type === 'text') out[out.length-1] = { type:'text', text: out[out.length-1].text + '\n' + text };
      else out.push({ type:'text', text: text });
    } else if (block && block.type === 'tool-result' && Array.isArray(block.content)) {
      out.push(Object.assign({}, block, { content: replaceImagesWithText({ content: block.content }, describeBlock).content }));
    } else { out.push(block); }
  }
  return Object.assign({}, message, { content: out });
}

function apply(ctx, config){
  const cfg = defaults(config);
  let sectionSource = () => ({ model: cfg.model });
  try {
    installSettingsSection(ctx, settingsNamespace('dsh-vision-collab'), SectionSchema, { model: cfg.model }, {
      setSource: (getter) => { sectionSource = getter; },
      onChange: () => {}
    });
  } catch (e){ /* no settings service: keep the composition defaults */ }
  ctx.provide('visionBridge', async function(req){
    const eff = resolveVisionSelection(sectionSource(), cfg, readPiProviders(ctx));
    const chain = [
      { baseUrl: eff.baseUrl, model: eff.model, apiKeyEnv: eff.apiKeyEnv, credentialsPath: cfg.credentialsPath, timeoutMs: cfg.timeoutMs, maxTokens: cfg.maxTokens, language: cfg.language, output: cfg.output }
    ];
    for (const extra of cfg.providers){
      chain.push(Object.assign({}, chain[0], extra, { language: cfg.language, output: cfg.output }));
    }
    const messages = req && req.messages ? req.messages : [];
    const attachments = req && req.attachments;
    // unique image refs needing description, deduped by attachmentId
    const refs = [];
    const seen = {};
    for (const m of messages){
      if (!m || !Array.isArray(m.content)) continue;
      for (const b of m.content){
        if (b && b.type === 'image' && b.attachment){
          const id = imageIdOf(b, m);
          if (!seen[id]){ seen[id] = true; refs.push({ block:b, message:m, id:id }); }
        }
      }
    }
    // describe each image in its own (parallel) request; one failure only
    // degrades that image to a placeholder with actionable guidance
    const descriptions = new Map();
    await Promise.all(refs.map(async (r) => {
      let description = await cacheGet(r.id);
      if (description === undefined){
        const u = await attachmentToDataUrl(attachments, r.block);
        if (u){
          try {
            description = await cacheSet(r.id, function(){ return describeWithChain(chain, u); });
          } catch (error){
            description = '[图片无法读取: ' + ((error && error.message) || String(error)) + '。可检查视觉端点配置（providers 链）或稍后重试]';
          }
        } else {
          description = '[图片无法读取: attachment 读取失败]';
        }
      }
      descriptions.set(r.id, description);
    }));
    const bridged = messages.map(function(m){
      return replaceImagesWithText(m, function(block){
        const text = descriptions.get(imageIdOf(block, m)) || '(未提供图片描述)';
        // Label the injected text explicitly: without this prefix the model
        // treats the description as user-typed prose and asks for the image
        // path instead of answering from the described content.
        return '[图片内容(已由视觉模型读取并转为文字)] ' + text;
      });
    });
    return { messages: bridged };
  });
}

export { apply, name, inject, Config, resolveVisionSelection };
