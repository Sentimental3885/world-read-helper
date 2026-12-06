import type { PageRect } from '../shared/contracts.ts';
import { draftFormulaPattern, extractFormulas, formulaToken, type FormulaSuggestion } from './pdf-formulas.ts';

export type PdfPiece = { str: string; x: number; y: number; width: number; height: number; font?: string;
  ascent?: number; descent?: number; displayFormula?: boolean };
export type LayoutChoice = { mode: 'auto' | 'single' } | { mode: 'double'; gutter?: number };
type Column = 'main' | 'side' | 'left' | 'right' | 'wide';
type Line = { text: string; x: number; right: number; y: number; height: number; column?: Column;
  breakBefore?: boolean; displayFormula?: boolean };
type Band = Line[];
export type PageLayout = { pieces: PdfPiece[]; width: number; height: number; placementUncertain: boolean; choice?: LayoutChoice };
export type TextBlock = { text: string; rect: PageRect; column: Column; height: number };
export type PageDraft = {
  text: string; note: string; flag: 'review' | 'scan' | 'ok';
  blocks: TextBlock[]; gutter?: number; uncertain?: boolean;
  formulas?: FormulaSuggestion[];
};
type Reflow = { text: string; ambiguousHyphen: boolean };

export const captionLead = /^(?:(?:fig(?:ure)?\.?|plate|table)\s+(?:\d+[a-z]?|[ivx]+)\b|(?:photo(?:graph)?|image|illustration|caption)\s*:)/i;

const normalize = (text: string) => text.replace(/[\uFB00-\uFB06]/g, (char) => char.normalize('NFKC'))
  .replace(/\s+/g, ' ').trim();
const heading = (value: string) => value.length <= 95 && /^(?:\d+(?:\.\d+)*\.?\s+[A-Z]|Abstract$)/.test(value);

function joinPieces(pieces: PdfPiece[]) {
  let value = '';
  let previous: PdfPiece | undefined;
  for (const piece of pieces) {
    const gap = previous ? piece.x - previous.x - previous.width : 0;
    if (previous && gap > Math.max(1, previous.height * 0.14) && !/\s$/.test(value) && !/^\s|^[,.;:!?)]/.test(piece.str)) {
      value += ' ';
    }
    value += piece.str;
    previous = piece;
  }
  return normalize(value);
}

export function groupLines(pieces: PdfPiece[], width: number, height: number, placementUncertain = false, choice?: LayoutChoice): PageLayout {
  return { pieces: pieces.filter((piece) => piece.str.trim()), width, height, placementUncertain, choice };
}

function groupBands(pieces: PdfPiece[]): Band[] {
  const rows: PdfPiece[][] = [];
  const sorted = [...pieces].sort((a, b) => a.y - b.y || a.x - b.x);
  const inlineMarks = sorted.filter((piece) => /^[0-9°◦]$/.test(piece.str.trim()) && piece.height < 13);
  const marks = new Set(inlineMarks);
  function add(piece: PdfPiece) {
    const current = rows.at(-1);
    if (current && piece.y - current[0].y <= Math.max(2, Math.min(current[0].height, piece.height) * 0.42)) {
      current.push(piece);
    } else rows.push([piece]);
  }
  for (const piece of sorted) if (!marks.has(piece)) add(piece);
  for (const mark of inlineMarks) {
    const aligned = rows.find((row) => row.some((item) => {
      const height = Math.max(mark.height, item.height);
      const vertical = Math.abs(mark.y - item.y);
      const gap = Math.max(item.x - mark.x - mark.width, mark.x - item.x - item.width);
      return (vertical <= height * 0.2 && gap <= height * 1.35) ||
        (item.height >= mark.height && vertical <= height * 0.6 && gap <= 2);
    }));
    if (aligned) aligned.push(mark);
    else rows.push([mark]);
  }
  rows.sort((a, b) => a[0].y - b[0].y);

  return rows.map((row) => {
    const chunks: PdfPiece[][] = [];
    let right = -Infinity;
    for (const piece of row.sort((a, b) => a.x - b.x)) {
      if (piece.x - right > Math.max(12, piece.height * 1.8)) chunks.push([]);
      chunks.at(-1)!.push(piece);
      right = Math.max(right, piece.x + piece.width);
    }
    return chunks.map((chunk) => ({
      x: chunk[0].x, right: Math.max(...chunk.map((part) => part.x + part.width)),
      y: chunk[0].y, height: Math.max(...chunk.map((part) => part.height)), text: joinPieces(chunk),
      displayFormula: chunk.length === 1 && chunk[0].displayFormula,
    }));
  });
}

