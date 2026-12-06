import { response as contract, type AiConsent, type ArticleDraft, type ReadingProgressUpdate, type ReviewRequest,
  type Selection } from '../shared/contracts';
export { masteryLevels } from '../shared/contracts';
export type {
  Article, CalendarRecord, Definition, Explanation, Mastery, Paragraph, Preferences, ReviewMode, Summary, Word,
} from '../shared/contracts';

export class ApiError extends Error {
  constructor(message: string, public code?: string) { super(message); }
}

type RequestOptions = { method?: string; body?: unknown; signal?: AbortSignal; keepalive?: boolean };

export async function api<T>(path: string, options?: RequestOptions): Promise<T> {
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

async function request<T>(path: string, matches: (value: unknown) => value is T, options?: RequestOptions): Promise<T> {
  const result = await api<unknown>(path, options);
  if (!matches(result)) throw new ApiError('本地服务返回了不兼容的数据，请刷新页面后重试。', 'INVALID_RESPONSE');
  return result;
}

export const articleApi = {
  list: (signal: AbortSignal) => request('/articles', contract.articleList, { signal }),
  get: (id: string, signal?: AbortSignal) => request('/articles/' + id, contract.article, { signal }),
  save: (body: ArticleDraft) => request('/articles', contract.savedArticle, { method: 'POST', body }),
  savePosition: (id: string, body: ReadingProgressUpdate) =>
    request('/articles/' + id + '/position', contract.progress, { method: 'PUT', body, keepalive: true }),
  finish: (id: string) => request('/articles/' + id + '/finish', contract.completion, { method: 'POST' }),
};

export const saveWord = (body: Selection) => request('/words', contract.savedWord, { method: 'POST', body });
export const removeWordOccurrence = (body: Selection) => api<void>('/word-occurrences', { method: 'DELETE', body });

export const aiApi = {
  explain: (body: ReviewRequest, signal: AbortSignal) => request('/ai', contract.explanation, { method: 'POST', body, signal }),
  consent: (signal: AbortSignal) => request('/ai/consent', contract.aiConsent, { signal }),
  saveConsent: (body: AiConsent, signal: AbortSignal) => request('/ai/consent', contract.aiConsent, { method: 'PUT', body, signal }),
};

export const message = (error: unknown) => error instanceof Error ? error.message : '操作失败，请重试。';
export function articleUrl(id: string, position?: number, page?: number, source?: { start: number; end: number }) {
  const query = new URLSearchParams();
  if (page !== undefined) query.set('page', String(page));
  if (source) {
    query.set('start', String(source.start));
    query.set('end', String(source.end));
  }
  return '#reader/' + id + (position === undefined ? '' : '/' + position) + (query.size ? '?' + query : '');
}
