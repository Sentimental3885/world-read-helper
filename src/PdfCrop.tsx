import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { PageRect } from '../shared/contracts';

export function PdfCrop({ document, page, rect, label, error, onNeeded, aspectRatio, formulaHeight }: {
  document?: PDFDocumentProxy; page: number; rect: PageRect; label: string; error?: string;
  onNeeded?: () => void; aspectRatio?: number; formulaHeight?: number;
}) {
  const target = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const ratio = aspectRatio && Math.min(formulaHeight ? 80 : 20, Math.max(0.08, aspectRatio));
  const width = ratio && (formulaHeight
    ? `min(100%, ${formulaWidth(ratio, formulaHeight)})`
    : `min(100%, ${ratio * 520}px)`);

  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      if (!entries[0].isIntersecting) return;
      setNear(true);
      observer.disconnect();
    }, { rootMargin: '400px' });
    observer.observe(target.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (near) onNeeded?.();
  }, [near, onNeeded]);

  useEffect(() => {
    if (!document || !near) return;
    let current = true;
    setStatus('loading');
    void import('./pdf').then(async ({ cropPage }) => {
      if (!current) return;
      const { source, x, y, width, height } = await cropPage(document, page, rect);
      if (!current) return;
      const output = canvas.current!;
      output.width = Math.max(1, Math.round(width));
      output.height = Math.max(1, Math.round(height));
      output.getContext('2d')!.drawImage(source, x, y, width, height, 0, 0, output.width, output.height);
      setStatus('ready');
    }).catch(() => { if (current) setStatus('failed'); });
    return () => { current = false; };
  }, [document, near, page, rect]);

  // Reserve the same space before and after rendering so a late-loading image
  // above the reading position cannot move the user's resumed paragraph.
  return <span ref={target} className={'pdf-crop' + (ratio ? ' sized-crop' : '')} style={width ?
    { aspectRatio: ratio, width } : undefined}>
    {status !== 'ready' && <span className="muted crop-placeholder">
      {formulaHeight ? (error || status === 'failed' ? '原页' : '…') :
        error || (status === 'failed' ? '插图无法显示，可打开原页查看。' : '插图待加载…')}
    </span>}
    <canvas ref={canvas} role="img" aria-label={label} hidden={status !== 'ready'} />
  </span>;
}

export function formulaWidth(ratio: number, height: number) {
  return `${Math.min(80, Math.max(0.08, ratio)) * Math.min(4, Math.max(0.8, height))}em`;
}
