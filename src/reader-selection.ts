import type { Paragraph, Selection } from '../shared/contracts';

export type Chosen = Selection & { text: string };
const englishWords = /[a-z]+(?:['’–‑‐-][a-z]+)*/gi;
const sentences = new Intl.Segmenter('en', { granularity: 'sentence' });

export function sameSelection(first: Chosen | undefined, second: Chosen) {
  return first?.articleId === second.articleId && first.position === second.position &&
    first.start === second.start && first.end === second.end;
}

export function selectionContext(paragraph: Paragraph, { start, end }: Chosen) {
  let sentence: string | undefined;
  let sentenceEnd: number | undefined;
  for (const { segment, index } of sentences.segment(paragraph.text)) {
    if (index > start) break;
    if (end <= index + segment.trimEnd().length) {
      sentence = segment.trim();
      sentenceEnd = index + segment.trimEnd().length;
      break;
    }
  }
  const { firstPage, lastPage, pageStarts } = paragraph;
  const pageAt = (offset: number) => (firstPage ?? 1) + pageStarts.filter((offsetOnPage) => offsetOnPage <= offset).length;
  const source = firstPage !== null && lastPage !== null ?
    (pageStarts.length ? [pageAt(start), pageAt(end - 1)] : [firstPage, lastPage]) : undefined;
  return { sentence, sentenceEnd, source };
}

export function endOfSelectionSentence(text: string, end: number) {
  const last = sentences.segment(text).containing(Math.max(0, end - 1));
  return last ? Math.max(end, last.index + last.segment.trimEnd().length) : text.length;
}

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

export function readSelection(body: HTMLElement, articleId: string, preserveWhitespace = false): Chosen | null {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  const textAt = (node: Node) =>
    (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>('[data-text-offset]');
  const first = textAt(range.startContainer);
  const last = textAt(range.endContainer);
  const paragraph = first?.closest<HTMLElement>('[data-position]');
  if (!first || !last || !paragraph || paragraph !== last.closest('[data-position]') || !body.contains(paragraph)) return null;
  function offsetInParagraph(piece: HTMLElement, node: Node, offset: number) {
    const prefix = document.createRange();
    prefix.setStart(piece, 0);
    prefix.setEnd(node, offset);
    return Number(piece.dataset.textOffset) + prefix.toString().length;
  }
  const startOffset = offsetInParagraph(first, range.startContainer, range.startOffset);
  const endOffset = offsetInParagraph(last, range.endContainer, range.endOffset);
  const selected = Array.from(paragraph.querySelectorAll('[data-text-offset]'), (piece) => piece.textContent)
    .join('').slice(startOffset, endOffset);
  const text = preserveWhitespace ? selected : selected.trim();
  if (!/[a-z]/i.test(text) || text.length > 4000) return null;
  const start = startOffset + selected.indexOf(text);
  return { articleId, position: Number(paragraph.dataset.position), start, end: start + text.length, text };
}


export function selectionRange(body: HTMLElement, selection: Pick<Selection, 'position' | 'start' | 'end'>) {
  const paragraph = body.querySelector('[data-position="' + selection.position + '"]');
  if (!paragraph) return;
  const pieces = paragraph.querySelectorAll<HTMLElement>('[data-text-offset]');
  const point = (offset: number, end: boolean): [Text, number] | undefined => {
    for (const piece of pieces) {
      let remaining = offset - Number(piece.dataset.textOffset);
      if (remaining < 0) continue;
      const walker = document.createTreeWalker(piece, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
        if (remaining < node.length || (end && remaining === node.length)) return [node, remaining];
        remaining -= node.length;
      }
    }
  };
  const start = point(selection.start, false);
  const end = point(selection.end, true);
  if (!start || !end) return;
  const range = new Range();
  range.setStart(...start);
  range.setEnd(...end);
  return range;
}
