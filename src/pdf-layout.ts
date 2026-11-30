export type PdfPiece = { str: string; x: number; y: number; width: number; height: number };
type Line = { text: string; x: number; right: number; y: number; height: number };
type Band = Line[];
export type PageLayout = { bands: Band[]; width: number; height: number; placementUncertain: boolean };
export type PageDraft = { text: string; note: string; flag: 'review' | 'scan' | 'ok' };

const normalize = (text: string) => text.replace(/[\uFB00-\uFB06]/g, (char) => char.normalize('NFKC'))
  .replace(/\u00ad/g, '').replace(/\s+/g, ' ').trim();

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

export function groupLines(pieces: PdfPiece[], width: number, height: number, placementUncertain = false): PageLayout {
  const rows: PdfPiece[][] = [];
  const sorted = pieces.filter((piece) => piece.str.trim()).sort((a, b) => a.y - b.y || a.x - b.x);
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
    const aligned = rows.find((row) => row.some((item) => item.height >= mark.height &&
      Math.abs(mark.y - item.y) <= item.height * 0.6 &&
      mark.x + mark.width >= item.x - 2 && mark.x <= item.x + item.width + 2));
    if (aligned) aligned.push(mark);
    else rows.push([mark]);
  }
  rows.sort((a, b) => a[0].y - b[0].y);

  const bands = rows.map((row) => {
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
    }));
  });
  return { bands, width, height, placementUncertain };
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
    const text = [paragraphsFrom(sidebar.main), paragraphsFrom(sidebar.notes)].filter(Boolean).join('\n\n');
    return { lines: [], uncertain: true, text };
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
    for (const column of [left, right]) {
      if (column.length) ordered.push(...column.map((line, i) => i === 0 ? { ...line, y: -line.y - 1 } : line));
    }
    left = [];
    right = [];
  }
  for (const band of bands) {
    if (band.some((line) => line.x < best.center - 4 && line.right > best.center + 4)) {
      flush();
      ordered.push({ ...mergeBand(band), y: -band[0].y - 1 });
    } else {
      const columns = [band.filter((line) => line.x < best.center - 2), band.filter((line) => line.x >= best.center - 2)];
      if (columns[0].length) left.push(mergeBand(columns[0]));
      if (columns[1].length) right.push(mergeBand(columns[1]));
    }
  }
  flush();
  return { lines: ordered, uncertain: best.crossing > 3 || bands.some((band) => band.length > 2) };
}

function appendLine(previous: string, text: string) {
  if (/[A-Za-z]-$/.test(previous) && /^[a-z]/.test(text)) return previous.slice(0, -1) + text;
  return previous ? previous + ' ' + text : text;
}

function paragraphsFrom(lines: Line[]) {
  const gaps = lines.slice(1).flatMap((line, i) => {
    const gap = Math.abs(line.y) - Math.abs(lines[i].y);
    return line.y >= 0 && gap > 2 && gap < 50 ? [gap] : [];
  }).sort((a, b) => a - b);
  const spacing = gaps[Math.floor(gaps.length / 2)] ?? 13;
  const paragraphs: string[] = [];
  let current = '';
  let previous: Line | undefined;
  for (const line of lines) {
    const newParagraph = previous && (line.y < 0 ||
      Math.abs(line.y) - Math.abs(previous.y) > spacing * 1.55 ||
      (/[.!?]["”’)]?$/.test(previous.text) && line.x - previous.x >= line.height * 0.9) ||
      (previous.text.length < 100 && previous.height > line.height * 1.25));
    if (newParagraph && current) {
      paragraphs.push(current);
      current = '';
    }
    current = appendLine(current, line.text);
    previous = line;
  }
  if (current) paragraphs.push(current);
  return paragraphs.join('\n\n');
}

export function reflowPages(layouts: (PageLayout | null)[]): PageDraft[] {
  const counts = new Map<string, number>();
  for (const layout of layouts) {
    if (!layout) continue;
    const keys = new Set(layout.bands.flat().map((line) => edgeKey(line, layout)).filter(Boolean));
    for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return layouts.map((layout) => {
    if (!layout) return { text: '', flag: 'review', note: '文本提取失败，可手动校对或运行 OCR。' };
    const bands = layout.bands.map((band) => band.filter((line) => {
      const key = edgeKey(line, layout);
      const pageNumber = /^\d{1,3}$/.test(line.text) && line.y > layout.height * 0.95;
      return !pageNumber && (!key || (counts.get(key) ?? 0) < 2);
    })).filter((band) => band.length);
    const ordered = orderLines(bands, layout.width);
    const text = ordered.text ?? paragraphsFrom(ordered.lines);
    const words = text.match(/[a-z]{2,}/gi)?.length ?? 0;
    if (words < 12) return { text, flag: 'scan', note: '文字层缺失或很少，可运行英文 OCR。' };
    const garbled = (text.match(/[\uFFFD\u0000-\u0008\uE000-\uF8FF]/g)?.length ?? 0) / text.length > 0.008;
    if (garbled || ordered.uncertain || layout.placementUncertain) {
      return { text, flag: 'review', note: '有异常字形、混排或栏序不明确，请对照原页校对。' };
    }
    return { text, flag: 'ok', note: '已提取，请对照原页校对。' };
  });
}

export function reflowOcr(text: string) {
  return text.trim().split(/\n\s*\n/).map((paragraph) =>
    paragraph.split('\n').map(normalize).filter(Boolean).reduce(appendLine, ''),
  ).filter(Boolean).join('\n\n');
}
