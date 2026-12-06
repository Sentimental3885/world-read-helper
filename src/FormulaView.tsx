import { useEffect, useState, type CSSProperties } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { ParagraphFormula } from '../shared/contracts';
import { PdfCrop, formulaWidth } from './PdfCrop';

export function FormulaView({ formula, document, error, onNeeded, onOpen }: {
  formula: ParagraphFormula; document?: PDFDocumentProxy; error?: string; onNeeded: () => void;
  onOpen: (trigger: HTMLButtonElement) => void;
}) {
  const { latex, display, rect, page, aspectRatio, heightInEm } = formula;
  const [rendered, setRendered] = useState<{ latex: string; html: string }>();
  useEffect(() => {
    if (!latex) return;
    let current = true;
    void import('./formula-latex').then(({ renderFormula }) => {
      const html = renderFormula(latex, display);
      if (current && html) setRendered({ latex, html });
    }).catch(() => {});
    return () => { current = false; };
  }, [latex, display]);
  const html = rendered?.latex === latex ? rendered?.html : undefined;
  const height = heightInEm ?? (display ? 2.4 : 1.15);
  return <span className={'reader-formula' + (display ? ' display-formula' : '')}
    data-crop={!html || undefined} style={{ '--formula-width': formulaWidth(aspectRatio, height) } as CSSProperties}>
    <button type="button" aria-label={`查看 PDF 第 ${page} 页的公式`} onClick={(event) => onOpen(event.currentTarget)}>
      {html ? <span dangerouslySetInnerHTML={{ __html: html }} /> :
        <PdfCrop document={document} error={error} page={page} rect={rect} aspectRatio={aspectRatio}
          formulaHeight={height} label="原页公式" onNeeded={onNeeded} />}
    </button>
  </span>;
}