function scanRows(pieces: PdfPiece[]) {
  const rows: PdfPiece[][] = [];
  for (const piece of [...pieces].sort((a, b) => a.y - b.y)) {
    const row = rows.at(-1);
    if (row && piece.y - row[0].y < Math.max(2.3, Math.min(piece.height, row[0].height) * 0.43)) row.push(piece);
    else rows.push([piece]);
  }
  return rows;
}

function lineAtGutter(row: PdfPiece[], gutter: number, width: number) {
  let left = -Infinity, right = Infinity, start = Infinity, end = -Infinity;
  let crosses = false;
  for (const { x, width: span } of row) {
    const edge = x + span;
    start = Math.min(start, x);
    end = Math.max(end, edge);
    if (edge <= gutter + 1) left = Math.max(left, edge);
    else if (x >= gutter - 1) right = Math.min(right, x);
    else if (x < gutter - 2 && edge > gutter + 2) crosses = true;
  }
  const em = Math.max(...row.map((piece) => piece.height));
  const minGap = Math.max(7, em * 0.85);
  const spansColumns = start < gutter - width * 0.09 && end > gutter + width * 0.09;
  const wide = spansColumns && (crosses || right - left < minGap);
  return { wide, paired: !crosses && Number.isFinite(left) && Number.isFinite(right) &&
    left - start >= width * 0.16 && end - right >= width * 0.16 && right - left >= minGap,
    clearance: Math.min(gutter - left, right - gutter, 15) };
}

function detectGutter(rows: PdfPiece[][], width: number) {
  const candidates = Array.from({ length: 39 }, (_, i) => width * (0.31 + i * 0.01));
  const minimum = Math.max(3, Math.ceil(rows.length * 0.13));
  const scores = candidates.flatMap((gutter) => {
    const evidence = rows.map((row) => lineAtGutter(row, gutter, width));
    const pairs = evidence.filter(({ paired }) => paired);
    const wide = evidence.filter((row) => row.wide).length;
    if (pairs.length < minimum || wide > pairs.length * 1.1) return [];
    const margin = pairs.reduce((sum, { clearance }) => sum + clearance, 0) / pairs.length;
    return [{ gutter, score: pairs.length - wide * 0.75 + margin * 0.3 }];
  });
  return scores.sort((a, b) => b.score - a.score || Math.abs(a.gutter - width / 2) - Math.abs(b.gutter - width / 2))[0]?.gutter;
}

function columnSections(rows: PdfPiece[][], gutter: number, width: number, height: number) {
  const sections: { column: Column; pieces: PdfPiece[] }[] = [];
  const types = rows.map((row) => lineAtGutter(row, gutter, width));
  // Title and byline can span both columns even when composed of discrete,
  // widely spaced names. Look for the white space below this title block.
  let headerEnd = 0;
  if (types[0]?.wide) {
    let biggestGap = 31;
    for (let index = 1; index < rows.length && rows[index][0].y < height * 0.34; index++) {
      const gap = rows[index][0].y - rows[index - 1][0].y;
      const hasColumnsBelow = types.slice(index, index + 10).filter(({ paired }) => paired).length >= 2;
      if (gap > biggestGap && hasColumnsBelow) {
        biggestGap = gap;
        headerEnd = index;
      }
    }
  }
  let left: PdfPiece[] = [], right: PdfPiece[] = [], wide: PdfPiece[] = [];
  function flushColumns() {
    if (left.length) sections.push({ column: 'left', pieces: left });
    if (right.length) sections.push({ column: 'right', pieces: right });
    left = [];
    right = [];
  }
  for (const [index, row] of rows.entries()) {
    const previous = rows[index - 1];
    const endOfWideLine = wide.length > 0 && !types[index].paired &&
      row[0].y - previous[0].y < Math.max(...previous.map(({ height }) => height)) * 1.4 &&
      (row.some(({ x, width: span }) => x < gutter && x + span > gutter) ||
        (row.every(({ x, width: span }) => x + span < gutter) &&
          wide[0].x <= gutter - width * 0.08 && Math.abs(Math.min(...row.map(({ x }) => x)) - wide[0].x) < 3));
    if (index < headerEnd || types[index].wide || endOfWideLine) {
      flushColumns();
      wide.push(...row);
      continue;
    }
    if (wide.length) sections.push({ column: 'wide', pieces: wide });
    wide = [];
    for (const piece of row) (piece.x + piece.width / 2 < gutter ? left : right).push(piece);
  }
  if (wide.length) sections.push({ column: 'wide', pieces: wide });
  flushColumns();
  return sections;
}

