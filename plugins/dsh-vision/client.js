// Browser half of the dsh-vision-collab plugin: a plugin-config card that
// selects the vision collaboration model from the user's configured providers.
//
// Hand-written in the lazy-CJS bundle protocol (window.__ModuleLoader__.load
// with a factory receiving require), so no build step; the card is plain
// React.createElement. The dropdowns replicate the harness's own ModelSelect
// (official repo packages/client/ui-model-selection — chip trigger + floating
// menu, design-system tokens). Providers and models come from the USER'S
// CONFIGURED providers (settings section `llm-pi-ai`); the button re-reads
// the selected provider's configured models. The selection is saved to the
// `dsh-vision-collab` settings section ({provider, model}) via settings.mutate.
window.__ModuleLoader__.load({
  id: '@deepseek-ai/dsh-vision-collab',
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });

    const React = require('react');
    const { useEffect, useRef, useState } = React;

    const NS = 'dsh-vision-collab';
    const PI_NS = 'llm-pi-ai';
    const valueOf = (response) => (response && response.result && response.result.value) || response || {};

    // Hover/focus/disabled states cannot live in inline styles; inject a
    // style tag like the harness's own client bundles do. Button styles copy
    // the official PluginCard footer buttons (discard/save) exactly.
    if (!document.getElementById('dsh-vision-collab-card')) {
      const style = document.createElement('style');
      style.id = 'dsh-vision-collab-card';
      style.textContent = [
        '.dshvc-trigger:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}',
        '.dshvc-trigger:disabled{color:var(--dsw-alias-label-dimmed);cursor:default}',
        '.dshvc-trigger:focus-visible{box-shadow:0 0 0 2px var(--dsw-alias-border-l3)}',
        '.dshvc-option:hover:not(:disabled),.dshvc-option:focus-visible{background:var(--dsw-alias-interactive-bg-hover)}',
        '.dshvc-btn{appearance:none;border:1px solid transparent;border-radius:8px;padding:5px 14px;font:inherit;font-size:13px;line-height:1.5;cursor:pointer}',
        '.dshvc-btn:disabled{opacity:.4;cursor:default}',
        '.dshvc-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
        '.dshvc-btn-discard{border-color:var(--dsw-alias-border-l2);background:none;color:var(--dsw-alias-label-secondary)}',
        '.dshvc-btn-discard:hover:not(:disabled){color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-dimmed)}',
        '.dshvc-btn-save{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-3)}'
      ].join('');
      document.head.appendChild(style);
    }

    // --- card chrome styles (built-in PluginCard) ---
    const CARD = { border: '1px solid var(--dsw-alias-border-l2)', background: 'var(--dsw-alias-bg-layer-3)', borderRadius: 12, listStyle: 'none', transition: 'border-color .16s, background .16s' };
    const CARD_OPEN = { background: 'var(--dsw-alias-bg-layer-2)', borderColor: 'var(--dsw-alias-label-dimmed)' };
    const HEADER = { appearance: 'none', width: '100%', font: 'inherit', color: 'inherit', textAlign: 'left', cursor: 'pointer', background: '0 0', border: 0, borderRadius: 12, alignItems: 'center', gap: 12, padding: '14px 16px', display: 'flex' };
    const HEAD_TEXT = { flexDirection: 'column', flex: 1, gap: 4, minWidth: 0, display: 'flex' };
    const NAME = { color: 'var(--dsw-alias-label-primary)', fontSize: 15, fontWeight: 600, lineHeight: 1.4 };
    const DESC = { color: 'var(--dsw-alias-label-tertiary)', fontSize: 13, lineHeight: 1.5 };
    const CHEVRON = { color: 'var(--dsw-alias-label-caption)', flex: 'none', transition: 'transform 120ms ease', display: 'inline-block' };
    const PENDING = { whiteSpace: 'nowrap', background: 'var(--dsw-alias-bg-module-platform)', color: 'var(--dsw-alias-label-secondary)', borderRadius: 999, flex: 'none', padding: '1px 8px', fontSize: 11, fontWeight: 500, lineHeight: '17px' };
    const BODY = { borderTop: '1px solid var(--dsw-alias-border-l2)', margin: '0 16px', paddingBottom: 8 };
    const FIELD = { flexDirection: 'column', gap: 6, padding: '12px 0', display: 'flex' };
    const FIELD_TOP = { borderTop: '1px solid var(--dsw-alias-border-l2)' };
    const LABEL = { minWidth: 0, color: 'var(--dsw-alias-label-primary)', flex: 1, fontSize: 13, fontWeight: 500, lineHeight: 1.5 };
    const HINT = { color: 'var(--dsw-alias-label-tertiary)', margin: 0, fontSize: 12, lineHeight: 1.5 };
    const ERROR = { color: 'var(--dsw-alias-label-error)', margin: 0, fontSize: 12, lineHeight: 1.5, flex: 1, minWidth: 0 };
    const FOOTER = { borderTop: '1px solid var(--dsw-alias-border-l2)', justifyContent: 'flex-end', alignItems: 'center', gap: 8, padding: '12px 0 4px', display: 'flex' };

    // --- dropdown styles (official ModelSelect: chip trigger + floating menu) ---
    const TRIGGER = { display: 'flex', alignItems: 'center', gap: 4, minWidth: 0, height: 28, padding: '0 4px 0 8px', border: 'none', borderRadius: 24, outline: 'none', background: 'transparent', color: 'var(--dsw-alias-label-secondary)', fontSize: 13, lineHeight: '20px', fontWeight: 500, cursor: 'pointer' };
    const MENU = { position: 'absolute', top: 'calc(100% + 8px)', left: 0, zIndex: 20, display: 'flex', flexDirection: 'column', width: '100%', maxHeight: 280, overflow: 'hidden', padding: 4, border: '1px solid var(--dsw-alias-border-inverted)', borderRadius: 12, background: 'var(--dsw-specific-menu)', boxShadow: 'var(--dsw-shadow-lv3)', color: 'var(--dsw-alias-label-primary)' };
    const OPTION = { display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 38, padding: '6px 8px', border: 'none', borderRadius: 10, outline: 'none', background: 'transparent', color: 'inherit', textAlign: 'left', cursor: 'pointer', font: 'inherit' };
    const OPTION_LABEL = { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 14, fontWeight: 500, lineHeight: '20px' };
    const EMPTY = { padding: 10, color: 'var(--dsw-alias-label-tertiary)', fontSize: 13, lineHeight: '20px' };

    function Dropdown({ value, options, placeholder, onChange, disabled }) {
      const [open, setOpen] = useState(false);
      const ref = useRef(null);
      useEffect(() => {
        if (!open) return;
        const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
        const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
        document.addEventListener('mousedown', onDoc);
        document.addEventListener('keydown', onKey);
        return () => {
          document.removeEventListener('mousedown', onDoc);
          document.removeEventListener('keydown', onKey);
        };
      }, [open]);
      const selected = options.find((o) => o.id === value);
      return React.createElement('div', { ref, style: { position: 'relative', minWidth: 0, flex: 1 } },
        React.createElement('button', {
          type: 'button',
          className: 'dshvc-trigger',
          disabled,
          'aria-expanded': open,
          style: Object.assign({}, TRIGGER, { width: '100%' }),
          onClick: () => setOpen(!open)
        },
          React.createElement('span', { style: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, selected ? selected.label : placeholder),
          React.createElement('span', { style: Object.assign({}, CHEVRON, open ? { transform: 'rotate(180deg)' } : null) }, '▾')
        ),
        open ? React.createElement('div', { style: MENU },
          React.createElement('div', { style: { minHeight: 0, overflowY: 'auto' } },
            options.length === 0
              ? React.createElement('div', { style: EMPTY }, '无可用选项')
              : options.map((o) => React.createElement('button', {
                  key: o.id,
                  type: 'button',
                  className: 'dshvc-option',
                  style: Object.assign({}, OPTION, o.id === value ? { background: 'var(--dsw-alias-interactive-bg-hover)' } : null),
                  onClick: () => { onChange(o.id); setOpen(false); }
                },
                  React.createElement('span', { style: OPTION_LABEL }, o.label),
                  o.id === value ? React.createElement('span', { style: { flex: '0 0 auto', color: 'var(--dsw-alias-label-caption)' } }, '✓') : null
                ))
          )
        ) : null
      );
    }

    function VisionModelCard(props) {
      const api = props.api || (props.injected && props.injected.api);
      const [open, setOpen] = useState(false);
      const [providers, setProviders] = useState([]);
      const [providerModels, setProviderModels] = useState({});
      const [provider, setProvider] = useState('');
      const [model, setModel] = useState('');
      const [saved, setSaved] = useState({ provider: '', model: '' });
      const [error, setError] = useState('');
      const [loading, setLoading] = useState(false);
      const [reading, setReading] = useState(false);
      const [readResult, setReadResult] = useState('');

      // Providers and models come from the USER'S CONFIGURATION only: the
      // `llm-pi-ai` settings section (settings.yaml). The provider dropdown
      // lists exactly the configured providers (their dict keys), and the
      // model dropdown lists that provider's configured models.
      const loadAll = async () => {
        const settingsResponse = await api.settings.describe({});
        const settingsValue = valueOf(settingsResponse);
        const namespaces = (settingsValue && settingsValue.namespaces) || [];
        const piDescriptor = namespaces.find((d) => d.ns === PI_NS);
        const piProviders = (piDescriptor && piDescriptor.value && piDescriptor.value.providers) || {};
        const providers = Object.keys(piProviders).map((id) => ({
          id,
          name: (piProviders[id] && piProviders[id].displayName) || id
        }));
        const byId = {};
        for (const id of Object.keys(piProviders)) {
          byId[id] = (piProviders[id] && piProviders[id].models) || [];
        }
        const descriptor = namespaces.find((d) => d.ns === NS);
        const current = (descriptor && descriptor.value) || {};
        return { providers, providerModels: byId, current };
      };

      useEffect(() => {
        let alive = true;
        if (!api) return;
        (async () => {
          setLoading(true);
          try {
            const { providers, providerModels, current } = await loadAll();
            if (!alive) return;
            setProviders(providers);
            setProviderModels(providerModels);
            setProvider(current.provider || '');
            setModel(current.model || '');
            setSaved({ provider: current.provider || '', model: current.model || '' });
            if (providers.length === 0) setError('未发现已配置的供应商（设置 → 模型 中添加）。');
          } catch (e) {
            if (alive) setError(String((e && e.message) || e));
          } finally {
            if (alive) setLoading(false);
          }
        })();
        return () => { alive = false; };
      }, []);

      const providerOptions = providers.map((p) => ({ id: p.id, label: p.name || p.id }));
      const modelOptions = (providerModels[provider] || []).map((m) => ({ id: m.id, label: m.name || m.id }));
      const changed = provider !== saved.provider || model !== saved.model;
      const canSave = changed && provider !== '' && model !== '' && !reading;

      const readProviderModels = async () => {
        if (!provider) return;
        setReading(true);
        setError('');
        setReadResult('');
        const started = Date.now();
        try {
          const { providers, providerModels } = await loadAll();
          setProviders(providers);
          setProviderModels(providerModels);
          const count = (providerModels[provider] || []).length;
          // Keep the loading state visible long enough to be perceived, then
          // report the outcome instead of silently flashing back.
          const elapsed = Date.now() - started;
          if (elapsed < 400) await new Promise((r) => setTimeout(r, 400 - elapsed));
          if (count === 0) setError('该供应商配置中没有声明模型。');
          else setReadResult('已读取 ' + count + ' 个模型');
        } catch (e) {
          const elapsed = Date.now() - started;
          if (elapsed < 400) await new Promise((r) => setTimeout(r, 400 - elapsed));
          setError(String((e && e.message) || e));
        } finally {
          setReading(false);
        }
      };

      const save = async () => {
        setError('');
        try {
          await api.settings.mutate({
            ns: NS,
            ops: [
              { op: 'set', path: ['provider'], value: provider },
              { op: 'set', path: ['model'], value: model }
            ]
          });
          setSaved({ provider, model });
        } catch (e) {
          setError(String((e && e.message) || e));
        }
      };
      const discard = () => {
        setProvider(saved.provider);
        setModel(saved.model);
        setError('');
        setReadResult('');
      };

      return React.createElement('li', { style: Object.assign({}, CARD, open ? CARD_OPEN : null) },
        React.createElement('button', {
          type: 'button',
          style: HEADER,
          'aria-expanded': open,
          onClick: () => setOpen(!open)
        },
          React.createElement('span', { style: HEAD_TEXT },
            React.createElement('span', { style: NAME }, '视觉协同模型'),
            React.createElement('span', { style: DESC }, '选择用于读取图片的多模态模型（来自已配置的供应商）。')
          ),
          changed ? React.createElement('span', { style: PENDING }, '未保存') : null,
          React.createElement('span', { style: Object.assign({}, CHEVRON, open ? { transform: 'rotate(180deg)' } : null) }, '▾')
        ),
        open ? React.createElement('div', { style: BODY },
          React.createElement('div', { style: Object.assign({}, FIELD) },
            React.createElement('span', { style: LABEL }, '供应商'),
            React.createElement(Dropdown, {
              value: provider,
              options: providerOptions,
              placeholder: '选择供应商',
              disabled: loading,
              onChange: (id) => { setProvider(id); setModel(''); setReadResult(''); }
            })
          ),
          React.createElement('div', { style: Object.assign({}, FIELD, FIELD_TOP) },
            React.createElement('span', { style: LABEL }, '模型'),
            React.createElement('div', { style: { display: 'flex', gap: 8, alignItems: 'center' } },
              React.createElement(Dropdown, {
                value: model,
                options: modelOptions,
                placeholder: '选择模型',
                disabled: loading || reading || !provider,
                onChange: setModel
              }),
              React.createElement('button', {
                type: 'button',
                className: 'dshvc-btn dshvc-btn-discard',
                style: { whiteSpace: 'nowrap' },
                disabled: reading || !provider,
                onClick: readProviderModels
              }, reading ? '读取中…' : '读取该供应商的模型')
            ),
            React.createElement('p', { style: readResult ? Object.assign({}, HINT, { color: 'var(--dsw-alias-label-secondary)' }) : HINT }, readResult || '模型来自你的配置（设置 → 模型）。请选择多模态模型。')
          ),
          error ? React.createElement('p', { style: Object.assign({}, ERROR, { marginTop: 8 }) }, error) : null,
          React.createElement('div', { style: FOOTER },
            React.createElement('button', {
              type: 'button',
              className: 'dshvc-btn dshvc-btn-discard',
              disabled: !changed,
              onClick: discard
            }, '撤销'),
            React.createElement('button', {
              type: 'button',
              className: 'dshvc-btn dshvc-btn-save',
              disabled: !canSave,
              onClick: save
            }, '保存')
          )
        ) : null
      );
    }

    const name = 'dsh-vision-collab-client';
    const inject = ['connection', 'slots'];

    function apply(ctx) {
      if (!ctx.slots) return;
      // Defer until the settings section declares the slot (the built-in
      // cards register through the same delayed inject).
      ctx.slots.inject('settings.plugin.item', function* () {
        yield ctx.slots.register({
          name: 'settings.plugin.item',
          id: 'dsh-vision-collab',
          order: 30,
          inject: () => ({ api: ctx.connection.api })
        }, VisionModelCard);
      });
    }

    module.exports = { name, inject, apply };
    return module.exports;
  }
});
