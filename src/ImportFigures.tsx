import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { captionLimit, isPageRect, type PageRect } from '../shared/contracts';
import { captionsToMove, cropRatio, findSourceCaption, type DraftFigure, type DraftPage, type FigureAnchor } from './import-draft';
import { PdfCrop } from './PdfCrop';

const anchorValue = (anchor: FigureAnchor) =>
  typeof anchor === 'string' ? anchor : `${anchor.side}:${anchor.paragraphId}`;

export function ImportFigures({ draft, document, page, busy, onChange, onCrop }: {
  draft: DraftPage; document: PDFDocumentProxy; page: number; busy: boolean;
  onChange: (figures: DraftFigure[]) => void; onCrop: (id: string) => void;
}) {
  const moved = captionsToMove(draft);
  function update(id: string, changes: Partial<DraftFigure>) {
    onChange(draft.figures.map((figure) => figure.id === id ? { ...figure, ...changes } : figure));
  }

  function reorder(index: number, step: number) {
    const figures = [...draft.figures];
    [figures[index], figures[index + step]] = [figures[index + step], figures[index]];
    onChange(figures);
  }

  return <section className="import-figures" aria-label={'第 ' + page + ' 页插图'}>
    <h2>本页插图 <span className="muted">({draft.figures.filter(({ included }) => included).length} 张将保留)</span></h2>
    {draft.photoNote && <p className="muted page-note review">{draft.photoNote}</p>}
    {!draft.figures.length && <p className="muted">没有检测到照片。可在原页框选图片或矢量图表。</p>}
    {draft.figures.map((figure, index) => {
      const number = index + 1;
      const source = findSourceCaption(figure, draft.paragraphs);
      const anchor = figure.anchor;
      const missing = typeof anchor !== 'string' &&
        !draft.paragraphs.some(({ id }) => id === anchor.paragraphId && !moved.has(id));
      const captionInBody = draft.paragraphs.some(({ text, id }) => text === figure.caption.trim() && !moved.has(id));
      return <fieldset key={figure.id} disabled={busy} className="figure-candidate">
        <legend>插图 {number}</legend>
        <div className="figure-candidate-header">
          <PdfCrop document={document} page={page} rect={figure.rect} label={'插图 ' + number + ' 预览'}
            aspectRatio={draft.pageRatio ? cropRatio(figure.rect, draft.pageRatio) : undefined} />
          <div>
            <label className="inline-label"><input type="checkbox" checked={figure.included}
              onChange={(event) => update(figure.id, { included: event.target.checked })} /> 保留插图 {number}</label>
            {figure.note && <p className="page-note review">待校对：{figure.note}。</p>}
            <div className="figure-actions row">
              <button type="button" onClick={() => onCrop(figure.id)}>重画裁剪框</button>
              <button type="button" disabled={index === 0} onClick={() => reorder(index, -1)}>上移</button>
              <button type="button" disabled={index === draft.figures.length - 1} onClick={() => reorder(index, 1)}>下移</button>
              <button type="button" onClick={() => onChange(draft.figures.filter(({ id }) => id !== figure.id))}>移除候选</button>
            </div>
          </div>
        </div>
        <label>插入位置 <select value={missing ? '' : anchorValue(anchor)} onChange={(event) => {
          const value = event.target.value;
          if (value === 'page-start' || value === 'page-end') update(figure.id, { anchor: value });
          else {
            const [side, paragraphId] = value.split(':');
            if (side === 'before' || side === 'after') update(figure.id, { anchor: { side, paragraphId } });
          }
        }}>
          {missing && <option value="" disabled>原锚点已改变，请重新选择</option>}
          <option value="page-start">本页正文前</option>
          {draft.paragraphs.map(({ id, text }, i) => !moved.has(id) &&
            <optgroup key={id} label={'第 ' + (i + 1) + ' 段 · ' + text.slice(0, 64)}>
              <option value={'before:' + id}>{'第 ' + (i + 1) + ' 段前：' + text.slice(0, 64)}</option>
              <option value={'after:' + id}>{'第 ' + (i + 1) + ' 段后：' + text.slice(0, 64)}</option>
            </optgroup>)}
          <option value="page-end">本页正文后</option>
        </select></label>
        <label>图注 <textarea lang="en" rows={2} maxLength={captionLimit} value={figure.caption}
          onChange={(event) => update(figure.id, { caption: event.target.value })} /></label>
        {source && <label className="inline-label"><input type="checkbox" checked={figure.moveCaption}
          onChange={(event) => update(figure.id, { moveCaption: event.target.checked })} /> 保存时把原图注从正文移到图下</label>}
        {captionInBody && figure.caption.trim() && <p className="muted">相同图注留在正文，不会重复显示。</p>}
        {figure.sourceCaption && !source && <p className="muted">原图注已改动，不会从正文自动移除。</p>}
      </fieldset>;
    })}
  </section>;
}

type Point = { x: number; y: number };
const styleFor = (rect: PageRect): CSSProperties => ({
  left: rect.left * 100 + '%', top: rect.top * 100 + '%',
  width: (rect.right - rect.left) * 100 + '%', height: (rect.bottom - rect.top) * 100 + '%',
});

export function FigureOverlay({ figures, drawing, onDraw }: {
  figures: DraftFigure[]; drawing?: string; onDraw: (rect: PageRect) => void;
}) {
  const start = useRef<Point | undefined>(undefined);
  const [preview, setPreview] = useState<PageRect>();
  function point(event: PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const clamp = (value: number) => Math.max(0, Math.min(1, value));
    return { x: clamp((event.clientX - bounds.left) / bounds.width), y: clamp((event.clientY - bounds.top) / bounds.height) };
  }
  function rectAt(event: PointerEvent<HTMLDivElement>): PageRect {
    const end = point(event);
    const { x, y } = start.current!;
    return { left: Math.min(x, end.x), top: Math.min(y, end.y), right: Math.max(x, end.x), bottom: Math.max(y, end.y) };
  }
  return <div className={'figure-overlay' + (drawing ? ' drawing' : '')}
    onPointerDown={(event) => {
      if (!drawing || !event.isPrimary || event.button !== 0) return;
      start.current = point(event);
      event.currentTarget.setPointerCapture(event.pointerId);
    }} onPointerMove={(event) => { if (start.current && event.isPrimary) setPreview(rectAt(event)); }}
    onPointerUp={(event) => {
      if (!start.current || !event.isPrimary) return;
      const rect = rectAt(event);
      start.current = undefined;
      setPreview(undefined);
      if (isPageRect(rect)) onDraw(rect);
    }} onLostPointerCapture={() => { start.current = undefined; setPreview(undefined); }} aria-hidden="true">
    {figures.map((figure, index) => <div key={figure.id} style={styleFor(figure.rect)}
      className={'figure-box' + (figure.included ? '' : ' ignored') + (drawing === figure.id ? ' active' : '')}>{index + 1}</div>)}
    {preview && <div className="figure-box drawn" style={styleFor(preview)} />}
  </div>;
}
