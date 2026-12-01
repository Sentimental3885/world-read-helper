import { ensureInput } from '../shared/contracts.ts';

const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' });
export const sentencesOf = (text) => [...segmenter.segment(text)];

export function sentenceAt(text, start, end) {
  const sentence = sentencesOf(text).find(({ segment, index }) =>
    start >= index && end <= index + segment.trimEnd().length);
  if (!sentence) return null;
  const value = sentence.segment.trim();
  const offset = sentence.index + sentence.segment.indexOf(value);
  return { text: value, offset, start: start - offset, end: end - offset };
}

function sourceAt({ firstPage, lastPage, pageStarts }, start, end) {
  if (!pageStarts.length) return { firstPage, lastPage };
  const pageAt = (offset) => firstPage + pageStarts.filter((pageStart) => pageStart <= offset).length;
  return { firstPage: pageAt(start), lastPage: pageAt(end - 1) };
}

export function resolveSelection(paragraph, { articleId, position, start, end }) {
  ensureInput(paragraph && end <= paragraph.text.length, '选区超出原文。');
  const sentence = sentenceAt(paragraph.text, start, end);
  ensureInput(sentence && sentence.text.length <= 4000, '请选择同一句中的英文片段，句子最多 4000 字。');
  return {
    ...sentence, articleId, position, term: paragraph.text.slice(start, end),
    selectionStart: start, selectionEnd: end, ...sourceAt(paragraph, start, end),
  };
}
