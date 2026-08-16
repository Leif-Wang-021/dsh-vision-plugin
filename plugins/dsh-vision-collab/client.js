// Browser half of the dsh-vision-collab plugin: a plugin-config card that
// selects the vision collaboration model from the user's configured providers.
//
// Hand-written in the lazy-CJS bundle protocol (window.__ModuleLoader__.load
// with a factory receiving require), so no build step; the card is plain
// React.createElement. It reads/writes the `dsh-vision-collab` settings
// section ({provider, model}) and lists providers/models through the harness
// connection RPCs (llm.providers / llm.models / settings.describe/mutate).
window.__ModuleLoader__.load({
  id: '@deepseek-ai/dsh-vision-collab',
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });

    const React = require('react');
    const { useEffect, useState } = React;

    const NS = 'dsh-vision-collab';
    const valueOf = (response) => (response && response.result && response.result.value) || response || [];

    function VisionModelCard(props) {
      const api = props.api || (props.injected && props.injected.api);
      const [groups, setGroups] = useState([]);
      const [provider, setProvider] = useState('');
      const [model, setModel] = useState('');
      const [saved, setSaved] = useState({ provider: '', model: '' });
      const [error, setError] = useState('');

      useEffect(() => {
        let alive = true;
        if (!api) return;
        (async () => {
          try {
            const [providersResponse, modelsResponse, settingsResponse] = await Promise.all([
              api.llm.providers({}),
              api.llm.models({}),
              api.settings.describe({})
            ]);
            if (!alive) return;
            const modelsValue = valueOf(modelsResponse);
            const list = (modelsValue && modelsValue.groups) || [];
            setGroups(list);
            const descriptors = valueOf(settingsResponse);
            const descriptor = (Array.isArray(descriptors) ? descriptors : []).find((d) => d.ns === NS);
            const current = (descriptor && descriptor.value) || {};
            setProvider(current.provider || '');
            setModel(current.model || '');
            setSaved({ provider: current.provider || '', model: current.model || '' });
          } catch (e) {
            if (alive) setError(String((e && e.message) || e));
          }
        })();
        return () => { alive = false; };
      }, []);

      const currentModels = (groups.find((g) => g.id === provider) || { models: [] }).models || [];
      const changed = provider !== saved.provider || model !== saved.model;
      const selectStyle = { width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid #8888', background: 'transparent', color: 'inherit' };
      const labelStyle = { display: 'block', fontSize: 12, opacity: 0.7, marginBottom: 4 };
      const rowStyle = { marginBottom: 10 };
      const buttonStyle = { padding: '6px 14px', borderRadius: 6, border: '1px solid #8888', background: 'transparent', color: 'inherit', marginRight: 8, cursor: 'pointer' };
      const cardStyle = { padding: 12, borderRadius: 8, border: '1px solid #8884', marginBottom: 10 };
      const titleStyle = { fontSize: 14, fontWeight: 600, marginBottom: 4 };
      const descriptionStyle = { fontSize: 12, opacity: 0.7, marginBottom: 10 };

      const save = async () => {
        try {
          await api.settings.mutate({
            ns: NS,
            ops: [
              { op: 'set', path: ['provider'], value: provider },
              { op: 'set', path: ['model'], value: model }
            ]
          });
          setSaved({ provider, model });
          setError('');
        } catch (e) {
          setError(String((e && e.message) || e));
        }
      };
      const discard = () => {
        setProvider(saved.provider);
        setModel(saved.model);
      };

      return React.createElement('div', { style: cardStyle },
        React.createElement('div', { style: titleStyle }, '视觉协同模型'),
        React.createElement('div', { style: descriptionStyle }, '选择用于读取图片的多模态模型（来自已配置的供应商）。'),
        React.createElement('div', { style: rowStyle },
          React.createElement('label', { style: labelStyle }, '供应商'),
          React.createElement('select', {
            style: selectStyle,
            value: provider,
            onChange: (e) => { setProvider(e.target.value); setModel(''); }
          },
            React.createElement('option', { value: '' }, '（默认 opencode-go）'),
            groups.map((g) => React.createElement('option', { key: g.id, value: g.id }, g.name || g.id))
          )
        ),
        React.createElement('div', { style: rowStyle },
          React.createElement('label', { style: labelStyle }, '模型'),
          React.createElement('select', {
            style: selectStyle,
            value: model,
            onChange: (e) => setModel(e.target.value)
          },
            React.createElement('option', { value: '' }, '（默认 mimo-v2.5）'),
            currentModels.map((m) => React.createElement('option', { key: m.id, value: m.id }, m.name || m.id))
          )
        ),
        error ? React.createElement('div', { style: { color: '#e5534b', fontSize: 12, marginBottom: 8 } }, error) : null,
        React.createElement('button', { style: buttonStyle, disabled: !changed, onClick: save }, '保存'),
        React.createElement('button', { style: buttonStyle, disabled: !changed, onClick: discard }, '撤销')
      );
    }

    const name = 'dsh-vision-collab-client';
    const inject = ['api', 'slots'];

    function apply(ctx) {
      if (!ctx.slots) return;
      ctx.slots.register({
        name: 'settings.plugin.item',
        id: 'dsh-vision-collab',
        order: 30,
        inject: () => ({ api: ctx.api })
      }, VisionModelCard);
    }

    module.exports = { name, inject, apply };
    return module.exports;
  }
});
