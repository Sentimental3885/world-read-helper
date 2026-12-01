import { OPS, Util, type PDFPageProxy } from 'pdfjs-dist';
import type { PageRect } from '../shared/contracts.ts';

type Matrix = ArrayLike<number>;
type Bounds = [number, number, number, number];
type OperatorList = Awaited<ReturnType<PDFPageProxy['getOperatorList']>>;
export type PhotoBox = { rect: PageRect; pixels?: string };

function bounds(matrix: Matrix, [left, top, right, bottom]: Bounds): Bounds {
  const xs = [left, right].flatMap((x) => [top, bottom].map((y) => matrix[0] * x + matrix[2] * y + matrix[4]));
  const ys = [left, right].flatMap((x) => [top, bottom].map((y) => matrix[1] * x + matrix[3] * y + matrix[5]));
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function intersection(a: Bounds, b: Bounds): Bounds {
  return [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
}

export function photosFromOperators({ fnArray, argsArray }: Pick<OperatorList, 'fnArray' | 'argsArray'>,
  viewport: { transform: Matrix; width: number; height: number }, isVisible: (group: unknown) => boolean = () => true) {
  const { width, height } = viewport;
  let state = { matrix: viewport.transform, clip: [0, 0, width, height] as Bounds, alpha: 1, mask: false };
  const saved: typeof state[] = [];
  const visibility: boolean[] = [];
  const photos = new Map<string, PhotoBox>();
  let truncated = false;

  function add(matrix: Matrix, pixelWidth?: number, pixelHeight?: number) {
    const [left, top, right, bottom] = intersection(bounds(matrix, [0, 0, 1, 1]), state.clip);
    const rect = { left: left / width, top: top / height, right: right / width, bottom: bottom / height };
    const w = rect.right - rect.left;
    const h = rect.bottom - rect.top;
    if (!Number.isFinite(w * h) || w < 0.075 || h < 0.045 || w * h < 0.0075) return;
    const key = Object.values(rect).map((edge) => Math.round(edge * 1000)).join(':');
    if (photos.has(key)) return;
    if (photos.size >= 40) { truncated = true; return; }
    photos.set(key, { rect, pixels: pixelWidth && pixelHeight ? `${pixelWidth}x${pixelHeight}` : undefined });
  }

  for (const [index, op] of fnArray.entries()) {
    const args = argsArray[index] ?? [];
    switch (op) {
      case OPS.save:
        saved.push(state);
        break;
      case OPS.beginGroup: {
        saved.push(state);
        const group = args[0];
        // PDF.js emits the form transform separately after beginGroup.
        const matrix = group?.matrix ? Util.transform(state.matrix, group.matrix) : state.matrix;
        const clip = group?.bbox ? intersection(state.clip, bounds(matrix, group.bbox)) : state.clip;
        state = { ...state, clip, mask: state.mask || Boolean(group?.smask) };
        break;
      }
      case OPS.paintFormXObjectBegin: {
        saved.push(state);
        const matrix = args[0] ? Util.transform(state.matrix, args[0]) : state.matrix;
        const clip = args[1] ? intersection(state.clip, bounds(matrix, args[1])) : state.clip;
        state = { ...state, matrix, clip };
        break;
      }
      case OPS.restore:
      case OPS.endGroup:
      case OPS.paintFormXObjectEnd:
        state = saved.pop() ?? state;
        break;
      case OPS.transform:
        state = { ...state, matrix: Util.transform(state.matrix, args) };
        break;
      case OPS.setGState: {
        const alpha = args[0]?.find(([key]: [string, unknown]) => key === 'ca')?.[1];
        if (typeof alpha === 'number') state = { ...state, alpha };
        break;
      }
      case OPS.beginMarkedContent:
      case OPS.beginMarkedContentProps:
        visibility.push((visibility.at(-1) ?? true) && (args[0] !== 'OC' || !args[1] || isVisible(args[1])));
        break;
      case OPS.endMarkedContent:
        visibility.pop();
        break;
      default: {
        if (state.mask || state.alpha === 0 || visibility.at(-1) === false) break;
        if (op === OPS.paintImageXObject) add(state.matrix, args[1], args[2]);
        if (op === OPS.paintInlineImageXObject) add(state.matrix, args[0]?.width, args[0]?.height);
        if (op === OPS.paintInlineImageXObjectGroup) {
          for (const entry of args[1] ?? []) add(Util.transform(state.matrix, entry.transform), entry.w, entry.h);
        }
        if (op === OPS.paintImageXObjectRepeat) {
          const [, scaleX, scaleY, positions] = args;
          for (let offset = 0; offset + 1 < positions.length; offset += 2) {
            add(Util.transform(state.matrix, [scaleX, 0, 0, scaleY, positions[offset], positions[offset + 1]]));
          }
        }
        break;
      }
    }
  }
  return { photos: [...photos.values()], truncated };
}
