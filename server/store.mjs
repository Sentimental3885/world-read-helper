import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { aiConsentVersion, ensureInput as ensure, masteryLevels, pdfLimit, validateAiConsent,
  validateArticleDraft, validateReadingProgress, validateSelection } from '../shared/contracts.ts';
import { createDictionary, normalize } from './dictionary.mjs';
import { estimateDifficulty } from './difficulty.mjs';
import { AppError } from './errors.mjs';
import { resolveSelection } from './selection.mjs';

export const guideId = 'quick-start';
const guide = '把想读的英文 PDF 导入书架，校对正文后就能按自己的字号和行距阅读。遇到生词时，选中它即可查词，也可以把原句一起收藏。随时离开，下次会回到上次阅读的位置。读完后点「读完并打卡」，在日历里留下这次阅读。';
const hash = (data) => createHash('sha256').update(data).digest('hex');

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
    if (version > 5) throw new Error('学习库由更高版本的应用创建，请使用兼容的版本。');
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
    if (version < 3) db.exec(`
    CREATE TABLE occurrences_v3 (
      id INTEGER PRIMARY KEY, term TEXT NOT NULL REFERENCES words(term) ON DELETE CASCADE,
      article_id TEXT REFERENCES articles(id) ON DELETE SET NULL, article_title TEXT NOT NULL,
      position INTEGER NOT NULL, first_page INTEGER, last_page INTEGER,
      sentence TEXT NOT NULL, sentence_offset INTEGER NOT NULL, form TEXT NOT NULL,
      selection_start INTEGER, selection_end INTEGER
    );
    INSERT INTO occurrences_v3 (id, term, article_id, article_title, position, first_page, last_page, sentence, sentence_offset, form)
      SELECT id, term, article_id, article_title, position, first_page, last_page, sentence, sentence_offset, form
      FROM occurrences;
    DROP TABLE occurrences;
    ALTER TABLE occurrences_v3 RENAME TO occurrences;
    CREATE INDEX occurrences_by_term ON occurrences(term);
    CREATE UNIQUE INDEX occurrences_by_selection
      ON occurrences(term, article_id, position, selection_start, selection_end)
      WHERE selection_start IS NOT NULL AND selection_end IS NOT NULL;
    PRAGMA user_version = 3;
    `);
    if (version < 4) db.exec(`
    CREATE TABLE article_figures (
      article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
      ordinal INTEGER NOT NULL, page INTEGER NOT NULL, slot INTEGER NOT NULL,
      rect TEXT NOT NULL, caption TEXT NOT NULL, aspect_ratio REAL,
      PRIMARY KEY (article_id, ordinal)
    );
    PRAGMA user_version = 4;
    `);
    if (version < 5) db.exec("ALTER TABLE paragraphs ADD COLUMN formulas TEXT; PRAGMA user_version = 5;");
    db.exec(`
    CREATE INDEX IF NOT EXISTS occurrences_by_article_position ON occurrences(article_id, position);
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
  const readParagraphs = db.prepare(`SELECT text, first_page AS firstPage, last_page AS lastPage, page_starts AS pageStarts, formulas
    FROM paragraphs WHERE article_id = ? ORDER BY position`);
  const readParagraph = db.prepare(`SELECT text, first_page AS firstPage, last_page AS lastPage, page_starts AS pageStarts
    FROM paragraphs WHERE article_id = ? AND position = ?`);
  const readFigures = db.prepare(`SELECT page, slot, rect, caption, aspect_ratio AS aspectRatio FROM article_figures
    WHERE article_id = ? ORDER BY slot, ordinal`);
  const occurrencesByArticle = db.prepare(`SELECT id, term, position, sentence, form, sentence_offset AS sentenceOffset,
    selection_start AS start, selection_end AS end FROM occurrences
    WHERE article_id = ? AND position BETWEEN ? AND ?`);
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

  function occurrenceRange(row) {
    if (row.start !== null && row.end !== null) return { position: row.position, start: row.start, end: row.end };
    // Older records only have a sentence and form. Recover a range when the match is unique.
    const literal = row.form.split(' ').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/'/g, "['’‘]").replace(/-/g, '[-–‑‐]')).join('\\s+');
    const matches = [...row.sentence.matchAll(new RegExp('(?<![a-z0-9])' + literal + '(?![a-z0-9])', 'gi'))];
    if (matches.length !== 1) return;
    const start = row.sentenceOffset + matches[0].index;
    return { position: row.position, start, end: start + matches[0][0].length };
  }

  function matchingOccurrences({ articleId, position, start, end }) {
    return occurrencesByArticle.all(articleId, position, position).filter((row) => {
      const range = occurrenceRange(row);
      return range?.start === start && range.end === end;
    });
  }

  function article(id) {
    const metadata = summary(one.get(id));
    const paragraphs = readParagraphs.all(id).map(({ formulas, pageStarts, ...p }) =>
      ({ ...p, pageStarts: JSON.parse(pageStarts), ...(formulas ? { formulas: JSON.parse(formulas) } : {}) }));
    const figures = readFigures.all(id).map(({ rect, aspectRatio, ...figure }) =>
      ({ ...figure, rect: JSON.parse(rect), ...(aspectRatio === null ? {} : { aspectRatio }) }));
    const savedSelections = occurrencesByArticle.all(id, 0, paragraphs.length - 1)
      .map(occurrenceRange).filter(Boolean);
    return { ...metadata, paragraphs, figures, savedSelections };
  }

  function saveArticle(input) {
    validateArticleDraft(input);
    const { title, source = '', paragraphs, figures = [], pdf, requestId } = input;
    let bytes;
    let digest;
    if (pdf !== undefined) {
      bytes = Buffer.from(pdf.data, 'base64');
      ensure(bytes.length <= pdfLimit && bytes.toString('latin1', 0, 1024).includes('%PDF-'), '文件不是有效的 PDF，或超过 25 MiB。');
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
      const insert = db.prepare('INSERT INTO paragraphs (article_id, position, text, first_page, last_page, page_starts, formulas) VALUES (?, ?, ?, ?, ?, ?, ?)');
      paragraphs.forEach((p, position) => insert.run(id, position, p.text.trim(), pdf ? p.firstPage : null,
        pdf ? p.lastPage : null, JSON.stringify(pdf ? p.pageStarts ?? [] : []), p.formulas?.length ? JSON.stringify(p.formulas) : null));
      if (figures.length) {
        const insertFigure = db.prepare('INSERT INTO article_figures VALUES (?, ?, ?, ?, ?, ?, ?)');
        figures.forEach(({ page, slot, rect, caption, aspectRatio }, ordinal) =>
          insertFigure.run(id, ordinal, page, slot, JSON.stringify(rect), caption.trim(), aspectRatio ?? null));
      }
      return { id, reused: false };
    });
  }

  function readerArticle(id) {
    const row = summary(one.get(id));
    ensure(id !== guideId, '阅读位置无效。');
    return row;
  }

  function selection(input) {
    validateSelection(input);
    ensure(input.articleId !== guideId, '选区位置无效。');
    const row = readParagraph.get(input.articleId, input.position);
    return resolveSelection(row && { ...row, pageStarts: JSON.parse(row.pageStarts) }, input);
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
    savePosition(id, position, farthestPosition) {
      const row = readerArticle(id);
      const next = validateReadingProgress({ position, farthestPosition }, row.paragraphCount);
      db.prepare(`INSERT INTO reading (article_id, last_position, farthest_position, updated_at) VALUES (?, ?, ?, ?)
        ON CONFLICT(article_id) DO UPDATE SET last_position = excluded.last_position,
        farthest_position = max(reading.farthest_position, excluded.farthest_position), updated_at = excluded.updated_at`)
        .run(id, next.position, next.farthestPosition, now());
      return summary(one.get(id));
    },
    complete(id) {
      const row = readerArticle(id);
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
    selection,
    addWord(input) {
      const selected = selection(input);
      const raw = normalize(selected.term);
      ensure(raw && /[a-z]/.test(raw) && raw.length <= 180, '请选择英文单词或短语（最多 180 字）。');
      let entry;
      try { entry = dictionary.lookup(raw); } catch (error) {
        if (error.code !== 'DICTIONARY_UNAVAILABLE') throw error;
      }
      const term = entry?.head || raw;
      const { title } = one.get(selected.articleId);
      return transaction(() => {
        const existing = matchingOccurrences(input)[0];
        if (existing) return { term: existing.term };
        db.prepare(`INSERT INTO words (term, definition, created_at) VALUES (?, ?, ?)
          ON CONFLICT(term) DO UPDATE SET definition = coalesce(words.definition, excluded.definition)`)
          .run(term, entry?.definition ?? null, now());
        db.prepare(`INSERT INTO occurrences
          (term, article_id, article_title, position, first_page, last_page, sentence, sentence_offset, form, selection_start, selection_end)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`)
          .run(term, selected.articleId, title, selected.position, selected.firstPage, selected.lastPage,
            selected.text, selected.offset, raw, selected.selectionStart, selected.selectionEnd);
        return { term };
      });
    },
    removeOccurrence(input) {
      validateSelection(input);
      return transaction(() => {
        const remove = db.prepare('DELETE FROM occurrences WHERE id = ?');
        const prune = db.prepare('DELETE FROM words WHERE term = ? AND NOT EXISTS (SELECT 1 FROM occurrences WHERE term = ?)');
        for (const { id, term } of matchingOccurrences(input)) {
          remove.run(id);
          prune.run(term, term);
        }
      });
    },
    listWords() {
      const words = db.prepare('SELECT term, definition, mastery FROM words ORDER BY created_at DESC, term').all();
      const entries = new Map(words.map((word) => [word.term, { ...word, occurrences: [] }]));
      const occurrences = db.prepare(`SELECT term, id, article_id AS articleId, article_title AS articleTitle,
        position, first_page AS firstPage, last_page AS lastPage, sentence, form,
        selection_start AS selectionStart, selection_end AS selectionEnd FROM occurrences ORDER BY id DESC`).all();
      for (const { term, ...occurrence } of occurrences) entries.get(term).occurrences.push(occurrence);
      return [...entries.values()];
    },
    setMastery(term, mastery) {
      ensure(masteryLevels.includes(mastery), '掌握度无效。');
      if (!db.prepare('UPDATE words SET mastery = ? WHERE term = ?').run(mastery, term).changes) {
        throw new AppError(404, '找不到这个词条。', 'NOT_FOUND');
      }
    },
    removeWord: (term) => db.prepare('DELETE FROM words WHERE term = ?').run(term),
    aiConsent(provider = 'deepseek') {
      const key = provider === 'deepseek' ? 'ai_consent' : `ai_consent:${provider}`;
      const saved = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
      const consent = saved ? JSON.parse(saved.value) : null;
      return { version: aiConsentVersion, granted: consent?.version === aiConsentVersion && consent.granted === true };
    },
    saveAiConsent(input, provider = 'deepseek') {
      validateAiConsent(input);
      const consent = { version: input.version, granted: input.granted };
      const key = provider === 'deepseek' ? 'ai_consent' : `ai_consent:${provider}`;
      db.prepare('INSERT INTO settings VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
        .run(key, JSON.stringify(consent));
      return consent;
    },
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
