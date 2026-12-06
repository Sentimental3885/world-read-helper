import { captionLimit, type PageRect } from '../shared/contracts.ts';
import { captionLead, type PageDraft, type PageLayout, type TextBlock } from './pdf-layout.ts';
import type { PhotoBox } from './pdf-photos.ts';

export type FigureSuggestion = {
  rect: PageRect;
  caption?: number;
  captionMarker?: number;
  anchor?: { index: number; side: 'before' | 'after' };
  note?: string;
};

const width = (rect: PageRect) => rect.right - rect.left;
const height = (rect: PageRect) => rect.bottom - rect.top;
const overlap = (a: PageRect, b: PageRect) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
const creditOnly = /^(?:photo(?:graph)?(?:\s+credit)?\s+(?:by|courtesy of)|(?:image\s+)?credit[:\s]|©)/i;
const figureNumber = /^(?:fig(?:ure)?\.?)\s+(\d+[a-z]?|[ivx]+)\b/i;

export function groupLeadingDiagram(layout: PageLayout, photos: PhotoBox[]) {
  if (!photos.length) return photos;
  const caption = layout.pieces.filter(({ str, x, y, width }) => figureNumber.test(str.trim()) &&
    x < layout.width * 0.24 && width > layout.width * 0.52 && y < layout.height * 0.42)
    .sort((a, b) => a.y - b.y)[0];
  if (!caption) return photos;
  const labels = layout.pieces.filter(({ y }) => y < caption.y - caption.height * 1.3);
  if (labels.length < 8 || labels.some(({ str }) => str.trim().split(/\s+/).length > 9)) return photos;
  const parts = photos.filter(({ rect }) => rect.bottom < (caption.y - caption.height * 1.5) / layout.height &&
    rect.left >= caption.x / layout.width - 0.02 &&
    rect.right <= (caption.x + caption.width) / layout.width + 0.02);
  if (parts.length < 2) return photos;
  const top = Math.min(...labels.map(({ y, height }) => (y - height * 1.7) / layout.height),
    ...parts.map(({ rect }) => rect.top));
  const bottom = Math.max(...labels.map(({ y }) => (y + caption.height * 0.65) / layout.height),
    ...parts.map(({ rect }) => rect.bottom));
  const rect = { left: Math.max(0, caption.x / layout.width - 0.006),
    right: Math.min(1, (caption.x + caption.width) / layout.width + 0.006), top: Math.max(0, top), bottom };
  // Diagram labels belong to the image crop, together with the partial bitmaps.
  const diagramLabels = new Set(labels.filter(({ x, width }) => x / layout.width >= rect.left &&
    (x + width) / layout.width <= rect.right));
  layout.pieces = layout.pieces.filter((piece) => !diagramLabels.has(piece));
  return [{ rect }, ...photos.filter((photo) => !parts.includes(photo))];
}

function captionInSidebar(rect: PageRect, marker: TextBlock, indexed: { block: TextBlock; index: number }[]) {
  const lead = figureNumber.exec(marker.text);
  if (!lead || marker.text.slice(lead[0].length).replace(/[\s.():–-]/g, '')) return undefined;
  const matches = indexed.filter(({ block }) => {
    const label = figureNumber.exec(block.text);
    const gap = Math.max(rect.left - block.rect.right, block.rect.left - rect.right);
    return block.column === 'side' && label?.[1].toLowerCase() === lead[1].toLowerCase() &&
      block.text.length > lead[0].length + 8 && block.text.length <= captionLimit && gap >= 0 && gap <= 0.12 &&
      block.rect.bottom >= rect.top && block.rect.top <= rect.bottom;
  });
  return matches.length === 1 ? matches[0].index : undefined;
}

function columnOf(rect: PageRect, gutter?: number) {
  if (gutter === undefined) return undefined;
  if (rect.right <= gutter + 0.015) return 'left';
  if (rect.left >= gutter - 0.015) return 'right';
  return 'wide';
}

function captionChoices(rect: PageRect, indexed: { block: TextBlock; index: number }[], gutter?: number) {
  const column = columnOf(rect, gutter);
  return indexed.flatMap(({ block, index }) => {
    const text = block.text;
    if (text.length < 6 || text.length > 500 || creditOnly.test(text) ||
      (column && column !== 'wide' && block.column !== column)) return [];
    const common = overlap(rect, block.rect);
    if (common < 0.58 * Math.min(width(rect), width(block.rect)) || common < 0.035) return [];
    const gap = Math.max(block.rect.top - rect.bottom, rect.top - block.rect.bottom);
    const labelled = captionLead.test(text);
    if (gap < -0.006 || gap > (labelled ? 0.075 : 0.035)) return [];
    // Unlabelled nearby prose must also look like a separate small-print caption.
    const nearbyBody = indexed.filter(({ block: other }) => other !== block &&
      !captionLead.test(other.text) && other.text.length >= 65 &&
      (other.column === block.column || column === 'wide') && Math.abs(other.rect.top - block.rect.top) < 0.24);
    const smallPrint = nearbyBody.some(({ block: other }) => block.height < other.height * 0.86);
    if (!labelled && (!smallPrint || text.split(' ').length > 38 || height(block.rect) > 0.060)) return [];
    const score = (labelled ? 3 : 1) + common / Math.max(width(block.rect), 0.001) - gap * 14 +
      (block.rect.top >= rect.bottom - 0.006 ? 0.12 : 0);
    return [{ index, score }];
  }).sort((a, b) => b.score - a.score);
}

