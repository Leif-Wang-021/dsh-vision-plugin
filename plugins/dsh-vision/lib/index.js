/**
 * @deepseek-ai/dsh-vision
 *
 * Shareable vision capability plugin for DeepSeek Harness.
 *
 * The harness's chat model (e.g. deepseek-v4-flash) is text-only and cannot
 * read image pixels. This plugin exposes an `image_vision` tool that sends the
 * requested image(s) to a multimodal chat model over an OpenAI-compatible
 * `/chat/completions` endpoint and returns a plain-text description the text
 * model can reason over.
 *
 * Credentials come from the HARNESS OWNER's own provider environment — NOT from
 * cc-switch, NOT from the Codex CLI, and NOT from any local relay. Resolution
 * order (all harness-native, all local-only):
 *   1. env var  OPENCODE_GO_API_KEY      (the active Harness provider's keyEnv)
 *   2. the Harness credentials store      ($DSH_HOME/.credentials.yaml)
 * baseUrl and model default to the active Harness OpenAI-compatible provider;
 * they can be overridden per deployment via plugin config or the env vars
 * DSH_VISION_BASE_URL / DSH_VISION_MODEL / DSH_VISION_API_KEY.
 *
 * v0.4: provider failover chain (`providers` config). Design inspiration:
 * @liustack/modlens (MIT) — implemented independently.
 */

import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import z from "@deepseek-ai/schemastery";
import { HarnessError } from "@deepseek-ai/dsh-llm";
import { defineTool } from "@deepseek-ai/dsh-tools";

const name = "dsh-vision";

const inject = ["tools"];

const MIME = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  ico: "image/x-icon",
  tiff: "image/tiff",
  svg: "image/svg+xml"
};

const MAX_BYTES = 12 * 1024 * 1024;

const HARNESS_KEY_ENV = "OPENCODE_GO_API_KEY";

const providerProfile = z.object({
  baseUrl: z.string(),
  model: z.string(),
  apiKeyEnv: z.string(),
  credentialsPath: z.string(),
  timeoutMs: z.number(),
  maxTokens: z.number()
});

const Config = z.object({
  baseUrl: z.string().default("https://opencode.ai/zen/go/v1"),
  model: z.string().default("mimo-v2.5"),
  apiKeyEnv: z.string().default(HARNESS_KEY_ENV),
  credentialsPath: z.string().default(join(homedir(), ".dsh", ".credentials.yaml")),
  timeoutMs: z.number().default(120000),
  maxTokens: z.number().default(4096),
  apiKey: z.string().default(""),
  providers: z.array(providerProfile).default([])
});

function defaults(c) {
  return {
    baseUrl: c.baseUrl ?? process.env.DSH_VISION_BASE_URL ?? "https://opencode.ai/zen/go/v1",
    model: c.model ?? process.env.DSH_VISION_MODEL ?? "mimo-v2.5",
    apiKeyEnv: c.apiKeyEnv ?? HARNESS_KEY_ENV,
    credentialsPath: c.credentialsPath ?? join(homedir(), ".dsh", ".credentials.yaml"),
    timeoutMs: c.timeoutMs ?? 120000,
    maxTokens: c.maxTokens ?? 4096,
    apiKey: c.apiKey ?? "",
    providers: c.providers ?? []
  };
}

function defaultQuestion() {
  return "Describe the image(s) in detail: colors, text, layout, elements, and UI state. " +
    "Then state what category each image belongs to (e.g. photo / screenshot / chart / document / ID photo / poster / portrait / landscape / etc.). Answer in Chinese.";
}

