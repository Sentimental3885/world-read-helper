import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, PDFDocumentLoadingTask } from 'pdfjs-dist';

export function PdfView({ document, url, page }: { document?: PDFDocumentProxy; url?: string; page: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState('正在渲染原页…');
  useEffect(() => {
    const controller = new AbortController();
    let loading: PDFDocumentLoadingTask | undefined;
    const canvas = canvasRef.current!;
    setStatus('正在渲染原页…');
    async function render() {
      const pdf = await import('./pdf');
      if (controller.signal.aborted) return;
      try {
        if (!document && url) loading = pdf.loadPdf(url);
        const original = document ?? await loading?.promise;
        if (!original) return;
        await pdf.drawPage(original, page, canvas, 1440, controller.signal);
        if (!controller.signal.aborted) setStatus('');
      } catch (error) {
        if (!controller.signal.aborted) setStatus(pdf.pdfError(error));
      }
    }
    void render().catch(() => { if (!controller.signal.aborted) setStatus('无法加载 PDF 渲染器。'); });
    return () => {
      controller.abort();
      void loading?.destroy().catch(() => {});
    };
  }, [document, url, page]);
  return <div className="pdf-view">
    {status && <p role="status">{status}</p>}
    <canvas ref={canvasRef} hidden={Boolean(status)} aria-label={'PDF 原页，第 ' + page + ' 页'} />
  </div>;
}
