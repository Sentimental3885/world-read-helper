import { AnnotationMode, getDocument, GlobalWorkerOptions, Util, type PDFDocumentProxy } from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { groupLines, reflowOcr, reflowPages, type LayoutChoice, type PageLayout, type PdfPiece } from './pdf-layout';
import { photosFromOperators, type PhotoBox } from './pdf-photos';
import { groupLeadingDiagram, suggestFigures, type FigureSuggestion } from './pdf-figure-layout';
import type { PageRect } from '../shared/contracts';

export type OcrResult = ReturnType<typeof reflowOcr> & { confidence: number };
export type ExtractedPage = ReturnType<typeof reflowPages>[number] & { figures: FigureSuggestion[]; photoNote?: string; pageRatio?: number };

GlobalWorkerOptions.workerSrc = workerSrc;
export function loadPdf(source: Uint8Array | string) {
  return getDocument({
    ...(typeof source === 'string' ? { url: source } : { data: source }),
    cMapUrl: '/pdf/cmaps/', cMapPacked: true,
    standardFontDataUrl: '/pdf/standard_fonts/',
    wasmUrl: '/pdf/wasm/', iccUrl: '/pdf/iccs/',
    enableXfa: false, stopAtErrors: true, maxImageSize: 25_000_000,
  });
}

export function pdfError(error: unknown) {
  if (error instanceof Error) {
    if (error.name === 'PasswordException') return '这个 PDF 已加密，请使用解密后的文件或粘贴正文。';
    if (error.name === 'InvalidPDFException') return 'PDF 文件损坏或格式不正确，请更换文件或粘贴正文。';
    if (error.name === 'ResponseException') return '无法读取 PDF，请检查文件是否仍在书架。';
  }
  return 'PDF 无法打开或渲染，请尝试其他文件或粘贴正文。';
}

export async function extractPages(document: PDFDocumentProxy, first: number, last: number,
  onPage: (page: number) => void, signal: AbortSignal, choices: Record<number, LayoutChoice | undefined> = {}): Promise<ExtractedPage[]> {
  const layouts: (PageLayout | null)[] = [];
  const photos: PhotoBox[][] = [];
  const photoNotes: (string | undefined)[] = [];
  const pageRatios: number[] = [];
  const optionalContent = document.getOptionalContentConfig().catch(() => null);
  for (let page = first; page <= last; page++) {
    signal.throwIfAborted();
    onPage(page);
    const index = page - first;
    layouts[index] = null;
    photos[index] = [];
    try {
      const original = await cancelable(document.getPage(page), signal);
      const viewport = original.getViewport({ scale: 1 });
      pageRatios[index] = viewport.width / viewport.height;
      const [text, operators] = await cancelable(Promise.allSettled([
        original.getTextContent(),
        original.getOperatorList({ annotationMode: AnnotationMode.DISABLE }),
      ]), signal);
      if (text.status === 'fulfilled') {
        const pieces: PdfPiece[] = [];
        let placementUncertain = false;
        for (const item of text.value.items) {
          if (!('str' in item) || !item.str) continue;
          const matrix = Util.transform(viewport.transform, item.transform);
          if (Math.abs(matrix[1]) > Math.abs(matrix[0]) * 0.35 || item.dir !== 'ltr') placementUncertain = true;
          const style = text.value.styles[item.fontName];
          pieces.push({ str: item.str, x: matrix[4], y: matrix[5], height: Math.max(1, item.height), width: item.width,
            font: item.fontName, ascent: style?.ascent, descent: style?.descent });
        }
        layouts[index] = groupLines(pieces, viewport.width, viewport.height, placementUncertain, choices[page]);
      }
      if (operators.status === 'rejected') throw operators.reason;
      const config = await cancelable(optionalContent, signal);
      const detected = photosFromOperators(operators.value, viewport, (group) => config?.isVisible(group) ?? true);
      const layout = layouts[index];
      photos[index] = layout ? groupLeadingDiagram(layout, detected.photos) : detected.photos;
      if (detected.truncated) photoNotes[index] = '此页图片较多，仅显示前 40 个候选；可手动补充。';
    } catch {
      signal.throwIfAborted();
      photoNotes[index] = '此页未完成照片检测，可在原页手动框选。';
    }
  }
  signal.throwIfAborted();
  const drafts = reflowPages(layouts, photos.map((page) => page.length > 0));
  const figures = suggestFigures(drafts, photos);
  return drafts.map((draft, index) =>
    ({ ...draft, figures: figures[index], photoNote: photoNotes[index], pageRatio: pageRatios[index] }));
}

