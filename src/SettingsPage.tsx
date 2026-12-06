import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { aiProviders, isAiProvider, type AiProvider, type AiSettings } from '../shared/ai-providers';
import type { AiConsent } from '../shared/contracts';
import { aiApi, ApiError, api, message } from './api';
import { ReadingSettings, type ReadingSettingsProps } from './ReadingSettings';
import { afterOverlayExit, setOverlayOrigin } from './motion';

type Feedback = { text: string; error?: boolean };
const aiSettingsPath = '/ai/settings';
const connectionMessage = (error: unknown) => error instanceof ApiError && error.code === 'NOT_FOUND'
  ? '当前运行的服务还没有 AI 接入设置功能。请重启外刊学习助手的本地服务，再重试。'
  : message(error);

type Draft = { id?: string; provider: AiProvider; model: string };
const newDraft = (provider: AiProvider = 'deepseek'): Draft => ({ provider, model: aiProviders[provider].models[0] });

function AiConnection({ onActiveProvider }: { onActiveProvider: (provider?: AiProvider) => void }) {
  const [config, setConfig] = useState<AiSettings>();
  const [draft, setDraft] = useState<Draft>();
  const [editorOpen, setEditorOpen] = useState(false);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [feedback, setFeedback] = useState<Feedback>();
  const dialog = useRef<HTMLDialogElement>(null);
  const editorTrigger = useRef<HTMLButtonElement>(null);
  const cancelEditorExit = useRef<() => void>(undefined);
  const restoreEditorFocus = useRef(false);
  const providerSelect = useRef<HTMLSelectElement>(null);
  const modelSelect = useRef<HTMLSelectElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const active = config?.profiles.find(({ id }) => id === config.activeId);
  const editing = Boolean(draft?.id);

  useEffect(() => {
    const controller = new AbortController();
    setFeedback(undefined);
    void api<AiSettings>(aiSettingsPath, { signal: controller.signal }).then((value) => {
      if (controller.signal.aborted) return;
      setConfig(value);
    }, (error) => {
      if (!controller.signal.aborted) setFeedback({ text: connectionMessage(error), error: true });
    });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => { onActiveProvider(active?.provider); }, [active?.provider, onActiveProvider]);

  useLayoutEffect(() => {
    if (!editorOpen) return;
    const panel = dialog.current;
    panel?.showModal();
    if (panel) setOverlayOrigin(panel, editorTrigger.current?.getBoundingClientRect());
    (editing ? modelSelect : providerSelect).current?.focus();
  }, [editing, editorOpen]);

  useEffect(() => () => cancelEditorExit.current?.(), []);

  useLayoutEffect(() => {
    if (editorOpen || busy || !restoreEditorFocus.current) return;
    restoreEditorFocus.current = false;
    editorTrigger.current?.focus({ preventScroll: true });
  }, [busy, editorOpen]);

  function edit(value: Draft, trigger: HTMLButtonElement) {
    cancelEditorExit.current?.();
    restoreEditorFocus.current = false;
    editorTrigger.current = trigger;
    setKey('');
    setFeedback(undefined);
    setDraft(value);
    setEditorOpen(true);
  }

  function closeEditor() {
    dialog.current?.close();
    restoreEditorFocus.current = true;
    setEditorOpen(false);
    cancelEditorExit.current = afterOverlayExit(dialog.current, () => setDraft(undefined));
    setKey('');
    setFeedback(undefined);
  }

  async function change(action: 'save' | 'remove' | 'test' | 'activate', id?: string) {
    if (busy) return;
    if (action === 'remove' && !window.confirm('删除这套 AI 配置及其密钥？')) return;
    setBusy(true);
    setFeedback({ text: { save: '正在保存…', remove: '正在删除…', test: '正在测试连接…', activate: '正在切换…' }[action] });
    try {
      if (action === 'test') {
        await api(aiSettingsPath + '/test', { method: 'POST', body: { id } });
      } else {
        const value = action === 'save' && draft
          ? await api<AiSettings>(aiSettingsPath, {
              method: 'PUT', body: { id: draft.id, provider: draft.provider, model: draft.model.trim(),
                ...(key.trim() ? { apiKey: key.trim() } : {}) },
            })
          : action === 'activate'
            ? await api<AiSettings>(aiSettingsPath + '/active', { method: 'PUT', body: { id } })
            : await api<AiSettings>(aiSettingsPath + '/profiles/' + encodeURIComponent(id ?? ''), { method: 'DELETE' });
        setConfig(value);
        if (action === 'save') closeEditor();
        if (action === 'remove') requestAnimationFrame(() => addButton.current?.focus());
      }
      setFeedback({ text: { save: '配置已保存。', remove: '配置已删除。', test: '连接测试通过。', activate: '已切换 AI 接入。' }[action] });
    } catch (error) {
      setFeedback({ text: connectionMessage(error), error: true });
    } finally { setBusy(false); }
  }

  return <section className="settings-section" aria-labelledby="ai-settings-heading">
    <h2 id="ai-settings-heading" tabIndex={-1}>AI 接入</h2>
    {config && <div className="settings-form">
      {config.profiles.length === 0 ? <p className="settings-empty">当前无保存的配置</p> : <label><span id="ai-current-label">当前接入</span>
        <select aria-labelledby="ai-current-label" value={config.activeId ?? ''} disabled={busy}
          onChange={(event) => void change('activate', event.target.value)}>
          <option value="" disabled>请选择一套配置</option>
          {config.profiles.map((profile) => {
            const matching = config.profiles.filter(({ provider, model }) => provider === profile.provider && model === profile.model);
            const suffix = matching.length > 1 ? `（${matching.indexOf(profile) + 1}）` : '';
            return <option key={profile.id} value={profile.id}>
              {aiProviders[profile.provider].label} · {profile.model}{suffix}
            </option>;
          })}
        </select>
      </label>}
      <div className="settings-actions">
        <button ref={addButton} type="button" onClick={(event) => edit(newDraft(), event.currentTarget)} disabled={busy}>新增配置</button>
        {active && <>
          <button type="button" onClick={(event) => edit(active, event.currentTarget)} disabled={busy}>编辑配置</button>
          <button type="button" onClick={() => void change('test', active.id)} disabled={busy}>测试连接</button>
          <button type="button" className="quiet" onClick={() => void change('remove', active.id)} disabled={busy}>删除配置</button>
        </>}
      </div>
    </div>}
    <dialog ref={dialog} className="settings-profile-dialog" aria-labelledby="ai-profile-heading"
      inert={!editorOpen} aria-hidden={editorOpen ? undefined : true}
      onCancel={(event) => { event.preventDefault(); if (!busy) closeEditor(); }}>
      <h2 id="ai-profile-heading">{editing ? '编辑 AI 配置' : '新增 AI 配置'}</h2>
      {draft && <form className="settings-form" onSubmit={(event) => { event.preventDefault(); void change('save'); }}>
        <label><span id="ai-provider-label">厂商</span>
          <select ref={providerSelect} aria-labelledby="ai-provider-label" value={draft.provider} disabled={busy || Boolean(draft.id)}
            onChange={(event) => { if (isAiProvider(event.target.value)) { setDraft(newDraft(event.target.value)); setKey(''); } }}>
            {Object.entries(aiProviders).map(([id, provider]) => <option key={id} value={id}>{provider.label}</option>)}
          </select>
        </label>
        <label><span id="ai-model-label">模型名称</span>
          <select ref={modelSelect} aria-labelledby="ai-model-label"
            value={aiProviders[draft.provider].models.some((model) => model === draft.model) ? draft.model : ''}
            disabled={busy} onChange={(event) => setDraft({ ...draft, model: event.target.value })}>
            {aiProviders[draft.provider].models.map((model) => <option key={model} value={model}>{model}</option>)}
            <option value="">自定义模型</option>
          </select>
        </label>
        {!aiProviders[draft.provider].models.some((model) => model === draft.model) && <label>自定义模型名称
          <input value={draft.model} required disabled={busy} maxLength={120}
            onChange={(event) => setDraft({ ...draft, model: event.target.value })} />
        </label>}
        <label>API 密钥
          <input type="password" autoComplete="new-password" value={key} required={!draft.id}
            disabled={busy} maxLength={512} placeholder={draft.id ? '留空保留现有密钥' : undefined}
            onChange={(event) => setKey(event.target.value)} />
        </label>
        {feedback && <p className="settings-feedback" role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
        <div className="settings-actions dialog-actions">
          <button type="button" onClick={closeEditor} disabled={busy}>取消</button>
          <button className="primary" aria-disabled={busy} disabled={!draft.model.trim() || (!draft.id && !key.trim())}>
            {busy ? '正在保存…' : feedback?.error ? '重试保存配置' : '保存配置'}
          </button>
        </div>
      </form>}
    </dialog>
    {!config && !feedback && <p role="status">正在读取接入设置…</p>}
    {!editorOpen && feedback && <p className="settings-feedback" role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
    {!config && feedback?.error && <button onClick={() => setAttempt(attempt + 1)}>重试读取接入设置</button>}
  </section>;
}

function AiPermission({ provider }: { provider?: AiProvider }) {
  const [consent, setConsent] = useState<AiConsent>();
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [feedback, setFeedback] = useState<Feedback>();
  useEffect(() => {
    if (!provider) return;
    const controller = new AbortController();
    setFeedback(undefined);
    void aiApi.consent(controller.signal).then((value) => {
      if (controller.signal.aborted) return;
      if ((value.provider ?? 'deepseek') === provider) setConsent(value);
      else setFeedback({ text: '当前 AI 接入已切换，请刷新设置页。', error: true });
    }, (error) => {
      if (!controller.signal.aborted) setFeedback({ text: message(error), error: true });
    });
    return () => controller.abort();
  }, [attempt, provider]);
  async function update() {
    if (!consent || busy) return;
    setBusy(true);
    setFeedback(undefined);
    try {
      const value = await aiApi.saveConsent({ ...consent, granted: !consent.granted }, new AbortController().signal);
      setConsent(value);
      setFeedback({ text: value.granted ? '已允许发送所选内容。' : '已取消发送授权。' });
    } catch (error) { setFeedback({ text: message(error), error: true }); }
    finally { setBusy(false); }
  }
  return <section className="settings-section">
    <h2 id="ai-consent-settings-heading" tabIndex={-1}>文章内容发送权限</h2>
    {provider ? <p id="ai-permission-description">打开后，使用 AI 解释时会向 {aiProviders[provider].label} 发送原句，解释词义时也会发送所选词或短语。关闭后，停止发送新的文章内容，已保存的解释仍可查看。</p>
      : <p>启用 AI 接入后，可在这里管理该厂商的文章发送权限。</p>}
    {consent ? <button type="button" className="settings-switch" role="switch" aria-label="允许发送文章内容"
      aria-checked={consent.granted} aria-disabled={busy} aria-describedby="ai-permission-description"
      onClick={() => void update()}>
      <span className="settings-switch-track" aria-hidden="true" />
      <span aria-hidden="true">{consent.granted ? '已允许发送' : '不允许发送'}</span>
    </button> : provider && !feedback && <p role="status">正在读取授权状态…</p>}
    {busy && <p className="settings-feedback" role="status">正在保存…</p>}
    {feedback && <p className={feedback.error ? 'settings-feedback' : 'screen-reader-only'}
      role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
    {!consent && feedback?.error && <button onClick={() => setAttempt(attempt + 1)}>重试读取授权状态</button>}
  </section>;
}

export function SettingsPage(props: ReadingSettingsProps) {
  const [activeProvider, setActiveProvider] = useState<AiProvider>();
  return <section className="settings-page">
    <header className="row overview-heading"><h1>设置</h1></header>
    <div className="overview-content settings-layout">
      <section className="settings-section">
        <h2 id="reading-settings-heading" tabIndex={-1}>外观与阅读</h2>
        <div className="settings-reading">
          <ReadingSettings {...props} full />
          <div className="settings-preview">
            <span>阅读预览</span>
            <p lang="en" style={{ fontSize: props.preferences.size, lineHeight: props.preferences.leading }}>
              Reading in another language takes time. The words become familiar as you meet them in different sentences.
            </p>
          </div>
        </div>
      </section>
      <AiConnection onActiveProvider={setActiveProvider} />
      <AiPermission key={activeProvider} provider={activeProvider} />
    </div>
  </section>;
}
