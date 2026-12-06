import { isAiProvider, type AiProvider } from './ai-providers.ts';

export type Theme = 'light' | 'dark';
export type Mastery = '生疏' | '熟悉' | '已掌握';
export const masteryLevels: Mastery[] = ['生疏', '熟悉', '已掌握'];
export type Preferences = { size: number; leading: number; theme: Theme };
export type Difficulty = { level: '入门' | '进阶' | '挑战'; reasons: string[] };
export type Summary = {
  id: string; title: string; source: string; kind: 'guide' | 'pdf' | 'text';
  difficulty: Difficulty | null; createdAt: string; paragraphCount: number;
  firstPage: number | null; lastPage: number | null; totalPages: number | null;
  lastPosition: number | null; farthestPosition: number | null; completedOn: string | null; progress: number;
};
export type Paragraph = { text: string; firstPage: number | null; lastPage: number | null; pageStarts: number[];
  formulas?: ParagraphFormula[] };
export type PageRect = { left: number; top: number; right: number; bottom: number };
export type ParagraphFormula = { page: number; offset: number; rect: PageRect; display: boolean; aspectRatio: number;
  heightInEm?: number; latex?: string };
export const formulaPlaceholder = '\uFFFC';
export const latexLimit = 2000;
// A slot counts the paragraphs preceding a figure; zero means before the first paragraph.
export type ArticleFigure = { page: number; rect: PageRect; slot: number; caption: string; aspectRatio?: number };
export type Article = Summary & { paragraphs: Paragraph[]; figures: ArticleFigure[]; savedSelections?: SavedSelection[] };
export type ArticleDraft = {
  title: string; source?: string; requestId?: string;
  paragraphs: Array<Pick<Paragraph, 'text'> & Partial<Omit<Paragraph, 'text'>>>;
  figures?: ArticleFigure[];
  pdf?: { first: number; last: number; total: number; data: string };
};
export type SavedArticle = { id: string; reused: boolean };
export type SavedWord = { term: string };
export type ReadingProgressUpdate = { position: number; farthestPosition?: number };
export type Completion = { completedOn: string; completedAt: string };
export type Selection = { articleId: string; position: number; start: number; end: number };
export type SavedSelection = Omit<Selection, 'articleId'>;
export type Definition = { term: string; head: string; definition: string | null; inflectedDefinition?: string };
export type Occurrence = Pick<Paragraph, 'firstPage' | 'lastPage'> & {
  id: number; articleId: string | null; articleTitle: string; position: number; sentence: string; form: string;
  selectionStart: number | null; selectionEnd: number | null;
};
export type Word = { term: string; definition: string | null; mastery: Mastery; occurrences: Occurrence[] };
export type ReviewMode = 'context' | 'syntax';
export type ReviewRequest = Selection & { mode: ReviewMode };
export type ReviewPart = { label: string; explanation: string; quote: string; start: number; end: number };
export type Explanation = {
  sentence: string; sentenceOffset: number; parts: ReviewPart[]; cached: boolean;
} & ({ mode: 'context'; meaning: string; usage: string } | { mode: 'syntax'; core: string; translation: string });
export type CalendarRecord = { id: string; title: string; source: string; day: string };
export type AiConsent = { version: number; granted: boolean; provider?: AiProvider };

export const pdfLimit = 25 * 1024 * 1024;
export const pdfPageLimit = 50;
export const figureLimit = 200;
export const captionLimit = 1000;
export const aiConsentVersion = 1;

export class InputError extends Error {
  readonly status = 400;
  readonly code = 'INVALID_INPUT';
}

export function ensureInput(condition: unknown, message: string): asserts condition {
  if (!condition) throw new InputError(message);
}

const isInteger = (value: unknown): value is number => Number.isInteger(value);
const isString = (value: unknown): value is string => typeof value === 'string';
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const isNullableInteger = (value: unknown) => value === null || isInteger(value);

export function isPageRect(value: unknown): value is PageRect {
  if (!isRecord(value)) return false;
  const { left, top, right, bottom } = value;
  const inPage = (edge: unknown): edge is number => typeof edge === 'number' && edge >= 0 && edge <= 1;
  return inPage(left) && inPage(top) && inPage(right) && inPage(bottom) &&
    right - left >= 0.005 && bottom - top >= 0.005;
}

function isFigure(value: unknown): value is ArticleFigure {
  return isRecord(value) && isInteger(value.page) && isInteger(value.slot) &&
    isPageRect(value.rect) && isString(value.caption) && value.caption.length <= captionLimit &&
    (value.aspectRatio === undefined ||
      (typeof value.aspectRatio === 'number' && value.aspectRatio > 0 && Number.isFinite(value.aspectRatio)));
}

