import { AnnotationMode, getDocument, GlobalWorkerOptions, Util, type PDFDocumentProxy } from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { groupLines, reflowOcr, reflowPages, type PageLayout, type PdfPiece } from './pdf-layout';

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
  onPage: (page: number) => void, signal: AbortSignal) {
  const layouts: (PageLayout | null)[] = [];
  for (let page = first; page <= last; page++) {
    signal.throwIfAborted();
    onPage(page);
    try {
      const original = await document.getPage(page);
      const viewport = original.getViewport({ scale: 1 });
      const content = await original.getTextContent();
      const pieces: PdfPiece[] = [];
      let placementUncertain = false;
      for (const item of content.items) {
        if (!('str' in item) || !item.str) continue;
        const matrix = Util.transform(viewport.transform, item.transform);
        if (Math.abs(matrix[1]) > Math.abs(matrix[0]) * 0.35 || item.dir !== 'ltr') placementUncertain = true;
        pieces.push({ str: item.str, x: matrix[4], y: matrix[5], height: Math.max(1, item.height), width: item.width });
      }
      layouts.push(groupLines(pieces, viewport.width, viewport.height, placementUncertain));
    } catch {
      layouts.push(null);
    }
  }
  signal.throwIfAborted();
  return reflowPages(layouts);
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
  await cancelable(task.promise, signal, () => task.cancel());
}

export async function recognizePages(pdf: PDFDocumentProxy, pages: number[], signal: AbortSignal,
  onProgress: (page: number, percentage: number) => void,
  onResult: (page: number, result: { text: string; confidence: number } | null) => void) {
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
        onResult(page, { text: reflowOcr(data.text), confidence: data.confidence });
      } catch (error) {
        if (signal.aborted) throw error;
        onResult(page, null);
      }
    }
  } finally {
    await worker.terminate();
  }
}
