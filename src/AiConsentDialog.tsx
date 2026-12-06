import { useLayoutEffect, useRef, useState } from 'react';
import type { AiConsent } from '../shared/contracts';
import { aiProviders } from '../shared/ai-providers';
import { aiApi, ApiError, message } from './api';
import { afterOverlayExit, setOverlayOrigin } from './motion';

export function AiConsentDialog({ requestId, origin, onClose, onContinue }: {
  requestId: number;
  origin?: DOMRectReadOnly;
  onClose: () => void;
  onContinue: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const saveRequest = useRef<AbortController | undefined>(undefined);
  const cancelExit = useRef<() => void>(undefined);
  const [consent, setConsent] = useState<AiConsent>();
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useLayoutEffect(() => {
    const node = dialog.current;
    if (node && !node.open) {
      node.showModal();
      setOverlayOrigin(node, origin);
    }
    setConsent(undefined);
    setError('');
    setSaving(false);
    return () => {
      cancelExit.current?.();
      saveRequest.current?.abort();
      saveRequest.current = undefined;
    };
  }, [origin, requestId]);

  useLayoutEffect(() => {
    const request = new AbortController();
    void aiApi.consent(request.signal).then((value) => {
      if (!request.signal.aborted) setConsent(value);
    }, (failure) => {
      if (!request.signal.aborted) setError(message(failure));
    });
    return () => request.abort();
  }, [attempt, requestId]);

  async function grant() {
    if (!consent || saveRequest.current) return;
    const request = new AbortController();
    saveRequest.current = request;
    setSaving(true);
    setError('');
    try {
      await aiApi.saveConsent({ ...consent, granted: true }, request.signal);
      if (request.signal.aborted) return;
      dialog.current?.close();
      onContinue();
    } catch (failure) {
      if (!request.signal.aborted) {
        if (failure instanceof ApiError && failure.code === 'AI_PROVIDER_CHANGED') setConsent(undefined);
        setError(message(failure));
        saveRequest.current = undefined;
        setSaving(false);
      }
    }
  }

  return <dialog ref={dialog} className="ai-consent-dialog"
    onClose={() => { cancelExit.current = afterOverlayExit(dialog.current, onClose); }}
    onCancel={(event) => { if (saving) event.preventDefault(); }}
    aria-labelledby="ai-consent-title">
    <h2 id="ai-consent-title">{consent ? `使用 ${aiProviders[consent.provider ?? 'deepseek'].label} 解释` : '使用 AI 解释'}</h2>
    <p>解释词义时会发送所选词或短语和它所在的原句。解析句子时只发送该原句。</p>
    <p className="screen-reader-only" role="status">{saving ? '正在保存授权…' : ''}</p>
    {!consent && !error && <p role="status">正在读取同意设置…</p>}
    {error && <p role="alert">{error}</p>}
    <div className="row dialog-actions">
      <button disabled={saving} onClick={() => dialog.current?.close()}>取消</button>
      {!consent && error && <button onClick={() => { setError(''); setAttempt((value) => value + 1); }}>重试</button>}
      {consent && <button className="primary" aria-disabled={saving} onClick={() => void grant()}>
        {saving ? '正在授权…' : error ? '重试授权' : '同意并生成'}
      </button>}
    </div>
  </dialog>;
}