function cancelable<T>(promise: Promise<T>, signal: AbortSignal, cancel?: () => void) {
  return new Promise<T>((resolve, reject) => {
    const abort = () => {
      cancel?.();
      reject(signal.reason);
    };
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
  });
}

export async function drawPage(document: PDFDocumentProxy, pageNumber: number, canvas: HTMLCanvasElement,
  maxSide: number, signal: AbortSignal) {
  signal.throwIfAborted();
  const page = await document.getPage(pageNumber);
  signal.throwIfAborted();
  const natural = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: maxSide / Math.max(natural.width, natural.height) });
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const task = page.render({ canvas, viewport, annotationMode: AnnotationMode.DISABLE, background: '#ffffff' });
  const cancel = () => task.cancel();
  signal.addEventListener('abort', cancel, { once: true });
  try {
    await task.promise;
    signal.throwIfAborted();
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}

type RenderedPage = { canvas: HTMLCanvasElement; ready: Promise<void>; finished: boolean };
const cropPages = new WeakMap<PDFDocumentProxy, { pages: Map<number, RenderedPage>; signal: AbortController; queue: Promise<void> }>();

export function releaseCropPages(pdf: PDFDocumentProxy) {
  cropPages.get(pdf)?.signal.abort();
  cropPages.delete(pdf);
}

export async function cropPage(pdf: PDFDocumentProxy, page: number, rect: PageRect) {
  let cache = cropPages.get(pdf);
  if (!cache) {
    cache = { pages: new Map(), signal: new AbortController(), queue: Promise.resolve() };
    cropPages.set(pdf, cache);
  }
  const { pages, signal } = cache;
  let rendered = pages.get(page);
  if (!rendered) {
    const canvas = document.createElement('canvas');
    const ready = cache.queue.then(() => drawPage(pdf, page, canvas, 1800, signal.signal));
    cache.queue = ready.catch(() => {});
    const entry: RenderedPage = { canvas, ready, finished: false };
    rendered = entry;
    void ready.then(() => {
      entry.finished = true;
      const finished = [...pages].filter(([, value]) => value.finished);
      for (const [old] of finished.slice(0, Math.max(0, finished.length - 3))) pages.delete(old);
    }, () => pages.delete(page));
  }
  pages.delete(page);
  pages.set(page, rendered);
  await rendered.ready;
  const source = rendered.canvas;
  return { source, x: rect.left * source.width, y: rect.top * source.height,
    width: (rect.right - rect.left) * source.width, height: (rect.bottom - rect.top) * source.height };
}

export async function recognizePages(pdf: PDFDocumentProxy, pages: number[], signal: AbortSignal,
  onProgress: (page: number, percentage: number) => void,
  onResult: (page: number, result: OcrResult | null) => void) {
  const { createWorker, OEM } = await import('tesseract.js');
  signal.throwIfAborted();
  let active = pages[0];
  let rejectStartup: ((reason: unknown) => void) | undefined;
  const startupFailure = new Promise<never>((_, reject) => { rejectStartup = reject; });
  const workerReady = createWorker('eng', OEM.LSTM_ONLY, {
    workerPath: '/ocr/worker.min.js', corePath: '/ocr/core', langPath: '/ocr',
    workerBlobURL: false, gzip: true, cacheMethod: 'none',
    logger: (message) => onProgress(active, message.status === 'recognizing text' ? Math.round(message.progress * 100) : 0),
    errorHandler: (error) => rejectStartup?.(new Error(String(error))),
  });
  const startSignal = AbortSignal.any([signal, AbortSignal.timeout(30000)]);
  const worker = await cancelable(Promise.race([workerReady, startupFailure]), startSignal, () => {
    void workerReady.then((ready) => ready.terminate()).catch(() => {});
  });
  rejectStartup = undefined;
  try {
    for (const page of pages) {
      signal.throwIfAborted();
      active = page;
      onProgress(page, 0);
      try {
        const canvas = document.createElement('canvas');
        await drawPage(pdf, page, canvas, 2100, signal);
        const { data } = await cancelable(worker.recognize(canvas), signal);
        onResult(page, { ...reflowOcr(data.text), confidence: data.confidence });
      } catch (error) {
        if (signal.aborted) throw error;
        onResult(page, null);
      }
    }
  } finally {
    await worker.terminate();
  }
}