function edgeKey(line: Line, layout: PageLayout) {
  const atTop = line.y < layout.height * 0.075;
  const atBottom = line.y > layout.height * 0.925;
  if ((!atTop && !atBottom) || line.text.length > 125) return '';
  const xBucket = Math.round(line.x * 12 / layout.width);
  const yBucket = Math.round(line.y * 50 / layout.height);
  return [xBucket, yBucket, line.text.toLowerCase().replace(/\d+/g, '#')].join('|');
}

function mergeBand(band: Band): Line {
  return { ...band[0], right: band.at(-1)!.right, text: band.map((line) => line.text).join(' ') };
}

function separateSidebar(lines: Line[], width: number) {
  for (const side of ['left', 'right']) {
    for (const fraction of [0.27, 0.25, 0.29, 0.31, 0.33]) {
      const gutter = width * (side === 'left' ? fraction : 1 - fraction);
      const inSidebar = (line: Line) => side === 'left' ? line.right <= gutter : line.x >= gutter;
      const inMain = (line: Line) => side === 'left' ? line.x >= gutter : line.right <= gutter;
      const notes = lines.filter(inSidebar);
      const main = lines.filter(inMain);
      const long = main.filter((line) => line.right - line.x > width * 0.41);
      const crossing = lines.filter((line) => !inSidebar(line) && !inMain(line));
      if (long.length >= 6 && notes.length >= 3 && crossing.length <= 1 &&
        notes.every((line) => line.right - line.x < width * 0.22) &&
        long.some((line) => line.y < notes.at(-1)!.y) && long.some((line) => line.y > notes[0].y)) {
        return { main: [...main, ...crossing].sort((a, b) => a.y - b.y), notes };
      }
    }
  }
  return null;
}

function orderLines(bands: Band[], width: number) {
  const lines = bands.flat();
  const sidebar = separateSidebar(lines, width);
  if (sidebar) {
    return { lines: [], sections: [
      sidebar.main.map((line) => ({ ...line, column: 'main' as const })),
      sidebar.notes.map((line) => ({ ...line, column: 'side' as const })),
    ], uncertain: true };
  }
  const minimum = Math.max(3, Math.ceil(bands.length * 0.12));
  const candidates = [0.5, 0.48, 0.52, 0.46, 0.54, 0.44, 0.56, 0.42, 0.58];
  const samples = candidates.map((part) => {
    const center = width * part;
    const left = lines.filter((line) => line.x < width * 0.30 && line.right >= width * 0.28 && line.right <= center + 2);
    const right = lines.filter((line) => line.x >= center - 2 && line.x < width * 0.68 && line.right > width * 0.66);
    const paired = bands.filter((band) => band.some((line) => left.includes(line)) && band.some((line) => right.includes(line))).length;
    const crossing = lines.filter((line) => line.x < center - 4 && line.right > center + 4).length;
    return { center, score: Math.min(left.length, right.length) + paired - crossing * 1.7, left, right, crossing };
  }).sort((a, b) => b.score - a.score);
  const best = samples[0];
  if (!best || Math.min(best.left.length, best.right.length) < minimum || best.crossing > bands.length * 0.26) {
    return { lines: bands.map(mergeBand), uncertain: bands.filter((band) => band.length > 1).length >= 2 };
  }

  const ordered: Line[] = [];
  let left: Line[] = [];
  let right: Line[] = [];
  function flush() {
    for (const [column, items] of [['left', left], ['right', right]] as const) {
      ordered.push(...items.map((line, index) => ({ ...line, column, breakBefore: index === 0 })));
    }
    left = [];
    right = [];
  }
  for (const band of bands) {
    if (band.some((line) => line.x < best.center - 4 && line.right > best.center + 4)) {
      flush();
      ordered.push({ ...mergeBand(band), column: 'wide', breakBefore: true });
    } else {
      const columns = [band.filter((line) => line.x < best.center - 2), band.filter((line) => line.x >= best.center - 2)];
      if (columns[0].length) left.push(mergeBand(columns[0]));
      if (columns[1].length) right.push(mergeBand(columns[1]));
    }
  }
  flush();
  return { lines: ordered, gutter: best.center / width, uncertain: best.crossing > 3 || bands.some((band) => band.length > 2) };
}

