import { useLayoutEffect, useRef, type RefObject } from 'react';

const reducedMotion = '(prefers-reduced-motion: reduce)';

export const reduceMotion = () => matchMedia(reducedMotion).matches;

// Closed dialogs immediately release native modality. Keep their paint until CSS leaves the top layer.
export function afterOverlayExit(dialog: HTMLDialogElement | null, release: () => void) {
  afterMotion(dialog, () => { if (!dialog?.open) release(); });
}

export function afterMotion(element: Element | null, release: () => void) {
  const animations = !reduceMotion() ? element?.getAnimations() ?? [] : [];
  if (!animations.length) { release(); return; }
  void Promise.allSettled(animations.map((animation) => animation.finished)).then(release);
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
    for (const row of list.current?.children ?? []) {
      const top = previous.get(row);
      if (top === undefined) continue;
      running.current.get(row)?.cancel();
      const delta = top - row.getBoundingClientRect().top;
      if (Math.abs(delta) < 1 || Math.abs(delta) > 96) continue;
      const animation = row.animate([{ translate: `0 ${delta}px` }, { translate: 'none' }], {
        duration: parseFloat(tokens.getPropertyValue('--motion-normal')),
        easing: tokens.getPropertyValue('--motion-settle').trim(),
      });
      running.current.set(row, animation);
      const forget = () => { if (running.current.get(row) === animation) running.current.delete(row); };
      void animation.finished.then(forget, forget);
    }
  });
  useLayoutEffect(() => {
    const preference = matchMedia(reducedMotion);
    const cancel = () => { for (const animation of running.current.values()) animation.cancel(); };
    preference.addEventListener('change', cancel);
    return () => { preference.removeEventListener('change', cancel); cancel(); };
  }, []);
  return () => {
    if (reduceMotion()) return;
    before.current = new Map();
    for (const row of list.current?.children ?? []) {
      const rect = row.getBoundingClientRect();
      if (rect.bottom > 0 && rect.top < innerHeight) before.current.set(row, rect.top);
    }
  };
}
