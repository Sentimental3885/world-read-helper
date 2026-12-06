import katex from 'katex';
import 'katex/dist/katex.min.css';

export function renderFormula(latex: string, display: boolean): string | undefined {
  try {
    return katex.renderToString(latex, { displayMode: display, trust: false, strict: 'error', maxExpand: 300, maxSize: 20 });
  } catch {
    return undefined;
  }
}