function validFigures(value: unknown, first: number | null, last: number | null, count: number): value is ArticleFigure[] {
  return Array.isArray(value) && value.length <= figureLimit && value.every((figure) => isFigure(figure) &&
    first !== null && last !== null && figure.page >= first && figure.page <= last &&
    figure.slot >= 0 && figure.slot <= count);
}

function validFormulas(paragraph: ArticleDraft['paragraphs'][number]) {
  const { formulas, text, firstPage, lastPage, pageStarts = [] } = paragraph;
  if (formulas === undefined) return true;
  if (!Array.isArray(formulas) || formulas.length > 400 || !isInteger(firstPage) || !isInteger(lastPage) ||
    text !== text.trim() || !Array.isArray(pageStarts)) return false;
  let previous = -1;
  return formulas.every((formula) => {
    if (!isRecord(formula) || !isInteger(formula.offset) || formula.offset <= previous ||
      text[formula.offset] !== formulaPlaceholder || !isInteger(formula.page) || !isPageRect(formula.rect) ||
      typeof formula.display !== 'boolean' || typeof formula.aspectRatio !== 'number' || formula.aspectRatio <= 0 ||
      !Number.isFinite(formula.aspectRatio) ||
      (formula.heightInEm !== undefined && (typeof formula.heightInEm !== 'number' ||
        formula.heightInEm <= 0 || !Number.isFinite(formula.heightInEm))) ||
      (formula.latex !== undefined && (!isString(formula.latex) || !formula.latex.trim() || formula.latex.length > latexLimit))) return false;
    previous = formula.offset;
    return formula.page === firstPage + pageStarts.filter((start) => start <= formula.offset).length && formula.page <= lastPage;
  });
}

export function validateArticleDraft(input: unknown): asserts input is ArticleDraft {
  const { title, source = '', paragraphs, figures = [], pdf, requestId } = (input ?? {}) as Partial<ArticleDraft>;
  ensureInput(typeof title === 'string' && title.trim().length > 0 && title.trim().length <= 120, '请输入 1 至 120 字的文章标题。');
  ensureInput(typeof source === 'string' && source.trim().length <= 120, '来源最多 120 字。');
  ensureInput(Array.isArray(paragraphs) && paragraphs.length > 0 && paragraphs.length <= 2500, '正文须包含 1 至 2500 段。');
  ensureInput(paragraphs.every((p) => typeof p?.text === 'string' && p.text.trim() && p.text.length <= 50000), '每段须包含正文且最多 50000 字。');
  ensureInput(paragraphs.reduce((sum, p) => sum + p.text.length, 0) <= 1000000, '正文总长度最多 100 万字。');
  ensureInput(requestId === undefined || (typeof requestId === 'string' && /^[a-z\d-]{16,80}$/i.test(requestId)), '保存标识无效。');
  if (pdf === undefined) {
    ensureInput(validFigures(figures, null, null, paragraphs.length), '只有 PDF 文章可以保存原页插图。');
    ensureInput(paragraphs.every(({ formulas }) => formulas === undefined), '只有 PDF 文章可以保存原页公式。');
    return;
  }
  ensureInput(pdf && [pdf.total, pdf.first, pdf.last].every(isInteger) &&
    pdf.first >= 1 && pdf.first <= pdf.last && pdf.last <= pdf.total && pdf.total <= pdfPageLimit, 'PDF 页范围无效，文件最多 50 页。');
  ensureInput(typeof pdf.data === 'string' && pdf.data.length <= Math.ceil(pdfLimit / 3) * 4 &&
    pdf.data.length % 4 === 0 && !/[^A-Za-z0-9+/=]/.test(pdf.data), 'PDF 数据无效或超过 25 MiB。');
  ensureInput(validFigures(figures, pdf.first, pdf.last, paragraphs.length), '插图数量、原页、裁剪范围、正文位置或图注无效。');
  let previousEnd = pdf.first;
  for (const p of paragraphs) {
    ensureInput(isInteger(p.firstPage) && isInteger(p.lastPage) &&
      p.firstPage >= previousEnd && p.firstPage <= p.lastPage && p.lastPage <= pdf.last, '正文段落的来源页无效。');
    if (p.pageStarts !== undefined) {
      ensureInput(Array.isArray(p.pageStarts) && p.pageStarts.length === p.lastPage - p.firstPage &&
        (!p.pageStarts.length || p.text === p.text.trim()) &&
        p.pageStarts.every((offset, index, starts) => isInteger(offset) && offset > (starts[index - 1] ?? 0) &&
          offset < p.text.length), '跨页段落的正文位置无效。');
    }
    ensureInput(validFormulas(p), '公式的原页、裁剪范围或正文位置无效。');
    previousEnd = p.lastPage;
  }
}

