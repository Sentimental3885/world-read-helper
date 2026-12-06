import { isPageRect, type PageRect } from '../shared/contracts.ts';
import type { PdfPiece } from './pdf-layout.ts';

export type FormulaSuggestion = { token: string; rect: PageRect; display: boolean; fallback: string; heightInEm?: number };

export const draftFormulaPattern = /⟦公式\d+⟧/g;
export const formulaToken = (number: number) => `⟦公式${number}⟧`;

const right = (piece: PdfPiece) => piece.x + piece.width;
const distance = (a: PdfPiece, b: PdfPiece) => Math.max(a.x - right(b), b.x - right(a), 0);
const strongMath = /^[=√∑∏∫∮≈≤≥≠±∂∞]+$/u;
const stackedMath = /[√∑∏∫∮]/u;
const scriptText = /^[\p{L}\d]{1,7}$/u;
const baseText = /^(?:[A-Za-z\d\p{Script=Greek}]{1,2}|[A-Z]{3,8}|\])$/u;
const equationNumber = /^\(\d+[a-z]?\)$/i;
const punctuation = /^[.,;:!?]+$/;

export function extractFormulas(pieces: PdfPiece[], pageWidth: number, pageHeight: number, formulas: FormulaSuggestion[]) {
  const fonts = new Map<string, number>();
  for (const { str, font } of pieces) {
    if (!font || !/[a-z]{3,}\s+[a-z]{3,}/i.test(str)) continue;
    fonts.set(font, (fonts.get(font) ?? 0) + str.length);
  }
  const proseFont = [...fonts].sort((a, b) => b[1] - a[1])[0]?.[0];
  const prose = (piece: PdfPiece) => Boolean(proseFont && piece.font === proseFont);
  const ordinary = (piece: PdfPiece) => prose(piece) && !strongMath.test(piece.str.trim());
  const byBand = new Map<number, PdfPiece[]>();
  for (const piece of pieces) {
    const key = Math.floor(piece.y / 16);
    const band = byBand.get(key);
    if (band) band.push(piece);
    else byBand.set(key, [piece]);
  }
  const nearby = (piece: PdfPiece, range: number) => {
    const local: PdfPiece[] = [];
    for (let key = Math.floor((piece.y - range) / 16); key <= Math.floor((piece.y + range) / 16); key++) {
      for (const other of byBand.get(key) ?? []) if (Math.abs(other.y - piece.y) <= range) local.push(other);
    }
    return local;
  };
  const used = new Set<PdfPiece>();
  const replacements: PdfPiece[] = [];
  const limit = 60;

  function add(parts: PdfPiece[], baseline: number, em: number, display: boolean) {
    const left = Math.min(...parts.map((piece) => piece.x));
    const edge = Math.max(...parts.map(right));
    const top = Math.min(...parts.map(({ y, height, ascent }) => y - height * (ascent ?? 0.85)));
    const bottom = Math.max(...parts.map(({ y, height, descent }) => y + height * Math.abs(descent ?? 0.2)));
    const padding = Math.max(0.9, em * 0.12);
    const rect = { left: Math.max(0, (left - padding) / pageWidth), right: Math.min(1, (edge + padding) / pageWidth),
      top: Math.max(0, (top - padding) / pageHeight), bottom: Math.min(1, (bottom + padding) / pageHeight) };
    if (!isPageRect(rect)) return;
    const token = formulaToken(formulas.length + 1);
    const fallback = [...parts].sort((a, b) => a.x - b.x || a.y - b.y).map(({ str }) => str.trim()).join(' ');
    formulas.push({ token, rect, display, fallback, heightInEm: (rect.bottom - rect.top) * pageHeight / em });
    for (const piece of parts) used.add(piece);
    replacements.push({ str: token, x: left, y: baseline, width: edge - left, height: em, displayFormula: display });
  }

  for (const seed of pieces) {
    if (formulas.length >= limit) break;
    const symbol = seed.str.trim();
    if (used.has(seed) || !strongMath.test(symbol) || !seed.font) continue;
    const em = Math.max(8, seed.height);
    const local = nearby(seed, em * 2.1).filter((piece) => !used.has(piece));
    const proseNeighbor = local.filter((piece) => ordinary(piece) && piece.str.trim().length >= 2 &&
      Math.abs(piece.y - seed.y) <= em * 0.9 && distance(piece, seed) <= em * 1.15 &&
      (right(piece) <= seed.x + 0.5 || piece.x >= right(seed) - 0.5))
      .sort((a, b) => distance(a, seed) + Math.abs(a.y - seed.y) * 0.75 -
        distance(b, seed) - Math.abs(b.y - seed.y) * 0.75)[0];
    const baseline = proseNeighbor?.y ?? seed.y;
    // Keep the fraction, radical, and scripts together. The surrounding prose
    // bounds the horizontal expansion of inline math.
    const rowProse = local.filter((piece) => ordinary(piece) && Math.abs(piece.y - baseline) < em * 0.27 &&
      !equationNumber.test(piece.str.trim()));
    const left = Math.max(-Infinity, ...rowProse.filter((piece) => right(piece) <= seed.x + 0.5).map(right));
    const edge = Math.min(Infinity, ...rowProse.filter((piece) => piece.x >= right(seed) - 0.5).map((piece) => piece.x));
    const display = !proseNeighbor && !rowProse.length;
    const eligible = local.filter((piece) => piece === seed || (Math.abs(piece.y - baseline) <= em * 1.05 &&
      piece.x >= left - 0.5 && right(piece) <= edge + 0.5 &&
      (!ordinary(piece) || (display && equationNumber.test(piece.str.trim()))) &&
      (display || !punctuation.test(piece.str.trim()))));
    const parts = [seed];
    let start = seed.x, end = right(seed);
    for (let changed = true; changed;) {
      changed = false;
      for (const piece of eligible) {
        if (parts.includes(piece) || piece.x > end + em * 0.55 || right(piece) < start - em * 0.55) continue;
        parts.push(piece);
        start = Math.min(start, piece.x);
        end = Math.max(end, right(piece));
        changed = true;
      }
    }
    if (parts.length < 2 || (!display && !stackedMath.test(symbol) &&
      !parts.some((piece) => Math.abs(piece.y - baseline) > em * 0.13))) continue;
    if (display) {
      const number = eligible.find((piece) => piece.x > end && equationNumber.test(piece.str.trim()) &&
        Math.abs(piece.y - baseline) < em * 0.25);
      if (number) parts.push(number);
    }
    add(parts, baseline, proseNeighbor?.height ?? em, display);
  }

  for (const script of pieces) {
    if (formulas.length >= limit) break;
    const label = script.str.trim();
    if (used.has(script) || !script.font || !scriptText.test(label) || script.height > 13) continue;
    const bases = nearby(script, script.height * 0.85).filter((base) => !used.has(base) && base.font &&
      baseText.test(base.str.trim()) && script.height <= base.height * 0.84 &&
      script.x >= right(base) - base.height * 0.28 && script.x <= right(base) + base.height * 0.24 &&
      Math.abs(script.y - base.y) >= base.height * 0.095 &&
      (script.y > base.y || (base.font !== script.font && (!/^\d+$/.test(label) || !prose(base)))));
    const base = bases.sort((a, b) => Math.abs(script.x - right(a)) - Math.abs(script.x - right(b)))[0];
    if (base) add([base, script], base.y, base.height, false);
  }

  return used.size ? [...pieces.filter((piece) => !used.has(piece)), ...replacements] : pieces;
}
