import { useEffect, useRef, useState } from 'react';
import type { AiConsent } from '../shared/contracts';
import { aiApi, message } from './api';

export function AiConsentDialog({ forReview, onClose, onContinue, notify }: {
  forReview: boolean;
  onClose: () => void;
  onContinue: () => void;
  notify: (text: string) => void;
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

  async function change(granted: boolean) {
    if (!consent || saving) return;
    const request = new AbortController();
    saveRequest.current = request;
    setSaving(true);
    setError('');
    try {
      await aiApi.saveConsent({ ...consent, granted }, request.signal);
      if (request.signal.aborted) return;
      if (forReview) onContinue();
      else notify(granted ? '已同意向 DeepSeek 发送所选内容。' : '已撤回 AI 外发同意。');
      onClose();
    } catch (failure) {
      if (!request.signal.aborted) {
        setError(message(failure));
        setSaving(false);
      }
    }
  }

  return <dialog ref={dialog} onClose={onClose} onCancel={(event) => { if (saving) event.preventDefault(); }}
    aria-labelledby="ai-consent-title">
    <h2 id="ai-consent-title">使用 DeepSeek 解释</h2>
    <p>解释词义时会发送所选词或短语和它所在的原句。解析句子时只发送该原句。</p>
    {consent && !forReview && <p>{consent.granted ? '已同意外发。' : '当前未同意外发。'}
      撤回后不会发起新的外部请求，本机已有解释仍可查看。</p>}
    {!consent && !error && <p role="status">正在读取同意设置…</p>}
    {error && <p role="alert">{error}</p>}
    <div className="row dialog-actions">
      <button disabled={saving} onClick={() => dialog.current?.close()}>{forReview ? '取消' : '关闭'}</button>
      {!consent && error && <button onClick={() => { setError(''); setAttempt((value) => value + 1); }}>重试</button>}
      {consent && <button className="primary" disabled={saving} onClick={() => void change(forReview || !consent.granted)}>
        {forReview ? '同意并生成' : consent.granted ? '撤回同意' : '同意外发'}
      </button>}
    </div>
  </dialog>;
}
