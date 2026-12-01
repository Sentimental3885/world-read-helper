import { normalize } from './dictionary.mjs';
import { sentencesOf } from './selection.mjs';

const wordPattern = /[a-z]+(?:['’-][a-z]+)*/gi;

export function estimateDifficulty(paragraphs, frequency) {
  const sentences = paragraphs.flatMap((p) => sentencesOf(p.text).map(({ segment }) => segment));
  const sentencesWithWords = sentences.map((sentence) => sentence.match(wordPattern) ?? []).filter((words) => words.length);
  const words = sentencesWithWords.flat().map(normalize);
  const ranks = new Map([...new Set(words)].map((word) => [word, frequency(word)]));
  const known = words.map((word) => ranks.get(word)).filter((rank) => rank > 0);
  const average = words.length / (sentencesWithWords.length || 1);
  const coverage = known.length / (words.length || 1);
  const low = known.filter((rank) => rank > 5000).length / (known.length || 1);
  const useFrequency = coverage >= 0.55 && known.length >= 12;
  const score = average + (useFrequency ? low * 25 : 0);
  const short = words.length < 25 || sentencesWithWords.length < 2;
  const level = score >= 26 ? '挑战' : score >= 16 ? '进阶' : '入门';
  const reasons = [`平均句长 ${average.toFixed(1)} 词`];
  if (useFrequency) reasons.push(`已匹配词中 ${Math.round(low * 100)}% 为低频词`);
  else reasons.push('词频覆盖较少，按句长估算');
  if (short) reasons.unshift('样本较少');
  return { level, reasons, words: words.length, average, coverage, lowFrequency: useFrequency ? low : null };
}
