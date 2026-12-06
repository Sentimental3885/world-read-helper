import { useId, useLayoutEffect, useRef, useState } from 'react';
import { message, type Preferences } from './api';
import { setOverlayOrigin } from './motion';

export const defaultPreferences: Preferences = { size: 20, leading: 1.75, theme: 'light' };
export type ReadingSettingsProps = {
  preferences: Preferences;
  onChange: (value: Preferences) => Promise<void>;
};

export function ReadingSettings({ preferences, onChange, full = false }: ReadingSettingsProps & { full?: boolean }) {
  const latest = useRef(0);
  const [status, setStatus] = useState<{ text: string; error?: boolean }>();
  async function save(value: Preferences) {
    const attempt = ++latest.current;
    setStatus({ text: '正在保存…' });
    try {
      await onChange(value);
      if (attempt === latest.current) setStatus({ text: '已保存' });
    } catch (error) {
      if (attempt === latest.current) setStatus({ text: message(error), error: true });
    }
  }
  return <div className="reading-fields">
    {full && <label>主题 <select value={preferences.theme}
      onChange={(event) => void save({ ...preferences, theme: event.target.value === 'dark' ? 'dark' : 'light' })}>
      <option value="light">浅色</option><option value="dark">深色</option>
    </select></label>}
    <label>字号 <input aria-label="字号" type="range" min={16} max={28} step={1} value={preferences.size}
      onChange={(event) => void save({ ...preferences, size: Number(event.target.value) })} />
      <span>{preferences.size} px</span></label>
    <label>行距 <input aria-label="行距" type="range" min={1.45} max={2.1} step={0.05} value={preferences.leading}
      onChange={(event) => void save({ ...preferences, leading: Number(event.target.value) })} />
      <span>{preferences.leading} 倍</span></label>
    {full && <button type="button" onClick={() => void save(defaultPreferences)}>恢复默认</button>}
    <p className="settings-feedback" role={status?.error ? 'alert' : 'status'}>{status?.text}</p>
    {status?.error && <button type="button" onClick={(event) => {
      event.currentTarget.parentElement?.querySelector('input')?.focus({ preventScroll: true });
      void save(preferences);
    }}>重试保存</button>}
  </div>;
}

export function TypographyPopover(props: ReadingSettingsProps) {
  const id = useId();
  const group = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    if (!open) return;
    if (popover.current) setOverlayOrigin(popover.current, trigger.current?.getBoundingClientRect());
    popover.current?.querySelector('input')?.focus({ preventScroll: true });
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !group.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  return <div className="typography-anchor" ref={group} onBlur={(event) => {
    if (open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }} onKeyDown={(event) => {
    if (open && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus({ preventScroll: true });
    }
  }}>
    <button type="button" ref={trigger} className="quiet" aria-expanded={open} aria-controls={id}
      onClick={() => setOpen((current) => !current)}>Aa 排版</button>
    <div ref={popover} id={id} className="typography-popover" data-open={open} inert={!open} role="group" aria-label="排版微调">
      <ReadingSettings {...props} />
    </div>
  </div>;
}
