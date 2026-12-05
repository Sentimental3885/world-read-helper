import { useEffect, useRef, useState } from 'react';
import type { AiConsent } from '../shared/contracts';
import { aiProviders } from '../shared/ai-providers';
import { aiApi, ApiError, message } from './api';
import { afterOverlayExit } from './motion';

export function AiConsentDialog({ onClose, onContinue }: {
  onClose: () => void;
  onContinue: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const saveRequest = useRef<AbortController | undefined>(undefined);
  const [consent, setConsent] = useState<AiConsent>();
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
    return () => saveRequest.current?.abort();
  }, []);

  useEffect(() => {
    const request = new AbortController();
    void aiApi.consent(request.signal).then((value) => {
      if (!request.signal.aborted) setConsent(value);
    }, (failure) => {
      if (!request.signal.aborted) setError(message(failure));
    });
    return () => request.abort();
  }, [attempt]);

  async function grant() {
    if (!consent || saving) return;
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
        setSaving(false);
      }
    }
  }

  return <dialog ref={dialog} onClose={() => afterOverlayExit(dialog.current, onClose)}
    onCancel={(event) => { if (saving) event.preventDefault(); }}
    aria-labelledby="ai-consent-title">
    <h2 id="ai-consent-title">{consent ? `使用 ${aiProviders[consent.provider ?? 'deepseek'].label} 解释` : '使用 AI 解释'}</h2>
    <p>解释词义时会发送所选词或短语和它所在的原句。解析句子时只发送该原句。</p>
    {!consent && !error && <p role="status">正在读取同意设置…</p>}
    {error && <p role="alert">{error}</p>}
    <div className="row dialog-actions">
      <button disabled={saving} onClick={() => dialog.current?.close()}>取消</button>
      {!consent && error && <button onClick={() => { setError(''); setAttempt((value) => value + 1); }}>重试</button>}
      {consent && <button className="primary" disabled={saving} onClick={() => void grant()}>
        同意并生成
      </button>}
    </div>
  </dialog>;
}