async function tryRead(path) {
  try { return await readFile(path, "utf8"); } catch { return ""; }
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseKeyValue(doc, key) {
  const re = new RegExp("^[ \t]*" + escapeRegExp(key) + "[ \t]*:[ \t]*([^\r\n#]+)", "m");
  const m = re.exec(doc);
  return m && m[1] ? m[1].trim().replace(/^['"`]|[\'"`]$/g, "") : "";
}

async function resolveKey(config) {
  if (config.apiKey) return config.apiKey;
  if (process.env.DSH_VISION_API_KEY && process.env.DSH_VISION_API_KEY.trim()) return process.env.DSH_VISION_API_KEY.trim();
  const envValue = process.env[config.apiKeyEnv];
  if (envValue && envValue.trim()) return envValue.trim();
  const doc = await tryRead(config.credentialsPath);
  if (doc) {
    const found = parseKeyValue(doc, config.apiKeyEnv);
    if (found) return found;
  }
  throw new Error("image_vision: harness provider credential not found. Set env " + config.apiKeyEnv +
    " (or DSH_VISION_API_KEY), or store it in the Harness credentials file.");
}

function extOf(path) {
  const idx = path.lastIndexOf(".");
  return idx < 0 ? "" : path.slice(idx + 1).toLowerCase();
}

async function encodeImage(path) {
  const ext = extOf(String(path));
  const mime = MIME[ext] ?? "image/png";
  const info = await stat(path).catch(() => null);
  if (!info || !info.isFile()) {
    throw new Error("image_vision: image not found or not a file: " + path);
  }
  if (info.size > MAX_BYTES) {
    throw new Error("image_vision: image too large (" + info.size + " bytes > " + MAX_BYTES + " limit): " + path);
  }
  const bytes = await readFile(path);
  return "data:" + mime + ";base64," + bytes.toString("base64");
}

async function callVision(config, imagePaths, question) {
  const key = await resolveKey(config);
  const content = [{ type: "text", text: question }];
  for (const p of imagePaths) {
    content.push({ type: "image_url", image_url: { url: await encodeImage(p) } });
  }
  const chain = [
    { baseUrl: config.baseUrl, model: config.model, apiKeyEnv: config.apiKeyEnv, credentialsPath: config.credentialsPath, timeoutMs: config.timeoutMs, maxTokens: config.maxTokens }
  ];
  for (const extra of config.providers) {
    chain.push(Object.assign({}, chain[0], extra));
  }
  const attempt = async (provider) => {
    const endpoint = provider.baseUrl.replace(/\/+$/, "") + "/chat/completions";
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), provider.timeoutMs);
    let resp;
    try {
      resp = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Authorization": "Bearer " + key,
          "Content-Type": "application/json",
          "User-Agent": "dsh-vision/0.4"
        },
        body: JSON.stringify({
          model: provider.model,
          messages: [{ role: "user", content }],
          temperature: 0.3,
          max_tokens: provider.maxTokens
        }),
        signal: controller.signal
      });
    } finally {
      clearTimeout(timer);
    }
    const body = await resp.json().catch(() => null);
    if (!resp.ok) {
      throw new Error("image_vision: request failed HTTP " + resp.status + " from " + provider.baseUrl + ": " +
        (body ? JSON.stringify(body).slice(0, 500) : resp.statusText));
    }
    const msg = body && body.choices && body.choices[0] && body.choices[0].message ? body.choices[0].message : null;
    if (msg && typeof msg.content === "string" && msg.content.trim()) return msg.content.trim();
    if (msg && typeof msg.reasoning_content === "string" && msg.reasoning_content.trim()) return msg.reasoning_content.trim();
    return null;
  };
  const errors = [];
  for (const provider of chain) {
    try {
      let text = await attempt(provider);
      if (!text) text = await attempt(provider); // transient empty replies
      if (typeof text === "string" && text.length > 0) return text;
      errors.push(provider.model + "@" + provider.baseUrl + ": empty reply");
    } catch (error) {
      errors.push(provider.model + "@" + provider.baseUrl + ": " + (error instanceof Error ? error.message : String(error)));
    }
  }
  throw new Error("image_vision: all vision providers failed (" + errors.join(" | ") + ")");
}

function apply(ctx, config = {}) {
  const cfg = defaults(config);
  ctx.tools.register(defineTool({
    name: "image_vision",
    description: "Describe the visual content of one or more image files by asking a multimodal chat model. " +
      "Use this whenever you need to know what an image actually shows (text, colors, layout, objects, annotations, category, etc.) but the current model cannot see images. " +
      "Pass absolute or workspace-relative file paths; optionally give a specific 'question'. " +
      "Returns a plain-text description of each image.",
    parameters: {
      image_paths: {
        type: "array",
        items: { type: "string" },
        description: "One or more paths to the image files to describe.",
        required: true
      },
      question: {
        type: "string",
        description: "Optional specific question to ask about the image(s). Defaults to a detailed general description plus a category guess."
      }
    },
    output: {
      schema: {
        type: "object",
        properties: { description: { type: "string", required: true } },
        additionalProperties: false
      },
      render: (_args, value) => [{ type: "text", text: value.description }]
    },
    async execute(args) {
      const paths = Array.isArray(args.image_paths) ? args.image_paths.map(String) : [String(args.image_paths)];
      if (paths.length === 0) throw new Error("image_vision: expected at least one image_paths entry");
      const question = typeof args.question === "string" && args.question.trim() ? args.question : defaultQuestion();
      try {
        const description = await callVision(cfg, paths, question);
        return { description };
      } catch (error) {
        if (error instanceof HarnessError) throw error;
        throw new HarnessError(error instanceof Error ? error.message : String(error), "VISION_FAILED");
      }
    }
  }));
}

export { apply, name, inject, Config };
