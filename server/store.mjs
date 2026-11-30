import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const guideId = 'quick-start';
export const pdfLimit = 25 * 1024 * 1024;
const guide = '把想读的英文 PDF 导入书架，校对正文后就能按自己的字号和行距阅读。遇到生词时，选中它即可查词，也可以把原句一起收藏。随时离开，下次会回到上次阅读的位置。读完后点「读完并打卡」，在日历里留下这次阅读。';
const levels = ['生疏', '熟悉', '已掌握'];
const wordPattern = /[a-z]+(?:['’-][a-z]+)*/gi;
const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' });
const hash = (data) => createHash('sha256').update(data).digest('hex');

export class AppError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function ensure(condition, message) {
  if (!condition) throw new AppError(400, message, 'INVALID_INPUT');
}

export function normalize(text = '') {
  return text.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'")
    .replace(/[–‑‐]/g, '-')
    .trim().replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '').replace(/\s+/g, ' ');
}

export function sentenceAt(text, start, end) {
  const sentence = [...segmenter.segment(text)].find(({ segment, index }) =>
    start >= index && end <= index + segment.trimEnd().length);
  if (!sentence) return null;
  const value = sentence.segment.trim();
  const offset = sentence.index + sentence.segment.indexOf(value);
  return { text: value, offset, start: start - offset, end: end - offset };
}

function sourceAt(paragraph, start, end) {
  const pageStarts = JSON.parse(paragraph.pageStarts);
  if (!pageStarts.length) return { firstPage: paragraph.firstPage, lastPage: paragraph.lastPage };
  const pageAt = (offset) => paragraph.firstPage + pageStarts.filter((pageStart) => pageStart <= offset).length;
  return { firstPage: pageAt(start), lastPage: pageAt(end - 1) };
}

function createDictionary(path) {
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

export function estimateDifficulty(paragraphs, frequency) {
  const sentences = paragraphs.flatMap((p) => [...segmenter.segment(p.text)].map(({ segment }) => segment));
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

export function createStore({ path, dictionaryPath, timezone = 'Asia/Shanghai' }) {
  const dateFormat = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const today = (date = new Date()) => {
    const parts = Object.fromEntries(dateFormat.formatToParts(date).map(({ type, value }) => [type, value]));
    return `${parts.year.padStart(4, '0')}-${parts.month.padStart(2, '0')}-${parts.day.padStart(2, '0')}`;
  };
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    BEGIN IMMEDIATE;
  `);
  try {
    const version = db.prepare('PRAGMA user_version').get().user_version;
    if (version > 2) throw new Error('学习库由更高版本的应用创建，请使用兼容的版本。');
    if (version === 0) db.exec(`
    CREATE TABLE IF NOT EXISTS pdfs (
      hash TEXT PRIMARY KEY, bytes BLOB NOT NULL, total INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS articles (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, source TEXT NOT NULL, kind TEXT NOT NULL,
      difficulty TEXT, created_at TEXT NOT NULL, pdf_hash TEXT REFERENCES pdfs(hash),
      first_page INTEGER, last_page INTEGER, request_id TEXT UNIQUE,
      UNIQUE(pdf_hash, first_page, last_page)
    );
    CREATE TABLE IF NOT EXISTS paragraphs (
      article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
      position INTEGER NOT NULL, text TEXT NOT NULL, first_page INTEGER, last_page INTEGER,
      PRIMARY KEY(article_id, position)
    );
    CREATE TABLE IF NOT EXISTS reading (
      article_id TEXT PRIMARY KEY REFERENCES articles(id) ON DELETE CASCADE,
      last_position INTEGER NOT NULL DEFAULT 0, farthest_position INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL, completed_at TEXT, completed_on TEXT
    );
    CREATE INDEX IF NOT EXISTS reading_by_date ON reading(completed_on);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS words (
      term TEXT PRIMARY KEY, definition TEXT, mastery TEXT NOT NULL DEFAULT '生疏', created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS occurrences (
      id INTEGER PRIMARY KEY, term TEXT NOT NULL REFERENCES words(term) ON DELETE CASCADE,
      article_id TEXT REFERENCES articles(id) ON DELETE SET NULL, article_title TEXT NOT NULL,
      position INTEGER NOT NULL, first_page INTEGER, last_page INTEGER,
      sentence TEXT NOT NULL, sentence_offset INTEGER NOT NULL, form TEXT NOT NULL,
      UNIQUE(term, article_id, position, sentence_offset)
    );
    CREATE TABLE IF NOT EXISTS explanations (
      cache_key TEXT PRIMARY KEY, article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
      content TEXT NOT NULL
    );
    `);
    if (version < 2) db.exec("ALTER TABLE paragraphs ADD COLUMN page_starts TEXT NOT NULL DEFAULT '[]'; PRAGMA user_version = 2;");
    db.exec(`
    INSERT OR IGNORE INTO articles (id, title, source, kind, created_at)
      VALUES ('quick-start', '快速开始', '', 'guide', '1970-01-01T00:00:00.000Z');
    INSERT OR IGNORE INTO paragraphs (article_id, position, text) VALUES ('quick-start', 0, '${guide}');
    COMMIT;
    `);
  } catch (error) {
    db.close();
    throw error;
  }
  const dictionary = createDictionary(dictionaryPath);

  const summaries = `
    SELECT a.id, a.title, a.source, a.kind, a.difficulty, a.created_at AS createdAt,
      a.first_page AS firstPage, a.last_page AS lastPage, p.total AS totalPages,
      (SELECT count(*) FROM paragraphs WHERE article_id = a.id) AS paragraphCount,
      r.last_position AS lastPosition, r.farthest_position AS farthestPosition,
      r.completed_on AS completedOn
    FROM articles a LEFT JOIN reading r ON r.article_id = a.id
    LEFT JOIN pdfs p ON p.hash = a.pdf_hash`;
  const one = db.prepare(`${summaries} WHERE a.id = ?`);
  const all = db.prepare(`${summaries} ORDER BY a.kind = 'guide', a.created_at DESC, a.rowid DESC`);
  const readParagraphs = db.prepare(`SELECT text, first_page AS firstPage, last_page AS lastPage, page_starts AS pageStarts
    FROM paragraphs WHERE article_id = ? ORDER BY position`);
  const readParagraph = db.prepare(`SELECT text, first_page AS firstPage, last_page AS lastPage, page_starts AS pageStarts
    FROM paragraphs WHERE article_id = ? AND position = ?`);
  const now = () => new Date().toISOString();

  function transaction(action) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = action();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function summary(row) {
    if (!row) throw new AppError(404, '找不到这篇文章。', 'NOT_FOUND');
    const progress = row.completedOn ? 100 : row.farthestPosition === null ? 0 :
      Math.min(99, Math.round((row.farthestPosition + 1) * 100 / row.paragraphCount));
    return { ...row, progress, difficulty: row.difficulty ? JSON.parse(row.difficulty) : null };
  }

  function article(id) {
    const metadata = summary(one.get(id));
    const paragraphs = readParagraphs.all(id).map((p) => ({ ...p, pageStarts: JSON.parse(p.pageStarts) }));
    return { ...metadata, paragraphs };
  }

  function saveArticle(input) {
    const { title, source = '', paragraphs, pdf, requestId } = input ?? {};
    ensure(typeof title === 'string' && title.trim().length > 0 && title.trim().length <= 120, '请输入 1 至 120 字的文章标题。');
    ensure(typeof source === 'string' && source.trim().length <= 120, '来源最多 120 字。');
    ensure(Array.isArray(paragraphs) && paragraphs.length > 0 && paragraphs.length <= 2500, '正文须包含 1 至 2500 段。');
    ensure(paragraphs.every((p) => typeof p?.text === 'string' && p.text.trim() && p.text.length <= 50000), '每段须包含正文且最多 50000 字。');
    ensure(paragraphs.reduce((sum, p) => sum + p.text.length, 0) <= 1000000, '正文总长度最多 100 万字。');
    ensure(requestId === undefined || (typeof requestId === 'string' && /^[a-z\d-]{16,80}$/i.test(requestId)), '保存标识无效。');
    let bytes;
    let digest;
    if (pdf !== undefined) {
      ensure(pdf && [pdf.total, pdf.first, pdf.last].every(Number.isInteger) &&
        pdf.first >= 1 && pdf.first <= pdf.last && pdf.last <= pdf.total && pdf.total <= 50, 'PDF 页范围无效，文件最多 50 页。');
      ensure(typeof pdf.data === 'string' && pdf.data.length <= Math.ceil(pdfLimit / 3) * 4 &&
        pdf.data.length % 4 === 0 && !/[^A-Za-z0-9+/=]/.test(pdf.data), 'PDF 数据无效或超过 25 MiB。');
      bytes = Buffer.from(pdf.data, 'base64');
      ensure(bytes.length <= pdfLimit && bytes.toString('latin1', 0, 1024).includes('%PDF-'), '文件不是有效的 PDF，或超过 25 MiB。');
      let previousEnd = pdf.first;
      for (const p of paragraphs) {
        ensure(Number.isInteger(p.firstPage) && Number.isInteger(p.lastPage) &&
          p.firstPage >= previousEnd && p.firstPage <= p.lastPage && p.lastPage <= pdf.last, '正文段落的来源页无效。');
        if (p.pageStarts !== undefined) {
          ensure(Array.isArray(p.pageStarts) && p.pageStarts.length === p.lastPage - p.firstPage &&
            (!p.pageStarts.length || p.text === p.text.trim()) &&
            p.pageStarts.every((offset, index) => Number.isInteger(offset) && offset > (p.pageStarts[index - 1] ?? 0) &&
              offset < p.text.length), '跨页段落的正文位置无效。');
        }
        previousEnd = p.lastPage;
      }
      digest = hash(bytes);
    }
    return transaction(() => {
      const existing = pdf ? db.prepare('SELECT id FROM articles WHERE pdf_hash = ? AND first_page = ? AND last_page = ?')
        .get(digest, pdf.first, pdf.last) : requestId && db.prepare('SELECT id FROM articles WHERE request_id = ?').get(requestId);
      if (existing) return { id: existing.id, reused: true };
      const id = randomUUID();
      const difficulty = estimateDifficulty(paragraphs, dictionary.frequency);
      if (pdf) db.prepare('INSERT OR IGNORE INTO pdfs VALUES (?, ?, ?)').run(digest, bytes, pdf.total);
      db.prepare('INSERT INTO articles VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, title.trim(), source.trim(), pdf ? 'pdf' : 'text', JSON.stringify(difficulty), now(),
          digest ?? null, pdf?.first ?? null, pdf?.last ?? null, pdf ? null : requestId ?? null);
      const insert = db.prepare('INSERT INTO paragraphs VALUES (?, ?, ?, ?, ?, ?)');
      paragraphs.forEach((p, position) => insert.run(id, position, p.text.trim(), pdf ? p.firstPage : null,
        pdf ? p.lastPage : null, JSON.stringify(pdf ? p.pageStarts ?? [] : [])));
      return { id, reused: false };
    });
  }

  function readerPosition(id, position) {
    const row = summary(one.get(id));
    ensure(id !== guideId && Number.isInteger(position) && position >= 0 && position < row.paragraphCount, '阅读位置无效。');
    return row;
  }

  return {
    article,
    listArticles: () => all.all().map(summary),
    saveArticle,
    removeArticle(id) {
      ensure(id !== guideId, '快速开始会保留在书架中。');
      return transaction(() => {
        const result = db.prepare('DELETE FROM articles WHERE id = ?').run(id);
        if (!result.changes) throw new AppError(404, '找不到这篇文章。', 'NOT_FOUND');
        db.prepare('DELETE FROM pdfs WHERE NOT EXISTS (SELECT 1 FROM articles WHERE pdf_hash = pdfs.hash)').run();
      });
    },
    pdf(id) {
      const row = db.prepare('SELECT bytes FROM pdfs JOIN articles ON pdf_hash = hash WHERE id = ?').get(id);
      if (!row) throw new AppError(404, '找不到 PDF 原件。', 'NOT_FOUND');
      return Buffer.from(row.bytes);
    },
    prefs() {
      const saved = db.prepare("SELECT value FROM settings WHERE key = 'reader'").get();
      return saved ? JSON.parse(saved.value) : { size: 20, leading: 1.75, theme: 'light' };
    },
    savePrefs(prefs) {
      const { size, leading, theme } = prefs ?? {};
      ensure(Number.isInteger(size) && size >= 16 && size <= 28 &&
        Number.isFinite(leading) && leading >= 1.45 && leading <= 2.1 && ['light', 'dark'].includes(theme), '排版设置无效。');
      db.prepare("INSERT INTO settings VALUES ('reader', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .run(JSON.stringify({ size, leading, theme }));
    },
    savePosition(id, position) {
      readerPosition(id, position);
      db.prepare(`INSERT INTO reading (article_id, last_position, farthest_position, updated_at) VALUES (?, ?, ?, ?)
        ON CONFLICT(article_id) DO UPDATE SET last_position = excluded.last_position,
        farthest_position = max(reading.farthest_position, excluded.farthest_position), updated_at = excluded.updated_at`)
        .run(id, position, position, now());
      return summary(one.get(id));
    },
    complete(id) {
      const row = readerPosition(id, 0);
      const date = new Date();
      return transaction(() => db.prepare(`INSERT INTO reading VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(article_id) DO UPDATE SET
          farthest_position = excluded.farthest_position,
          completed_at = coalesce(reading.completed_at, excluded.completed_at),
          completed_on = coalesce(reading.completed_on, excluded.completed_on)
        RETURNING completed_at AS completedAt, completed_on AS completedOn`)
        .get(id, row.paragraphCount - 1, row.paragraphCount - 1, date.toISOString(), date.toISOString(), today(date)));
    },
    calendar(month) {
      ensure(typeof month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(month), '月份格式无效。');
      const records = db.prepare(`SELECT a.id, a.title, a.source, r.completed_on AS day
        FROM reading r JOIN articles a ON a.id = r.article_id
        WHERE r.completed_on BETWEEN ? AND ? ORDER BY r.completed_at, a.id`).all(`${month}-01`, `${month}-31`);
      return { today: today(), records };
    },
    today,
    lookup(raw) {
      ensure(typeof raw === 'string' && raw.length <= 240 && normalize(raw), '请输入英文单词或短语。');
      return dictionary.lookup(raw);
    },
    selection(input) {
      const { articleId, position, start, end } = input ?? {};
      ensure(typeof articleId === 'string' && articleId !== guideId && Number.isInteger(position) &&
        Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end > start, '选区位置无效。');
      const p = readParagraph.get(articleId, position);
      ensure(p && end <= p.text.length, '选区超出原文。');
      const sentence = sentenceAt(p.text, start, end);
      ensure(sentence && sentence.text.length <= 4000, '请选择同一句中的英文片段，句子最多 4000 字。');
      return { ...sentence, articleId, position, term: p.text.slice(start, end), ...sourceAt(p, start, end) };
    },
    addWord(input) {
      const selection = this.selection(input);
      const raw = normalize(selection.term);
      ensure(raw && /[a-z]/.test(raw) && raw.length <= 180, '请选择英文单词或短语（最多 180 字）。');
      let entry;
      try { entry = dictionary.lookup(raw); } catch (error) {
        if (error.code !== 'DICTIONARY_UNAVAILABLE') throw error;
      }
      const term = entry?.head || raw;
      const { title } = one.get(selection.articleId);
      return transaction(() => {
        db.prepare(`INSERT INTO words (term, definition, created_at) VALUES (?, ?, ?)
          ON CONFLICT(term) DO UPDATE SET definition = coalesce(words.definition, excluded.definition)`)
          .run(term, entry?.definition ?? null, now());
        db.prepare(`INSERT OR IGNORE INTO occurrences
          (term, article_id, article_title, position, first_page, last_page, sentence, sentence_offset, form)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(term, selection.articleId, title, selection.position, selection.firstPage, selection.lastPage, selection.text, selection.offset, raw);
        return { term };
      });
    },
    listWords() {
      const words = db.prepare('SELECT term, definition, mastery FROM words ORDER BY created_at DESC, term').all();
      const entries = new Map(words.map((word) => [word.term, { ...word, occurrences: [] }]));
      const occurrences = db.prepare(`SELECT term, id, article_id AS articleId, article_title AS articleTitle,
        position, first_page AS firstPage, last_page AS lastPage, sentence, form FROM occurrences ORDER BY id DESC`).all();
      for (const { term, ...occurrence } of occurrences) entries.get(term).occurrences.push(occurrence);
      return [...entries.values()];
    },
    setMastery(term, mastery) {
      ensure(levels.includes(mastery), '掌握度无效。');
      if (!db.prepare('UPDATE words SET mastery = ? WHERE term = ?').run(mastery, term).changes) {
        throw new AppError(404, '找不到这个词条。', 'NOT_FOUND');
      }
    },
    removeWord: (term) => db.prepare('DELETE FROM words WHERE term = ?').run(term),
    cached(key) {
      const row = db.prepare('SELECT content FROM explanations WHERE cache_key = ?').get(key);
      return row ? JSON.parse(row.content) : null;
    },
    cache(key, id, result) {
      db.prepare(`INSERT OR IGNORE INTO explanations SELECT ?, id, ? FROM articles WHERE id = ?`)
        .run(key, JSON.stringify(result), id);
    },
    close() {
      dictionary.close();
      db.close();
    },
  };
}
