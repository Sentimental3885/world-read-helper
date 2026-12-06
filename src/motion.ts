import { useLayoutEffect, useRef, type RefObject } from 'react';

const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
const pendingExit = new WeakMap<Element, () => void>();
const noop = () => {};

export const reduceMotion = () => motionPreference.matches;

export function onReducedMotion(stop: () => void) {
  const change = () => { if (reduceMotion()) stop(); };
  motionPreference.addEventListener('change', change);
  return () => motionPreference.removeEventListener('change', change);
}

// Production CSS can serialize milliseconds as seconds. Web Animations expects milliseconds.
export function motionDuration(styles: CSSStyleDeclaration, token: `--motion-${string}`) {
  const value = styles.getPropertyValue(token).trim();
  const amount = Number.parseFloat(value);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return value.endsWith('ms') ? amount : value.endsWith('s') ? amount * 1000 : 0;
}

export function useSlidingIndicator(ref: RefObject<HTMLElement | null>, active: string) {
  useLayoutEffect(() => {
    const rail = ref.current;
    if (!rail) return;
    const update = (snap: boolean) => {
      const current = rail.querySelector<HTMLElement>('[aria-current], [aria-pressed="true"]');
      if (!current) return;
      const origin = rail.getBoundingClientRect();
      const item = current.getBoundingClientRect();
      const properties = {
        '--nav-line-x': item.left - origin.left - rail.clientLeft + 'px',
        '--nav-line-y': item.bottom - origin.top - rail.clientTop + 'px',
        '--nav-line-width': String(item.width),
      };
      if (Object.entries(properties).every(([name, value]) => rail.style.getPropertyValue(name) === value)) return;
      rail.toggleAttribute('data-line-snap', snap || !rail.hasAttribute('data-line-ready'));
      for (const [name, value] of Object.entries(properties)) rail.style.setProperty(name, value);
      rail.setAttribute('data-line-ready', '');
    };
    update(false);
    const observer = new ResizeObserver(() => update(true));
    observer.observe(rail);
    for (const control of rail.querySelectorAll('a, button')) observer.observe(control);
    return () => observer.disconnect();
  }, [active, ref]);
}

export function setOverlayOrigin(overlay: HTMLElement, trigger?: DOMRectReadOnly) {
  if (!trigger) {
    for (const property of ['--overlay-origin', '--overlay-x', '--overlay-offset']) overlay.style.removeProperty(property);
    return;
  }
  const box = overlay.getBoundingClientRect();
  if (!box.width || !box.height) return;
  const origin = (point: number, start: number, length: number) =>
    Math.max(0, Math.min(100, (point - start) / length * 100)) + '%';
  const shift = (point: number, middle: number) => Math.max(-8, Math.min(8, (point - middle) * .12)) + 'px';
  const x = trigger.left + trigger.width / 2;
  const y = trigger.top + trigger.height / 2;
  overlay.style.setProperty('--overlay-origin', origin(x, box.left, box.width) + ' ' + origin(y, box.top, box.height));
  overlay.style.setProperty('--overlay-x', shift(x, box.left + box.width / 2));
  overlay.style.setProperty('--overlay-offset', shift(y, box.top + box.height / 2));
}

// Native close restores focus immediately. Retain only the closing paint while it is still moving.
export function afterOverlayExit(dialog: HTMLDialogElement | null, release: () => void) {
  if (dialog?.open) return noop;
  return afterMotion(dialog, () => { if (!dialog?.open) release(); });
}

export function afterMotion(element: Element | null, release: () => void): () => void {
  if (element) pendingExit.get(element)?.();
  const animations = !reduceMotion() ? element?.getAnimations?.().filter((animation) =>
    (animation.pending || animation.playState === 'running') &&
    Number.isFinite(animation.effect?.getComputedTiming().endTime)) : [];
  if (!element || !animations?.length) { release(); return noop; }

  const cancel = () => {
    if (pendingExit.get(element) !== cancel) return;
    pendingExit.delete(element);
    stopWatching();
  };
  const finish = () => {
    if (pendingExit.get(element) !== cancel) return;
    cancel();
    if (element.isConnected) release();
  };
  const stopWatching = onReducedMotion(finish);
  pendingExit.set(element, cancel);
  void Promise.allSettled(animations.map((animation) => animation.finished)).then(finish);
  return cancel;
}

// Capture only visible rows before an explicit mutation. The next commit has the final layout and hit targets.
export function useListMotion(list: RefObject<HTMLUListElement | null>) {
  const before = useRef<Map<Element, number> | undefined>(undefined);
  const running = useRef(new Map<Element, Animation>());
  useLayoutEffect(() => {
    const previous = before.current;
    before.current = undefined;
    if (!previous || reduceMotion()) return;
    const tokens = getComputedStyle(document.documentElement);
    const duration = motionDuration(tokens, '--motion-list-shift');
    if (!duration) return;
    const moves: Array<{ row: Element; delta: number }> = [];
    for (const animation of running.current.values()) animation.cancel();
    running.current.clear();
    for (const [row, top] of previous) {
      if (row.parentElement !== list.current || typeof row.animate !== 'function') continue;
      const delta = top - row.getBoundingClientRect().top;
      if (Math.abs(delta) >= 1 && Math.abs(delta) <= 96) moves.push({ row, delta });
    }
    for (const { row, delta } of moves) {
      const animation = row.animate([{ translate: `0 ${delta}px` }, { translate: 'none' }], {
        duration,
        easing: tokens.getPropertyValue('--motion-settle').trim(),
      });
      running.current.set(row, animation);
      const forget = () => { if (running.current.get(row) === animation) running.current.delete(row); };
      void animation.finished.then(forget, forget);
    }
  });
  useLayoutEffect(() => {
    const active = running.current;
    const cancel = () => {
      for (const animation of active.values()) animation.cancel();
      active.clear();
    };
    const stopWatching = onReducedMotion(cancel);
    return () => { stopWatching(); cancel(); };
  }, []);
  return (capture = true) => {
    if (!capture) {
      before.current = undefined;
      for (const animation of running.current.values()) animation.cancel();
      running.current.clear();
      return;
    }
    if (reduceMotion()) return;
    before.current = new Map();
    for (const row of list.current?.children ?? []) {
      const rect = row.getBoundingClientRect();
      if (rect.bottom > 0 && rect.top < innerHeight) before.current.set(row, rect.top);
      if (rect.top > innerHeight + 96) break;
    }
  };
}
