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
export type Paragraph = { text: string; firstPage: number | null; lastPage: number | null; pageStarts: number[] };
export type Article = Summary & { paragraphs: Paragraph[] };
export type Selection = { articleId: string; position: number; start: number; end: number };
export type Definition = { term: string; head: string; definition: string | null; inflectedDefinition?: string };
export type Occurrence = ParagraphSource & {
  id: number; articleId: string | null; articleTitle: string; position: number; sentence: string; form: string;
};
type ParagraphSource = Pick<Paragraph, 'firstPage' | 'lastPage'>;
export type Word = { term: string; definition: string | null; mastery: Mastery; occurrences: Occurrence[] };
export type ReviewMode = 'context' | 'syntax';
export type ReviewPart = { label: string; explanation: string; quote: string; start: number; end: number };
export type Explanation = {
  sentence: string; sentenceOffset: number; parts: ReviewPart[]; cached: boolean;
} & ({ mode: 'context'; meaning: string; usage: string } | { mode: 'syntax'; core: string; translation: string });
export type CalendarRecord = { id: string; title: string; source: string; day: string };

export class ApiError extends Error {
  constructor(message: string, public code?: string) { super(message); }
}

export async function api<T>(path: string, options?: { method?: string; body?: unknown; signal?: AbortSignal; keepalive?: boolean }): Promise<T> {
  let response: Response;
  try {
    response = await fetch('/api' + path, {
      ...options,
      headers: options?.body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: options?.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch (error) {
    if (options?.signal?.aborted) throw error;
    throw new ApiError('无法连接本地服务，请确认应用正在运行。', 'LOCAL_OFFLINE');
  }
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw new ApiError(detail.message ?? '操作失败，请重试。', detail.code);
  }
  return response.status === 204 ? undefined as T : await response.json() as T;
}

export const message = (error: unknown) => error instanceof Error ? error.message : '操作失败，请重试。';
export const articleUrl = (id: string, position?: number, page?: number) =>
  '#reader/' + id + (position === undefined ? '' : '/' + position) + (page === undefined ? '' : '?page=' + page);
