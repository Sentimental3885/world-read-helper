import { DatabaseSync } from 'node:sqlite';
import { existsSync } from 'node:fs';
import { AppError } from './errors.mjs';

export function normalize(text = '') {
  return text.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'")
    .replace(/[–‑‐]/g, '-')
    .trim().replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '').replace(/\s+/g, ' ');
}

export function createDictionary(path) {
  let dictionary;
  let entry;
  let base;
  if (existsSync(path)) {
    try {
      dictionary = new DatabaseSync(path, { readOnly: true });
      entry = dictionary.prepare('SELECT word, translation, exchange, frq FROM entry WHERE word = ?');
      base = dictionary.prepare('SELECT word FROM lemma WHERE form = ? ORDER BY word LIMIT 24');
    } catch {
      dictionary?.close();
      dictionary = entry = base = undefined;
    }
  }
  const lookup = (raw) => {
    const term = normalize(raw);
    if (!dictionary) throw new AppError(503, '本地词典加载失败，请重新准备离线资源后启动。', 'DICTIONARY_UNAVAILABLE');
    const direct = entry.get(term);
    const explicit = /(?:^|\/)0:([^/]+)/.exec(direct?.exchange ?? '')?.[1] ??
      /^([a-z]+)的过去(?:式|分词)/.exec(direct?.translation ?? '')?.[1];
    const candidates = [explicit, ...base.all(term).map((row) => row.word)].filter(Boolean);
    const roots = candidates.map((word) => entry.get(word)).filter((row) => row?.translation);
    const matched = roots.find((row) => row.word === explicit) ??
      roots.filter((row) => row.word !== term).sort((a, b) => (a.frq || Infinity) - (b.frq || Infinity))[0];
    const head = explicit ? matched ?? direct : direct?.translation ? direct : matched ?? direct;
    if (!head?.translation) return { term, head: term, definition: null };
    return {
      term,
      head: head.word,
      definition: head.translation.replace(/\\n/g, '\n'),
      inflectedDefinition: direct?.word !== head.word ? direct?.translation?.replace(/\\n/g, '\n') : undefined,
    };
  };
  const frequency = (word) => {
    const direct = entry?.get(word);
    if (direct?.frq > 0) return direct.frq;
    const first = base?.all(word).map((row) => entry.get(row.word)?.frq).filter((rank) => rank > 0);
    return first?.length ? Math.min(...first) : 0;
  };
  return { lookup, frequency, close: () => dictionary?.close() };
}
