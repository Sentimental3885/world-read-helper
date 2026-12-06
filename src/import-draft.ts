import { formulaPlaceholder, type ArticleFigure, type PageRect, type Paragraph, type ParagraphFormula } from '../shared/contracts.ts';
import type { FigureSuggestion } from './pdf-figure-layout.ts';
import { draftFormulaPattern, type FormulaSuggestion } from './pdf-formulas.ts';
import type { LayoutChoice } from './pdf-layout.ts';
import type { ExtractedPage, OcrResult } from './pdf';

export type DraftParagraph = { id: string; text: string };
export type FigureAnchor = 'page-start' | 'page-end' | { paragraphId: string; side: 'before' | 'after' };
export type DraftFigure = {
  id: string; rect: PageRect; included: boolean; anchor: FigureAnchor; caption: string;
  sourceCaption?: DraftParagraph; sourceMarker?: DraftParagraph; moveCaption: boolean; note?: string;
};
export type DraftFormula = FormulaSuggestion & { latex?: string };
export type DraftPage = Omit<ExtractedPage, 'blocks' | 'figures' | 'formulas'> & {
  id: string; paragraphs: DraftParagraph[]; figures: DraftFigure[]; figuresEdited?: boolean;
  formulas: DraftFormula[]; formulasEdited?: boolean; layoutChoice?: LayoutChoice;
  checked: boolean; joinPrevious?: boolean; edited?: boolean; ocrCandidate?: OcrResult; ocrFailed?: boolean;
};

const splitParagraphs = (text: string) => text.trim().split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
const paragraph = (text: string, page: number | null): Paragraph =>
  ({ text, firstPage: page, lastPage: page, pageStarts: [] });
export const pastedParagraphs = (text: string) => splitParagraphs(text).map((part) => paragraph(part, null));

function newParagraph(text: string): DraftParagraph {
  return { id: crypto.randomUUID(), text };
}

function figureFrom({ rect, anchor, caption, captionMarker, note }: FigureSuggestion, paragraphs: DraftParagraph[]): DraftFigure {
  const candidate = caption === undefined ? undefined : paragraphs[caption];
  const sourceCaption = candidate && !/⟦公式\d+⟧/.test(candidate.text) ? candidate : undefined;
  return {
    id: crypto.randomUUID(), rect, included: !note,
    anchor: anchor ? { paragraphId: paragraphs[anchor.index].id, side: anchor.side } : 'page-start',
    caption: sourceCaption?.text ?? '', sourceCaption, moveCaption: Boolean(sourceCaption), note,
    sourceMarker: captionMarker === undefined ? undefined : paragraphs[captionMarker],
  };
}

export function makeDraft(extracted: ExtractedPage, previous?: DraftPage): DraftPage {
  const { blocks, figures, formulas = [], ...metadata } = extracted;
  if (previous) {
    if (previous.figuresEdited || previous.text !== extracted.text) return previous;
    return { ...previous, figures: figures.map((figure) => figureFrom(figure, previous.paragraphs)),
      photoNote: metadata.photoNote };
  }
  const paragraphs = blocks.map(({ text }) => newParagraph(text));
  return { ...metadata, id: crypto.randomUUID(), paragraphs, formulas,
    figures: figures.map((figure) => figureFrom(figure, paragraphs)), checked: metadata.flag === 'scan' };
}

export function manualFigure(rect: PageRect, paragraphs: DraftParagraph[]): DraftFigure {
  const last = paragraphs.at(-1);
  return { id: crypto.randomUUID(), rect, included: true, caption: '', moveCaption: false,
    anchor: last ? { paragraphId: last.id, side: 'after' } : 'page-start' };
}

function retainsText(old: string, next: string) {
  let start = 0;
  while (start < Math.min(old.length, next.length) && old[start] === next[start]) start++;
  let end = 0;
  while (end < Math.min(old.length, next.length) - start && old.at(-1 - end) === next.at(-1 - end)) end++;
  return start + end >= Math.min(8, Math.max(2, Math.floor(old.length / 2)));
}

// Keep anchors on unchanged paragraphs and unambiguous in-place edits. Never
// transfer an anchor by index alone when its paragraph disappeared.
export function editDraftText(previous: DraftPage, text: string): Pick<DraftPage, 'text' | 'paragraphs'> {
  const next = splitParagraphs(text);
  const old = previous.paragraphs;
  const matches = new Map<number, DraftParagraph>();
  let start = 0;
  while (start < Math.min(old.length, next.length) && old[start].text === next[start]) {
    matches.set(start, old[start]);
    start++;
  }
  let end = 0;
  while (end < Math.min(old.length, next.length) - start && old.at(-1 - end)?.text === next.at(-1 - end)) {
    matches.set(next.length - 1 - end, old[old.length - 1 - end]);
    end++;
  }
  const middle = old.slice(start, old.length - end);
  const changed = next.slice(start, next.length - end);
  const originals = new Map<string, DraftParagraph | null>();
  for (const item of middle) originals.set(item.text, originals.has(item.text) ? null : item);
  const counts = new Map<string, number>();
  for (const value of changed) counts.set(value, (counts.get(value) ?? 0) + 1);
  for (const [index, value] of changed.entries()) {
    const match = originals.get(value);
    if (match && counts.get(value) === 1) matches.set(start + index, match);
  }
  if (middle.length === 1 && changed.length === 1 && retainsText(middle[0].text, changed[0])) {
    matches.set(start, { ...middle[0], text: changed[0] });
  }
  return { text, paragraphs: next.map((value, index) => matches.get(index) ?? newParagraph(value)) };
}