function joinParagraph(lines: string[]): Reflow {
  let text = '';
  let ambiguousHyphen = false;
  for (const line of lines) {
    const continuesWord = /^[a-z]/.test(line);
    if (continuesWord && /[a-z]\u00ad$/i.test(text)) {
      text = text.slice(0, -1) + line;
    } else if (continuesWord && /[a-z][-‐‑]$/i.test(text)) {
      text += line;
      ambiguousHyphen = true;
    } else {
      text += text ? ' ' + line : line;
    }
  }
  return { text: text.replaceAll('\u00ad', ''), ambiguousHyphen };
}

function combineParagraphs(paragraphs: Reflow[]): Reflow {
  return {
    text: paragraphs.map(({ text }) => text).filter(Boolean).join('\n\n'),
    ambiguousHyphen: paragraphs.some(({ ambiguousHyphen }) => ambiguousHyphen),
  };
}

function paragraphsFrom(lines: Line[], layout: PageLayout, hasPhotos: boolean) {
  const gaps = lines.slice(1).flatMap((line, i) => {
    const gap = line.y - lines[i].y;
    return !line.breakBefore && gap > 2 && gap < 50 ? [gap] : [];
  }).sort((a, b) => a - b);
  const spacing = gaps[Math.floor(gaps.length / 2)] ?? 13;
  const paragraphs: Reflow[] = [];
  const blocks: TextBlock[] = [];
  let current: Line[] = [];
  let previous: Line | undefined;
  const clamp = (edge: number) => Math.max(0, Math.min(1, edge));
  function flush() {
    if (!current.length) return;
    const paragraph = joinParagraph(current.map(({ text }) => text));
    if (paragraph.text) {
      const rect = { left: 1, top: 1, right: 0, bottom: 0 };
      for (const { x, y, right, height } of current) {
        rect.left = Math.min(rect.left, clamp(x / layout.width));
        rect.top = Math.min(rect.top, clamp((y - height) / layout.height));
        rect.right = Math.max(rect.right, clamp(right / layout.width));
        rect.bottom = Math.max(rect.bottom, clamp(y / layout.height));
      }
      blocks.push({ text: paragraph.text, rect, column: current[0].column ?? 'main',
        height: current[0].height / layout.height });
      paragraphs.push(paragraph);
    }
    current = [];
  }
  for (const line of lines) {
    const newParagraph = previous && (line.displayFormula || previous.displayFormula || line.breakBefore || line.y - previous.y > spacing * 1.55 ||
      heading(line.text) || heading(previous.text) ||
      (hasPhotos && (captionLead.test(line.text) ||
        (captionLead.test(current[0]?.text ?? '') && line.height > previous.height * 1.12))) ||
      (/[.!?]["”’)]?$/.test(previous.text) && line.x - previous.x >= line.height * 0.9) ||
      (previous.text.length < 100 && previous.height > line.height * 1.25));
    if (newParagraph) flush();
    current.push(line);
    previous = line;
  }
  flush();
  return { ...combineParagraphs(paragraphs), blocks };
}

export function reflowPages(layouts: (PageLayout | null)[], withPhotos: boolean[] = []): PageDraft[] {
  const prepared = layouts.map((layout) => {
    if (!layout) return null;
    const rows = scanRows(layout.pieces);
    const gutter = layout.choice?.mode === 'single' ? undefined :
      layout.choice?.mode === 'double' && layout.choice.gutter !== undefined ? layout.choice.gutter * layout.width :
        detectGutter(rows, layout.width) ?? (layout.choice?.mode === 'double' ? layout.width / 2 : undefined);
    const parts = gutter === undefined ? [{ column: 'main' as const, pieces: layout.pieces }] :
      columnSections(rows, gutter, layout.width, layout.height);
    const formulas: FormulaSuggestion[] = [];
    const sections = parts.map(({ column, pieces }) => ({
      column, bands: groupBands(extractFormulas(pieces, layout.width, layout.height, formulas)),
    }));
    return { layout, sections, gutter: gutter === undefined ? undefined : gutter / layout.width, formulas };
  });
  const counts = new Map<string, number>();
  for (const page of prepared) {
    if (!page) continue;
    const keys = new Set(page.sections.flatMap(({ bands }) =>
      bands.flatMap((band) => band.map((line) => edgeKey(line, page.layout)))).filter(Boolean));
    for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return prepared.map((page, index) => {
    if (!page) return { text: '', blocks: [], uncertain: true, flag: 'review', note: '文本提取失败，可手动校对或运行 OCR。' };
    const { layout, gutter, formulas } = page;
    const bands = page.sections.map(({ bands, column }) => ({ column, bands: bands.map((band) => band.filter((line) => {
      const key = edgeKey(line, layout);
      const centered = Math.abs((line.x + line.right) / 2 - layout.width / 2) < layout.width * 0.09;
      const pageNumber = /^\d{1,5}$/.test(line.text) && line.y > layout.height * (centered ? 0.915 : 0.95);
      return !pageNumber && (!key || (counts.get(key) ?? 0) < 2);
    })).filter((band) => band.length) }));
    const ordered = gutter !== undefined || layout.choice?.mode === 'single'
      ? { sections: bands.map(({ column, bands }) => bands.map((band) => ({ ...mergeBand(band), column }))), uncertain: false, gutter }
      : orderLines(bands[0].bands, layout.width);
    const sections = (ordered.sections ?? [('lines' in ordered ? ordered.lines : [])])
      .map((lines) => paragraphsFrom(lines, layout, withPhotos[index]));
    const { text, ambiguousHyphen } = combineParagraphs(sections);
    const blocks = sections.flatMap((section) => section.blocks);
    const uncertain = ordered.uncertain || layout.placementUncertain;
    const available = new Map(formulas.map((formula) => [formula.token, formula]));
    const tokens = [...new Set([...text.matchAll(draftFormulaPattern)].map(([token]) => token).filter((token) => available.has(token)))];
    const locations = new Map(tokens.map((token, index) => [token, formulaToken(index + 1)]));
    const rename = (value: string) => value.replace(draftFormulaPattern, (token) => locations.get(token) ?? token);
    const orderedFormulas = Array.from(locations, ([old, token]) => ({ ...available.get(old)!, token }));
    const draft = { text: rename(text), blocks: blocks.map((block) => ({ ...block, text: rename(block.text) })),
      gutter: ordered.gutter, uncertain, formulas: orderedFormulas };
    const words = text.match(/[a-z]{2,}/gi)?.length ?? 0;
    if (words < 12) return { ...draft, flag: 'scan', note: '文字层缺失或很少，可运行英文 OCR。' };
    const garbled = (text.match(/[\uFFFD\u0000-\u0008\uE000-\uF8FF]/g)?.length ?? 0) / text.length > 0.008;
    const notes = [];
    if (garbled || uncertain) notes.push('有异常字形、混排或栏序不明确');
    if (draft.formulas.length) notes.push(`检测到 ${draft.formulas.length} 处公式，请检查裁剪范围`);
    if (ambiguousHyphen) notes.push('已保留行尾连字符');
    if (notes.length) {
      return { ...draft, flag: 'review', note: notes.join('；') + '，请对照原页校对。' };
    }
    return { ...draft, flag: 'ok', note: '已提取，请对照原页校对。' };
  });
}

export function reflowOcr(text: string) {
  return combineParagraphs(text.trim().split(/\n\s*\n/).map((paragraph) =>
    joinParagraph(paragraph.split('\n').map(normalize).filter(Boolean))));
}
