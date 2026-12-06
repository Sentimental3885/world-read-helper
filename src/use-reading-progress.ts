import { useEffect, useRef, type RefObject } from 'react';
import type { Article, ReadingProgressUpdate, Summary } from '../shared/contracts';
import { articleApi, message } from './api';

type Positions = Required<ReadingProgressUpdate>;

export const readingAnchor = () => Math.min(180, Math.round(window.innerHeight * 0.3));

export function paragraphAtAnchor(paragraphs: NodeListOf<HTMLElement>, anchor: number) {
  let first = 0;
  let last = paragraphs.length;
  while (first < last) {
    const middle = Math.floor((first + last) / 2);
    if (paragraphs[middle].getBoundingClientRect().bottom < anchor) first = middle + 1;
    else last = middle;
  }
  return paragraphs.item(first) ?? undefined;
}

export function useReadingProgress(article: Article, bodyRef: RefObject<HTMLDivElement | null>, ready: RefObject<boolean>,
  onPosition: (summary: Summary) => void, onError: (text: string) => void) {
  const callbacks = useRef({ onPosition, onError });
  callbacks.current = { onPosition, onError };
  useEffect(() => {
    const paragraphs = bodyRef.current?.querySelectorAll<HTMLElement>('[data-position]');
    if (article.kind === 'guide' || !paragraphs?.length) return;
    const lastParagraph = paragraphs[paragraphs.length - 1];
    let active = true;
    let timer = 0;
    let pending: Positions | undefined;
    let latestPosition = article.lastPosition;
    let farthestPosition = article.farthestPosition ?? -1;
    let sending = false;
    let canRetry = true;
    let showError = true;

    function cancelTimer() {
      window.clearTimeout(timer);
      timer = 0;
    }

    function schedule(delay: number) {
      cancelTimer();
      timer = window.setTimeout(send, delay);
    }

    function send() {
      cancelTimer();
      if (!pending || sending) return;
      if (pending.position === latestPosition && pending.farthestPosition <= farthestPosition) {
        pending = undefined;
        return;
      }
      const request = pending;
      pending = undefined;
      sending = true;
      void articleApi.savePosition(article.id, request).then((result) => {
        sending = false;
        latestPosition = result.lastPosition;
        farthestPosition = result.farthestPosition ?? farthestPosition;
        canRetry = true;
        showError = true;
        if (active) callbacks.current.onPosition(result);
        if (!timer && pending) send();
      }, (error) => {
        sending = false;
        pending = {
          position: pending?.position ?? request.position,
          farthestPosition: Math.max(pending?.farthestPosition ?? -1, request.farthestPosition),
        };
        if (active && showError && document.visibilityState !== 'hidden') {
          callbacks.current.onError(message(error));
          showError = false;
        }
        if (active && canRetry && !timer) {
          canRetry = false;
          schedule(1000);
        }
      });
    }

    function changed() {
      if (!ready.current) return;
      // Scrolling rounds offsets to whole CSS pixels while text bounds can be fractional.
      const candidate = paragraphAtAnchor(paragraphs!, readingAnchor() - 1) ?? lastParagraph;
      if (candidate.getBoundingClientRect().top >= window.innerHeight) return;
      const position = Number(candidate.dataset.position);
      pending = { position, farthestPosition: Math.max(position, pending?.farthestPosition ?? -1) };
      canRetry = true;
      schedule(180);
    }

    function onVisibilityChange() {
      if (document.visibilityState === 'visible') send();
    }

    window.addEventListener('scroll', changed, { passive: true });
    window.addEventListener('pagehide', send);
    window.addEventListener('online', send);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      active = false;
      window.removeEventListener('scroll', changed);
      window.removeEventListener('pagehide', send);
      window.removeEventListener('online', send);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      send();
    };
  }, [article, bodyRef, ready]);
}
