import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist';
import { figureLimit, pdfLimit, pdfPageLimit, type PageRect } from '../shared/contracts';
import { articleApi, articleUrl, message } from './api';
import { FigureOverlay, ImportFigures } from './ImportFigures';
import { assemblePdf, editDraftText, joinsPrevious, makeDraft, manualFigure, pastedParagraphs, type DraftPage } from './import-draft';
import { PdfView } from './PdfView';
import type { OcrResult } from './pdf';

const maxOcrPages = 10;
type OpenPdf = { document: PDFDocumentProxy; file: File };
type LoadedPdf = { task: PDFDocumentLoadingTask; release: () => void };

function fileData(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('原 PDF 读取失败，请重新选择文件。'));
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.readAsDataURL(file);
  });
}

function ocrNote(result: OcrResult) {
  return 'OCR 识别完成，置信度 ' + Math.round(result.confidence) + '%，' +
    (result.ambiguousHyphen ? '已保留行尾连字符，请校对。' : '请校对。');
}

export function ImportPage({ notify, initialMode }: { notify: (text: string) => void; initialMode: 'pdf' | 'text' }) {
  const [mode, setMode] = useState(initialMode);
  const [pdf, setPdf] = useState<OpenPdf>();
  const [first, setFirst] = useState(1);
  const [last, setLast] = useState(1);
  const [page, setPage] = useState(1);
  const [range, setRange] = useState({ first: 0, last: 0 });
  const [drafts, setDrafts] = useState<Record<number, DraftPage>>({});
  const [title, setTitle] = useState('');
  const [source, setSource] = useState('');
  const [pastedTitle, setPastedTitle] = useState('');
  const [pastedSource, setPastedSource] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [tab, setTab] = useState<'original' | 'text'>('original');
  const [drawing, setDrawing] = useState<string>();
  const [busy, setBusy] = useState('');
  const [activity, setActivity] = useState('');
  const [feedback, setFeedback] = useState('');
  const [dragging, setDragging] = useState(false);
  const loadedPdf = useRef<LoadedPdf | undefined>(undefined);
  const operation = useRef<AbortController | undefined>(undefined);
  const fileInput = useRef<HTMLInputElement>(null);
  const requestId = useRef(crypto.randomUUID());
  const mounted = useRef(true);
  const current = drafts[page];
  const activePages = Object.keys(drafts).map(Number).filter((number) => number >= range.first && number <= range.last);
  const selectedOcrPages = activePages.filter((number) => drafts[number].checked);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      operation.current?.abort();
      loadedPdf.current?.release();
      void loadedPdf.current?.task.destroy().catch(() => {});
    };
  }, []);

  async function open(file: File) {
    if (busy) return;
    setFeedback('');
    if (file.size > pdfLimit) {
      setFeedback('文件超过 25 MiB，请压缩 PDF、分割文件或粘贴正文。');
      return;
    }
    setBusy('open');
    setActivity('正在读取 PDF 和页数…');
    let task: PDFDocumentLoadingTask | undefined;
    try {
      const library = await import('./pdf');
      if (!mounted.current) return;
      const data = new Uint8Array(await file.arrayBuffer());
      if (!mounted.current) return;
      task = library.loadPdf(data);
      const document = await task.promise;
      if (!mounted.current) { await task.destroy(); return; }
      if (document.numPages > pdfPageLimit) throw new Error('这个 PDF 超过 50 页，请先分割文件或粘贴正文。');
      const metadata = await document.getMetadata().catch(() => null);
      if (!mounted.current) { await task.destroy(); return; }
      const fileName = file.name.replace(/\.pdf$/i, '');
      const info = metadata?.info as { Title?: unknown; Author?: unknown } | undefined;
      const metadataTitle = typeof info?.Title === 'string' ? info.Title.trim() : '';
      const author = typeof info?.Author === 'string' ? info.Author.trim() : '';
      const old = loadedPdf.current;
      loadedPdf.current = { task, release: () => library.releaseCropPages(document) };
      setPdf({ document, file });
      setTitle((metadataTitle || fileName).slice(0, 120));
      setSource(author.slice(0, 120));
      setFirst(1);
      setLast(document.numPages);
      setPage(1);
      setDrafts({});
      setDrawing(undefined);
      setRange({ first: 0, last: 0 });
      setTab('original');
      old?.release();
      void old?.task.destroy().catch(() => {});
    } catch (error) {
      void task?.destroy().catch(() => {});
      if (mounted.current) {
        const library = await import('./pdf').catch(() => null);
        setFeedback(error instanceof Error && error.message.includes('50 页') ? error.message :
          library?.pdfError(error) ?? '无法加载 PDF 解析器，请尝试粘贴正文。');
      }
    } finally {
      if (mounted.current) { setBusy(''); setActivity(''); }
    }
  }

  async function extract() {
    if (!pdf || busy) return;
    if (!Number.isInteger(first) || !Number.isInteger(last) || first < 1 || first > last || last > pdf.document.numPages) {
      setFeedback('请选择有效的连续页范围。');
      return;
    }
    const controller = new AbortController();
    operation.current = controller;
    setBusy('extract');
    setDrawing(undefined);
    setFeedback('');
    try {
      const { extractPages } = await import('./pdf');
      const results = await extractPages(pdf.document, first, last, (number) =>
        setActivity('正在提取第 ' + number + ' 页，共 ' + (last - first + 1) + ' 页。'), controller.signal);
      setDrafts((previous) => ({
        ...previous,
        ...Object.fromEntries(results.map((result, index) => [first + index, makeDraft(result, previous[first + index])])),
      }));
      setRange({ first, last });
      setPage(first);
      setTab('text');
      setFeedback('提取完成，可以逐页校对。');
    } catch (error) {
      if (mounted.current) setFeedback(controller.signal.aborted ? '提取已取消，已校对的内容仍保留。' : message(error));
    } finally {
      if (mounted.current) { setBusy(''); setActivity(''); }
      operation.current = undefined;
    }
  }

  function update(number: number, values: Partial<DraftPage>) {
    setDrafts((previous) => ({ ...previous, [number]: { ...previous[number], ...values } }));
  }

  function goToPage(number: number) {
    setDrawing(undefined);
    setPage(number);
  }

  function startDrawing(target: string) {
    setDrawing(target);
    setTab('original');
    requestAnimationFrame(() => window.document.querySelector('.original-preview')?.scrollIntoView({ block: 'nearest' }));
  }

  function saveBox(rect: PageRect) {
    if (!current || !drawing || busy) return;
    const figures = drawing === 'new' ? [...current.figures, manualFigure(rect, current.paragraphs)] :
      current.figures.map((figure) => figure.id === drawing ? { ...figure, rect } : figure);
    update(page, { figures, figuresEdited: true });
    setDrawing(undefined);
    setTab('text');
  }

  async function ocr() {
    if (!pdf || busy) return;
    if (!selectedOcrPages.length || selectedOcrPages.length > maxOcrPages) {
      setFeedback('请勾选 1 至 10 页进行 OCR，可逐页勾选或缩小提取范围。');
      return;
    }
    const controller = new AbortController();
    operation.current = controller;
    setBusy('ocr');
    setDrawing(undefined);
    setFeedback('');
    setActivity('正在启动本地英文识别引擎…');
    let failures = 0;
    try {
      const { recognizePages } = await import('./pdf');
      await recognizePages(pdf.document, selectedOcrPages, controller.signal, (number, percent) => {
        if (controller.signal.aborted) return;
        setActivity('正在识别第 ' + number + ' 页 · ' + percent + '%');
      }, (number, result) => {
        if (!result?.text) {
          failures++;
          update(number, { ocrFailed: true });
        } else {
          const draft = drafts[number];
          update(number, {
            checked: false, ocrFailed: false,
            ...(draft.edited
              ? { ocrCandidate: result }
              : { ...editDraftText(draft, result.text), flag: 'review', note: ocrNote(result) }),
          });
        }
      });
      setFeedback(failures ? failures + ' 页识别失败，可重试或编辑正文。' : 'OCR 已完成，请校对识别结果。');
    } catch {
      if (mounted.current) setFeedback(controller.signal.aborted ? 'OCR 已取消，已完成页仍保留。' :
        'OCR 引擎启动失败，请检查离线资源是否齐全，再重试或手动校对。');
    } finally {
      if (mounted.current) { setBusy(''); setActivity(''); }
      operation.current = undefined;
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const fromPdf = mode === 'pdf' && pdf;
    if (mode === 'pdf' && (!fromPdf || range.first !== first || range.last !== last)) {
      setFeedback('请先提取当前页范围并校对。');
      return;
    }
    const assembled = fromPdf ? assemblePdf(drafts, first, last) : undefined;
    const paragraphs = assembled?.paragraphs ?? pastedParagraphs(pastedText);
    if (!paragraphs.length) { setFeedback('正文为空，请校对、运行 OCR 或粘贴英文。'); return; }
    if (assembled) {
      if (assembled.missingAnchorPage !== undefined) {
        goToPage(assembled.missingAnchorPage);
        setTab('text');
        setFeedback('第 ' + assembled.missingAnchorPage + ' 页有插图的正文锚点已改变，请重新选择插入位置。');
        return;
      }
      if (assembled.figures.length > figureLimit) {
        setFeedback('每篇文章最多保存 ' + figureLimit + ' 张插图，请取消部分候选。');
        return;
      }
      const confirmations = [];
      if (assembled.emptyPages) confirmations.push('有 ' + assembled.emptyPages + ' 页没有重排正文，已选插图仍会保留。');
      if (assembled.movedCaptions) confirmations.push('将已勾选的图注移到图下，移出正文的图注或图号共 ' + assembled.movedCaptions + ' 段。');
      if (confirmations.length && !window.confirm(confirmations.join('\n') + '\n继续保存？')) return;
    }
    setBusy('save');
    setFeedback('');
    setActivity('正在保存文章和原 PDF…');
    try {
      const result = await articleApi.save({
        title: fromPdf ? title : pastedTitle,
        source: fromPdf ? source : pastedSource,
        paragraphs, requestId: requestId.current,
        figures: assembled?.figures,
        pdf: fromPdf ? { first, last, total: fromPdf.document.numPages, data: await fileData(fromPdf.file) } : undefined,
      });
      if (!mounted.current) return;
      notify(result.reused ? '这篇文章已在书架，已打开原记录。' : '文章已保存。');
      window.location.hash = articleUrl(result.id);
    } catch (error) {
      if (mounted.current) setFeedback(message(error));
    } finally {
      if (mounted.current) { setBusy(''); setActivity(''); }
    }
  }

  const previewFirst = range.first || 1;
  const previewLast = range.last || pdf?.document.numPages || 1;
  return <section className="import-page">
    <div className="row"><h1>导入文章</h1><a href="#shelf">返回书架</a></div>
    <div className="segmented" aria-label="导入方式">
      <button type="button" disabled={Boolean(busy)} aria-pressed={mode === 'pdf'} onClick={() => { setMode('pdf'); setFeedback(''); }}>导入 PDF</button>
      <button type="button" disabled={Boolean(busy)} aria-pressed={mode === 'text'} onClick={() => { setMode('text'); setDrawing(undefined); setFeedback(''); }}>粘贴正文</button>
    </div>
    {mode === 'pdf' ? <>
      <div className={'drop-zone' + (dragging ? ' dragging' : '')}
        onDragOver={(event) => { event.preventDefault(); if (!busy) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault(); setDragging(false);
          if (event.dataTransfer.files[0]) void open(event.dataTransfer.files[0]);
        }}>
        <input ref={fileInput} type="file" accept=".pdf,application/pdf" hidden onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void open(file);
        }} />
        <button className="primary" type="button" disabled={Boolean(busy)}
          onClick={() => fileInput.current?.click()}>{pdf ? '更换 PDF' : '选择 PDF'}</button>
        <p>{pdf ? <strong>{pdf.file.name} · {pdf.document.numPages} 页</strong> : '也可以把 PDF 拖到这里'}</p>
        <p className="muted">单个文件最多 25 MiB、50 页</p>
      </div>
      {pdf && <form className="import-form ruled" onSubmit={save}>
        <div className="form-meta">
          <label>文章标题<input value={title} onChange={(event) => setTitle(event.target.value)} required maxLength={120} /></label>
          <label>来源（选填）<input value={source} onChange={(event) => setSource(event.target.value)} maxLength={120} /></label>
        </div>
        <div className="row range-tools">
          <label>起始页 <input type="number" min="1" max={pdf.document.numPages} value={first || ''}
            disabled={Boolean(busy)} onChange={(event) => setFirst(Number(event.target.value))} /></label>
          <label>结束页 <input type="number" min="1" max={pdf.document.numPages} value={last || ''}
            disabled={Boolean(busy)} onChange={(event) => setLast(Number(event.target.value))} /></label>
          <button type="button" disabled={Boolean(busy)} onClick={() => void extract()}>{current ? '应用页范围' : '提取正文'}</button>
        </div>
        <div className="preview-toolbar row">
          <div className="row page-control">
            <button type="button" aria-label="上一页" disabled={page <= previewFirst} onClick={() => goToPage(page - 1)}>‹</button>
            <label>原件第 <select value={page} onChange={(event) => goToPage(Number(event.target.value))}>
              {Array.from({ length: previewLast - previewFirst + 1 }, (_, index) => index + previewFirst)
                .map((number) => <option key={number}>{number}</option>)}
            </select> 页</label>
            <button type="button" aria-label="下一页" disabled={page >= previewLast} onClick={() => goToPage(page + 1)}>›</button>
          </div>
          {range.first > 0 && <button type="button" disabled={Boolean(busy)} onClick={() => void ocr()}>识别已勾选页（{selectedOcrPages.length}）</button>}
        </div>
        <div className="segmented mobile-tabs" aria-label="校对视图">
          <button type="button" aria-pressed={tab === 'original'} onClick={() => setTab('original')}>原页</button>
          <button type="button" aria-pressed={tab === 'text'} onClick={() => { setDrawing(undefined); setTab('text'); }}>正文</button>
        </div>
        <div className={'preview-grid show-' + tab}>
          <div className="original-preview">
            {current && <div className="row figure-tools">
              {drawing ? <><span role="status">在原页拖动画框，圈出要展示的区域。</span>
                <button type="button" onClick={() => setDrawing(undefined)}>取消框选</button></> :
                <button type="button" disabled={Boolean(busy)} onClick={() => startDrawing('new')}>框选插图</button>}
            </div>}
            <PdfView document={pdf.document} page={page} overlay={current &&
              <FigureOverlay key={page + ':' + drawing} figures={current.figures} drawing={drawing} onDraw={saveBox} />} />
          </div>
          <div className="text-preview">
            {current ? <>
              <label>第 {page} 页正文 <textarea lang="en" rows={17} value={current.text} readOnly={Boolean(busy)}
                onChange={(event) => update(page, { ...editDraftText(current, event.target.value), edited: true })} /></label>
              <p className={'muted page-note ' + current.flag}>{current.note}</p>
              {current.ocrFailed && <p className="muted page-note review">此页 OCR 未识别出文字，可重试或手动补录。</p>}
              {current.ocrCandidate && <details>
                <summary>查看 OCR 候选</summary>
                <label>OCR 候选正文 <textarea lang="en" rows={6} value={current.ocrCandidate.text} readOnly /></label>
                <p className="muted page-note">{ocrNote(current.ocrCandidate)}</p>
                <div className="row">
                  <button type="button" disabled={Boolean(busy)} onClick={() => {
                    const candidate = current.ocrCandidate;
                    if (candidate) update(page, { ...editDraftText(current, candidate.text), flag: 'review',
                      note: ocrNote(candidate), ocrCandidate: undefined });
                  }}>采用 OCR 候选</button>
                  <button type="button" disabled={Boolean(busy)} onClick={() =>
                    update(page, { ocrCandidate: undefined })}>保留校对稿</button>
                </div>
              </details>}
              {page > previewFirst && drafts[page - 1]?.text.trim() && current.text.trim() &&
                <label className="inline-label page-option">
                  <input type="checkbox" checked={joinsPrevious(current, drafts[page - 1])} disabled={Boolean(busy)}
                    onChange={(event) => update(page, { joinPrevious: event.target.checked })} />
                  将本页首段接到上一页末段
                </label>}
              <label className="inline-label"><input type="checkbox" checked={current.checked} disabled={Boolean(busy)}
                onChange={(event) => update(page, { checked: event.target.checked })} /> 对此页运行英文 OCR</label>
              <ImportFigures draft={current} document={pdf.document} page={page} busy={Boolean(busy)}
                onCrop={startDrawing} onChange={(figures) => update(page, { figures, figuresEdited: true })} />
            </> : <p className="muted">选择页范围并点击「提取正文」，即可在此校对原文。</p>}
          </div>
        </div>
        <button className="primary" type="submit" disabled={Boolean(busy) || Boolean(drawing) || !current || range.first !== first || range.last !== last}>保存并阅读</button>
      </form>}
    </> : <form className="paste-form ruled" onSubmit={save}>
      <label>文章标题<input value={pastedTitle} onChange={(event) => setPastedTitle(event.target.value)} required maxLength={120} /></label>
      <label>来源（选填）<input value={pastedSource} onChange={(event) => setPastedSource(event.target.value)} maxLength={120} /></label>
      <label>英文正文<textarea rows={10} lang="en" placeholder="粘贴英文正文，以空行分段。" value={pastedText}
        onChange={(event) => setPastedText(event.target.value)} required maxLength={1000000} /></label>
      <button type="submit" className="primary" disabled={Boolean(busy)}>保存并阅读</button>
    </form>}
    {activity && <div className="activity row" role="status"><span>{activity}</span>
      {['ocr', 'extract'].includes(busy) && <button type="button" onClick={() => operation.current?.abort()}>取消{busy === 'ocr' ? '识别' : '提取'}</button>}
    </div>}
    {feedback && <p className="feedback" role="status">{feedback}</p>}
  </section>;
}
