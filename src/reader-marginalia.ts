import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { motionDuration, onReducedMotion, reduceMotion } from './motion';
import { sameSelection, selectionRange, type Chosen } from './reader-selection';

function connectorGeometry(body: HTMLElement, svg: SVGSVGElement, panel: HTMLElement, selection: Chosen) {
  const range = selectionRange(body, selection);
  const selected = range && Array.from(range.getClientRects()).filter((rect) => rect.width > 0).at(-1);
  if (!selected) return;
  const origin = svg.getBoundingClientRect();
  const textRight = body.getBoundingClientRect().right;
  const wrap = body.querySelector('[data-position="' + selection.position + '"]')?.parentElement;
  const occupied: DOMRect[] = [];
  const line = new Range();
  for (const neighbor of [wrap?.previousElementSibling, wrap, wrap?.nextElementSibling]) {
    for (const piece of neighbor?.querySelectorAll('[data-text-offset]') ?? []) {
      const bounds = piece.getBoundingClientRect();
      if (bounds.top > selected.bottom + 3 || bounds.bottom < selected.top - 3) continue;
      line.selectNodeContents(piece);
      occupied.push(...line.getClientRects());
    }
  }
  const wordRight = Math.min(textRight, selected.right + 2);
  const lane = [selected.bottom + 2, selected.top - 2].find((y) =>
    !occupied.some((rect) => rect.right + 1 > wordRight && y > rect.top - 1 && y < rect.bottom + 1));

  const x0 = (lane === undefined ? textRight + 2 : wordRight) - origin.left;
  const y0 = (lane ?? (selected.top + selected.bottom) / 2) - origin.top;
  const y1 = Math.max(8, y0 - 16);
  const x1 = panel.offsetLeft;
  const width = Math.min(x1 - x0, x1 - (textRight - origin.left + 2), Math.max(48, Math.min(120, Math.abs(y1 - y0) * 2 + 24)));
  if (width <= 0) return { top: y1, path: '' };
  const xb = x1 - width;
  const c1x = xb + width * .45;
  const c2x = x1 - width * .45;
  return { top: y1, path: 'M ' + x0 + ' ' + y0 + ' H ' + xb + ' C ' + c1x + ' ' + y0 +
    ' ' + c2x + ' ' + y1 + ' ' + x1 + ' ' + y1 };
}

type Options = {
  body: RefObject<HTMLDivElement | null>;
  heading: RefObject<HTMLHeadingElement | null>;
  svg: RefObject<SVGSVGElement | null>;
  selection?: Chosen;
  closing: boolean;
  inline: boolean;
};

export function useReaderMarginalia({ body, heading, svg, selection, closing, inline }: Options) {
  const previous = useRef<{ selection?: Chosen; closing: boolean; inline: boolean }>({ closing, inline });
  const running = useRef(new Map<Element, Animation>());

  useLayoutEffect(() => {
    const earlier = previous.current;
    previous.current = { selection, closing, inline };
    const surface = body.current;
    const connector = svg.current;
    const path = connector?.querySelector('path');
    const panel = heading.current?.closest<HTMLElement>('.reader-annotation');
    if (!selection || inline || !surface || !connector || !path || !panel) {
      path?.setAttribute('d', '');
      for (const animation of running.current.values()) animation.cancel();
      running.current.clear();
      return;
    }

    const measure = () => {
      const geometry = connectorGeometry(surface, connector, panel, selection);
      const d = geometry?.path ?? '';
      if (path.getAttribute('d') !== d) path.setAttribute('d', d);
      if (geometry && panel.style.getPropertyValue('--note-top') !== geometry.top + 'px') {
        panel.style.setProperty('--note-top', geometry.top + 'px');
      }
    };
    measure();
    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; measure(); });
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(surface);
    observer.observe(panel);
    observer.observe(connector.parentElement!);
    window.addEventListener('resize', schedule);
    document.fonts?.addEventListener('loadingdone', schedule);

    function play(node: Element, frames: Keyframe[], duration: number, easing: string) {
      const owner = running.current;
      owner.get(node)?.cancel();
      owner.delete(node);
      if (!duration || reduceMotion() || typeof node.animate !== 'function') return;
      const animation = node.animate(frames, { duration, easing });
      owner.set(node, animation);
      const forget = () => { if (owner.get(node) === animation) owner.delete(node); };
      void animation.finished.then(forget, forget);
    }

    if (closing !== earlier.closing || !sameSelection(earlier.selection, selection) || earlier.inline) {
      const lineStyle = getComputedStyle(path);
      const panelStyle = getComputedStyle(panel);
      const offset = Number.parseFloat(lineStyle.strokeDashoffset) || 0;
      const lineOpacity = lineStyle.opacity;
      const currentPanel = { opacity: panelStyle.opacity, translate: panelStyle.translate };
      path.toggleAttribute('data-withdrawing', closing);
      panel.toggleAttribute('data-withdrawing', closing);
      const tokens = getComputedStyle(document.documentElement);
      const curve = tokens.getPropertyValue('--motion-marginalia-ease').trim();
      const slide = tokens.getPropertyValue('--motion-marginalia-shift').trim();
      if (closing) {
        const exitTime = motionDuration(tokens, '--motion-marginalia-exit');
        const leave = tokens.getPropertyValue('--motion-leave').trim();
        play(path, [{ strokeDashoffset: offset, opacity: lineOpacity }, { strokeDashoffset: 1, opacity: lineOpacity }], exitTime, leave);
        play(panel, [currentPanel, { opacity: 0, translate: slide + ' 0px' }], exitTime, leave);
      } else if (!earlier.selection || !earlier.inline || earlier.closing) {
        const replacement = Boolean(earlier.selection && !earlier.closing);
        const reversing = earlier.closing && sameSelection(earlier.selection, selection);
        const updateTime = motionDuration(tokens, '--motion-marginalia-update');
        play(path, [{ strokeDashoffset: reversing ? offset : 1 }, { strokeDashoffset: 0 }],
          replacement ? updateTime : motionDuration(tokens, '--motion-marginalia-line'), curve);
        play(panel, [reversing ? currentPanel : { opacity: replacement ? .66 : .62, translate: slide + ' 0px' },
          { opacity: 1, translate: '0px 0px' }], replacement ? updateTime : motionDuration(tokens, '--motion-marginalia-enter'), curve);
      }
    }

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', schedule);
      document.fonts?.removeEventListener('loadingdone', schedule);
    };
  }, [body, heading, svg, selection, closing, inline]);

  useEffect(() => {
    const animations = running.current;
    const cancel = () => {
      for (const animation of animations.values()) animation.cancel();
      animations.clear();
    };
    const unsubscribe = onReducedMotion(cancel);
    return () => { unsubscribe(); cancel(); };
  }, []);
}
