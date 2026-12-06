import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { latexLimit } from '../shared/contracts';
import { cropRatio, type DraftFormula, type DraftPage } from './import-draft';
import { PdfCrop } from './PdfCrop';

export function ImportFormulas({ draft, document, page, busy, onChange, onRemove, onCrop, onLocate }: {
  draft: DraftPage; document: PDFDocumentProxy; page: number; busy: boolean;
  onChange: (token: string, change: Partial<DraftFormula>) => void; onRemove: (formula: DraftFormula) => void;
  onCrop: (token: string, trigger: HTMLButtonElement) => void; onLocate: (token: string) => void;
}) {
  const formulas = draft.formulas.filter(({ token }) => draft.text.includes(token));
  return <section className="import-figures import-formulas" aria-label={`第 ${page} 页公式`}>
    <div className="row import-figures-heading">
      <h2>本页公式</h2>
      <button type="button" disabled={busy} onClick={(event) => onCrop('new-formula', event.currentTarget)}>
        框选原页公式
      </button>
    </div>
    <p className="muted">将光标放在插入位置，或选中要替换的文字，再框选原页公式。</p>
    {formulas.map((formula) => <fieldset key={formula.token} disabled={busy} className="figure-candidate" data-figure-id={formula.token}>
      <legend tabIndex={-1}>{formula.token.slice(1, -1)}</legend>
      <PdfCrop document={document} page={page} rect={formula.rect} label={formula.token.slice(1, -1) + ' 原页预览'}
        aspectRatio={cropRatio(formula.rect, draft.pageRatio ?? 0.75)} formulaHeight={formula.display ? 3 : 1.8} />
      <div className="figure-actions row">
        <button type="button" onClick={() => onLocate(formula.token)}>在原页定位公式</button>
        <button type="button" onClick={(event) => onCrop(formula.token, event.currentTarget)}>重画公式裁剪框</button>
        <button type="button" onClick={() => onRemove(formula)}>{formula.fallback ? '恢复提取文字' : '移除公式'}</button>
      </div>
      <label className="inline-label"><input type="checkbox" checked={formula.display}
        onChange={(event) => onChange(formula.token, { display: event.target.checked })} /> 单独成行</label>
      <LatexEditor formula={formula} onChange={(latex) => onChange(formula.token, { latex })} />
    </fieldset>)}
  </section>;
}

function LatexEditor({ formula, onChange }: { formula: DraftFormula; onChange: (latex?: string) => void }) {
  const input = useRef<HTMLTextAreaElement>(null);
  const [html, setHtml] = useState<string>();
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  async function useLatex() {
    const latex = input.current?.value.trim() ?? '';
    if (!latex) {
      setError('请输入 LaTeX。');
      return;
    }
    setChecking(true);
    try {
      const { renderFormula } = await import('./formula-latex');
      if (!mounted.current) return;
      const rendered = renderFormula(latex, formula.display);
      if (!rendered) {
        setError('这段 LaTeX 无法渲染，请核对语法。');
        return;
      }
      setHtml(rendered);
      setError('');
      onChange(latex);
    } catch {
      if (mounted.current) setError('无法载入公式渲染器，请重试。');
    } finally {
      if (mounted.current) setChecking(false);
    }
  }
  return <details className="formula-latex">
    <summary>{formula.latex ? '已采用 LaTeX' : '输入 LaTeX（选填）'}</summary>
    <label>LaTeX <textarea ref={input} lang="en" rows={2} maxLength={latexLimit} defaultValue={formula.latex}
      readOnly={checking} onChange={() => { setError(''); setHtml(undefined); }} /></label>
    {html && <div className="latex-preview" dangerouslySetInnerHTML={{ __html: html }} />}
    {error && <p role="alert" className="page-note review">{error}</p>}
    <div className="row figure-actions">
      <button type="button" disabled={checking} onClick={() => void useLatex()}>验证并采用 LaTeX</button>
      {formula.latex && <button type="button" disabled={checking} onClick={() => { onChange(undefined); setHtml(undefined); }}>使用原页裁剪</button>}
    </div>
  </details>;
}