function anchorFor(rect: PageRect, page: PageDraft, caption?: number) {
  const column = columnOf(rect, page.gutter);
  const captionBlock = caption === undefined ? undefined : page.blocks[caption];
  const top = Math.min(rect.top, captionBlock?.rect.top ?? 1);
  const bottom = Math.max(rect.bottom, captionBlock?.rect.bottom ?? 0);
  const body = page.blocks.flatMap((block, index) =>
    index === caption || captionLead.test(block.text) || creditOnly.test(block.text) ? [] : [{ block, index }]);
  const aligned = body.filter(({ block }) => {
    if (column === 'left' || column === 'right') return block.column === column;
    if (captionBlock?.column === 'main' || captionBlock?.column === 'side') return block.column === captionBlock.column;
    return overlap(rect, block.rect) >= Math.min(width(rect), width(block.rect)) * 0.24;
  });
  const before = aligned.filter(({ block }) => block.rect.bottom <= top + 0.012).at(-1);
  const after = aligned.find(({ block }) => block.rect.top >= bottom - 0.012);
  // When the same column crosses the figure or opposing columns run through
  // a wide image, the reflow has no reliable gap for an automatic insertion.
  const crossesText = aligned.some(({ block }) =>
    block.rect.bottom > top + 0.025 && block.rect.top < bottom - 0.025);
  if (after && (!before || after.index < before.index)) return { anchor: { index: after.index, side: 'before' as const }, uncertain: crossesText || Boolean(before) };
  if (before) return { anchor: { index: before.index, side: 'after' as const }, uncertain: crossesText };
  const fallback = body.find(({ block }) => block.rect.top >= bottom) ?? body.at(-1);
  return {
    anchor: fallback ? { index: fallback.index, side: fallback.block.rect.top >= bottom ? 'before' as const : 'after' as const } : undefined,
    uncertain: true,
  };
}

function edgeKey({ rect, pixels }: PhotoBox) {
  if (!pixels || (rect.top > 0.085 && rect.bottom < 0.915) || width(rect) * height(rect) > 0.055) return '';
  return `${pixels}:${Object.values(rect).map((edge) => Math.round(edge * 40)).join(':')}`;
}

export function suggestFigures(drafts: PageDraft[], pages: PhotoBox[][]): FigureSuggestion[][] {
  const repeated = new Map<string, number>();
  for (const photos of pages) {
    for (const key of new Set(photos.map(edgeKey).filter(Boolean))) repeated.set(key, (repeated.get(key) ?? 0) + 1);
  }
  return drafts.map((page, pageIndex) => {
    const indexed = page.blocks.map((block, index) => ({ block, index }));
    const photos = pages[pageIndex] ?? [];
    const options = photos.map(({ rect }) => captionChoices(rect, indexed, page.gutter));
    return photos.map((photo, index) => {
      const rect = photo.rect;
      const [best, second] = options[index];
      const collision = best && options.some((choices, other) =>
        other !== index && choices[0]?.index === best.index && choices[0].score >= best.score - 0.45);
      const ambiguous = collision || (best && second && best.score - second.score < 0.45);
      const nearby = ambiguous ? undefined : best?.index;
      const sidebar = nearby === undefined ? undefined : captionInSidebar(rect, page.blocks[nearby], indexed);
      const caption = sidebar ?? nearby;
      const { anchor, uncertain } = anchorFor(rect, page, nearby);
      const background = width(rect) > 0.80 && height(rect) > 0.60 &&
        (page.flag === 'scan' || (width(rect) * height(rect) > 0.80 && caption === undefined));
      const decoration = (repeated.get(edgeKey(photo)) ?? 0) >= 2;
      let note: string | undefined;
      if (decoration) note = '可能是重复的页眉或页脚装饰';
      else if (background) note = '可能是整页扫描底图';
      else if (ambiguous) note = '有多个可能的图注，或附近照片共用图注';
      else if (uncertain || (page.uncertain && caption === undefined && width(rect) < 0.55)) note = '正文位置不够明确';
      return { rect, caption, captionMarker: sidebar === undefined ? undefined : nearby, anchor, note };
    }).sort((a, b) => {
      const position = (item: FigureSuggestion) => item.anchor ? item.anchor.index + (item.anchor.side === 'after' ? 1 : 0) : 0;
      return position(a) - position(b) || a.rect.top - b.rect.top || a.rect.left - b.rect.left;
    });
  });
}