export function validateReadingProgress(input: unknown, paragraphCount: number): Required<ReadingProgressUpdate> {
  const { position, farthestPosition = position } = (input ?? {}) as Partial<ReadingProgressUpdate>;
  ensureInput(isInteger(position) && position >= 0 && position < paragraphCount, '阅读位置无效。');
  ensureInput(isInteger(farthestPosition) && farthestPosition >= position && farthestPosition < paragraphCount, '最远阅读位置无效。');
  return { position, farthestPosition };
}

export function validateSelection(input: unknown): asserts input is Selection {
  const { articleId, position, start, end } = (input ?? {}) as Partial<Selection>;
  ensureInput(typeof articleId === 'string' && isInteger(position) && position >= 0 &&
    isInteger(start) && isInteger(end) && start >= 0 && end > start, '选区位置无效。');
}

export function validateReviewRequest(input: unknown): asserts input is ReviewRequest {
  const mode = (input as Partial<ReviewRequest> | null)?.mode;
  ensureInput(mode === 'context' || mode === 'syntax', '解释类型无效。');
  validateSelection(input);
}

export function validateAiConsent(input: unknown): asserts input is AiConsent {
  const { version, granted } = (input ?? {}) as Partial<AiConsent>;
  ensureInput(version === aiConsentVersion && typeof granted === 'boolean', 'AI 同意说明版本无效，请刷新页面后重试。');
}

function isSummary(value: unknown): value is Summary {
  if (!isRecord(value)) return false;
  const { id, title, source, kind, difficulty, createdAt, paragraphCount, firstPage, lastPage,
    totalPages, lastPosition, farthestPosition, completedOn, progress } = value;
  return isString(id) && isString(title) && isString(source) && isString(createdAt) &&
    (kind === 'guide' || kind === 'pdf' || kind === 'text') &&
    (difficulty === null || (isRecord(difficulty) &&
      ['入门', '进阶', '挑战'].some((level) => level === difficulty.level) &&
      Array.isArray(difficulty.reasons) && difficulty.reasons.every(isString))) &&
    isInteger(paragraphCount) && isInteger(progress) &&
    [firstPage, lastPage, totalPages, lastPosition, farthestPosition].every(isNullableInteger) &&
    (completedOn === null || isString(completedOn));
}

function isParagraph(value: unknown): value is Paragraph {
  return isRecord(value) && isString(value.text) && isNullableInteger(value.firstPage) &&
    isNullableInteger(value.lastPage) && Array.isArray(value.pageStarts) && value.pageStarts.every(isInteger) &&
    validFormulas(value as Paragraph);
}

function isExplanation(value: unknown): value is Explanation {
  if (!isRecord(value) || !isString(value.sentence) || !isInteger(value.sentenceOffset) ||
    typeof value.cached !== 'boolean' || !Array.isArray(value.parts) || !value.parts.every((part) =>
      isRecord(part) && isString(part.label) && isString(part.explanation) && isString(part.quote) &&
      isInteger(part.start) && isInteger(part.end))) return false;
  return value.mode === 'context' ? isString(value.meaning) && isString(value.usage) :
    value.mode === 'syntax' && isString(value.core) && isString(value.translation);
}

export const response = {
  articleList: (value: unknown): value is Summary[] => Array.isArray(value) && value.every(isSummary),
  article: (value: unknown): value is Article =>
    isSummary(value) && 'paragraphs' in value && Array.isArray(value.paragraphs) && value.paragraphs.every(isParagraph) &&
      'figures' in value && validFigures(value.figures, value.firstPage, value.lastPage, value.paragraphs.length) &&
      (!('savedSelections' in value) || (Array.isArray(value.savedSelections) && value.savedSelections.every((range) =>
        isRecord(range) && isInteger(range.position) && isInteger(range.start) && isInteger(range.end)))),
  savedArticle: (value: unknown): value is SavedArticle => isRecord(value) && isString(value.id) && typeof value.reused === 'boolean',
  progress: isSummary,
  completion: (value: unknown): value is Completion => isRecord(value) && isString(value.completedOn) && isString(value.completedAt),
  savedWord: (value: unknown): value is SavedWord => isRecord(value) && isString(value.term),
  explanation: isExplanation,
  aiConsent: (value: unknown): value is AiConsent => isRecord(value) && isInteger(value.version) &&
    typeof value.granted === 'boolean' && (value.provider === undefined || isAiProvider(value.provider)),
};
