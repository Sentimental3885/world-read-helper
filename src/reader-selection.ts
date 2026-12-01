import type { Selection } from '../shared/contracts';

export type Chosen = Selection & { text: string; x: number; y: number };
const englishWords = /[a-z]+(?:['’–‑‐-][a-z]+)*/gi;

export function isTerm(value: string) {
  const count = value.match(englishWords)?.length ?? 0;
  return value.length <= 180 && count > 0 && count <= 12 && (count === 1 || !/[.!?]["”’)]?$/.test(value));
}

export function isWord(value: string) {
  return /^[^a-z0-9]*[a-z]+(?:['’–‑‐-][a-z]+)*[^a-z0-9]*$/i.test(value);
}

export function selectionBody({ articleId, position, start, end }: Chosen): Selection {
  return { articleId, position, start, end };
}

export function readSelection(body: HTMLElement, articleId: string): Chosen | null {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  const paragraphAt = (node: Node) =>
    (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>('[data-position]');
  const first = paragraphAt(range.startContainer);
  const last = paragraphAt(range.endContainer);
  if (!first || first !== last || !body.contains(first)) return null;
  const prefix = range.cloneRange();
  prefix.setStart(first, 0);
  prefix.setEnd(range.startContainer, range.startOffset);
  const selected = range.toString();
  const text = selected.trim();
  if (!/[a-z]/i.test(text) || text.length > 4000) return null;
  const start = prefix.toString().length + selected.indexOf(text);
  const rect = range.getBoundingClientRect();
  return { articleId, position: Number(first.dataset.position), start, end: start + text.length,
    text, x: rect.left, y: rect.bottom };
}
