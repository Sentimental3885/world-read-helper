import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { PDFDocumentProxy, PDFDocumentLoadingTask } from 'pdfjs-dist';

export function useRemotePdf(url?: string) {
  const [result, setResult] = useState<{ url: string; document?: PDFDocumentProxy; error?: string }>();
  useEffect(() => {
    if (!url) return;
    const address = url;
    const controller = new AbortController();
    let loading: PDFDocumentLoadingTask | undefined;
    let release: (() => void) | undefined;
    async function load() {
      const pdf = await import('./pdf');
      if (controller.signal.aborted) return;
      try {
        loading = pdf.loadPdf(address);
        const original = await loading.promise;
        release = () => pdf.releaseCropPages(original);
        if (!controller.signal.aborted) setResult({ url: address, document: original });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ url: address, error: pdf.pdfError(error) });
      }
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setResult({ url: address, error: '无法加载 PDF 渲染器。' });
    });
    return () => {
      controller.abort();
      release?.();
      void loading?.destroy().catch(() => {});
    };
  }, [url]);
  return url && result?.url === url ? result : undefined;
}

export function PdfView({ document, page, error, overlay, maxSide = 1440 }: {
  document?: PDFDocumentProxy; page: number; error?: string; overlay?: ReactNode; maxSide?: number;
}) {
  return document ? <PdfCanvas document={document} page={page} overlay={overlay} maxSide={maxSide} /> :
    <div className="pdf-view"><p className="motion-status" role={error ? 'alert' : 'status'}>{error || '正在加载 PDF 原件…'}</p></div>;
}

function PdfCanvas({ document, page, overlay, maxSide }: {
  document: PDFDocumentProxy; page: number; overlay?: ReactNode; maxSide: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const queue = useRef(Promise.resolve());
  const [rendered, setRendered] = useState<{ document: PDFDocumentProxy; page: number; maxSide: number; status: string }>();
  const current = rendered?.document === document && rendered.page === page && rendered.maxSide === maxSide ? rendered : undefined;
  const status = current?.status ?? '正在渲染原页…';
  useEffect(() => {
    const controller = new AbortController();
    const canvas = canvasRef.current!;
    setRendered(undefined);
    async function render() {
      if (controller.signal.aborted) return;
      const pdf = await import('./pdf');
      if (controller.signal.aborted) return;
      try {
        await pdf.drawPage(document, page, canvas, maxSide, controller.signal);
        if (!controller.signal.aborted) setRendered({ document, page, maxSide, status: '' });
      } catch (error) {
        if (!controller.signal.aborted) setRendered({ document, page, maxSide, status: pdf.pdfError(error) });
      }
    }
    // Wait for the cancelled render to release the canvas before drawing the next page.
    queue.current = queue.current.then(render).catch(() => {
      if (!controller.signal.aborted) setRendered({ document, page, maxSide, status: '无法加载 PDF 渲染器。' });
    });
    return () => controller.abort();
  }, [document, page, maxSide]);
  return <div className="pdf-view">
    {status && <p className="motion-status" role={current ? 'alert' : 'status'}>{status}</p>}
    <div className="pdf-sheet" hidden={Boolean(status)}>
      <canvas ref={canvasRef} aria-label={'PDF 原页，第 ' + page + ' 页'} />
      {!status && overlay}
    </div>
  </div>;
}