export function findSourceCaption(figure: DraftFigure, paragraphs: DraftParagraph[]) {
  return unchangedParagraph(figure.sourceCaption, paragraphs);
}

function unchangedParagraph(source: DraftParagraph | undefined, paragraphs: DraftParagraph[]) {
  return source && paragraphs.find(({ id, text }) => id === source.id && text === source.text);
}

export function captionsToMove(draft: DraftPage) {
  const ids = new Set<string>();
  for (const figure of draft.figures) {
    if (!figure.included || !figure.moveCaption || !figure.caption.trim()) continue;
    const source = findSourceCaption(figure, draft.paragraphs);
    if (source) {
      ids.add(source.id);
      const marker = unchangedParagraph(figure.sourceMarker, draft.paragraphs);
      if (marker) ids.add(marker.id);
    }
  }
  return ids;
}

export function cropRatio(rect: PageRect, pageRatio: number) {
  return pageRatio * (rect.right - rect.left) / (rect.bottom - rect.top);
}

function bodyParts(draft: DraftPage, moved: Set<string>) {
  return draft.paragraphs.filter(({ id }) => !moved.has(id));
}

export function joinsPrevious(draft: DraftPage, previous?: DraftPage) {
  if (!previous) return false;
  const tail = bodyParts(previous, captionsToMove(previous)).at(-1)?.text;
  const head = bodyParts(draft, captionsToMove(draft))[0]?.text;
  if (!tail || !head) return false;
  if ([tail, head].some((text) => /^⟦公式\d+⟧$/.test(text))) return false;
  if (draft.joinPrevious !== undefined) return draft.joinPrevious;
  return previous.flag === 'ok' && draft.flag === 'ok' && /[a-zA-Z,)—]$/.test(tail) && /^[a-z]/.test(head);
}

export function assemblePdf(drafts: Record<number, DraftPage>, first: number, last: number) {
  const paragraphs: Paragraph[] = [];
  const figures: ArticleFigure[] = [];
  let movedCaptions = 0;
  let missingAnchorPage: number | undefined;
  let invalidFormulaPage: number | undefined;
  let emptyPages = 0;
  for (let page = first; page <= last; page++) {
    const draft = drafts[page];
    if (!draft) continue;
    const moved = captionsToMove(draft);
    movedCaptions += moved.size;
    const parts = bodyParts(draft, moved);
    const formulas = new Map(draft.formulas.map((formula) => [formula.token, formula]));
    const used = new Set<string>();
    if (!parts.length) emptyPages++;
    const slots = new Map<string, { before: number; after: number }>();
    const pageStart = paragraphs.length;
    for (const [index, part] of parts.entries()) {
      const crops: ParagraphFormula[] = [];
      let shift = 0;
      const text = part.text.replace(draftFormulaPattern, (token: string, offset: number) => {
        const formula = formulas.get(token);
        if (!formula || used.has(token)) {
          invalidFormulaPage ??= page;
          return token;
        }
        used.add(token);
        const { rect, display, heightInEm, latex } = formula;
        crops.push({ page, rect, display, offset: offset - shift, aspectRatio: cropRatio(rect, draft.pageRatio ?? 0.75),
          ...(heightInEm ? { heightInEm } : {}),
          ...(latex?.trim() ? { latex: latex.trim() } : {}) });
        shift += token.length - formulaPlaceholder.length;
        return formulaPlaceholder;
      });
      const previous = paragraphs.at(-1);
      if (index === 0 && previous?.lastPage === page - 1 && joinsPrevious(draft, drafts[page - 1])) {
        const start = previous.text.length + 1;
        previous.pageStarts.push(start);
        previous.text += ' ' + text;
        if (crops.length) (previous.formulas ??= []).push(...crops.map((crop) => ({ ...crop, offset: crop.offset + start })));
        previous.lastPage = page;
        slots.set(part.id, { before: paragraphs.length, after: paragraphs.length });
      } else {
        paragraphs.push({ ...paragraph(text, page), ...(crops.length ? { formulas: crops } : {}) });
        slots.set(part.id, { before: paragraphs.length - 1, after: paragraphs.length });
      }
    }
    for (const figure of draft.figures) {
      if (!figure.included) continue;
      const { anchor } = figure;
      const slot = anchor === 'page-start' ? pageStart : anchor === 'page-end' ? paragraphs.length : slots.get(anchor.paragraphId)?.[anchor.side];
      if (slot === undefined) {
        missingAnchorPage ??= page;
        continue;
      }
      const caption = figure.caption.trim();
      const inBody = parts.some(({ text }) => text === caption);
      figures.push({ page, rect: figure.rect, slot, caption: inBody ? '' : caption,
        ...(draft.pageRatio ? { aspectRatio: cropRatio(figure.rect, draft.pageRatio) } : {}) });
    }
  }
  return { paragraphs, figures, movedCaptions, missingAnchorPage, invalidFormulaPage, emptyPages };
}
