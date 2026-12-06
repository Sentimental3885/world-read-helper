import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist';
import { figureLimit, pdfLimit, pdfPageLimit, type PageRect } from '../shared/contracts';
import { articleApi, articleUrl, message } from './api';
import { FigureOverlay, ImportFigures } from './ImportFigures';
import { ImportFormulas } from './ImportFormulas';
import { assemblePdf, editDraftText, joinsPrevious, makeDraft, manualFigure, pastedParagraphs,
  type DraftFormula, type DraftPage } from './import-draft';
import { formulaToken } from './pdf-formulas';
import type { LayoutChoice } from './pdf-layout';
import { PdfView } from './PdfView';
import { useSlidingIndicator } from './motion';
import type { OcrResult } from './pdf';

const maxOcrPages = 10;
type OpenPdf = { document: PDFDocumentProxy; file: File };
type LoadedPdf = { task: PDFDocumentLoadingTask; release: () => void };
type Work = 'open' | 'extract' | 'ocr' | 'save';
type Feedback = { text: string; error: boolean };
type EditorView = 'original' | 'text';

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
  const modes = useRef<HTMLDivElement>(null);
  useSlidingIndicator(modes, mode);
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
  const [tab, setTab] = useState<EditorView>('original');
  const [drawing, setDrawing] = useState<string>();
  const [focusedFigure, setFocusedFigure] = useState<string>();
  const [layoutChoice, setLayoutChoice] = useState<LayoutChoice>();
  const [layoutPreview, setLayoutPreview] = useState<DraftPage>();
  const [formulaNotice, setFormulaNotice] = useState('');
  const [busy, setBusy] = useState<Work>();
  const [activity, setActivity] = useState('');
  const [progress, setProgress] = useState<{ value: number; max: number; label: string }>();
  const [feedback, setFeedback] = useState<Partial<Record<Work, Feedback>>>({});
  const [dragging, setDragging] = useState(false);
  const loadedPdf = useRef<LoadedPdf | undefined>(undefined);
  const operation = useRef<AbortController | undefined>(undefined);
  const fileInput = useRef<HTMLInputElement>(null);
  const chooseFile = useRef<HTMLButtonElement>(null);
  const extractButton = useRef<HTMLButtonElement>(null);
  const ocrButton = useRef<HTMLButtonElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const originalPanel = useRef<HTMLDivElement>(null);
  const drawTrigger = useRef<HTMLElement | null>(null);
  const formulaSelection = useRef<{ start: number; end: number } | undefined>(undefined);
  const restoreFocus = useRef<Work | 'editor' | undefined>(undefined);
  const requestId = useRef(crypto.randomUUID());
  const mounted = useRef(true);
  const current = drafts[page];
  const layoutMode = layoutChoice ?? current?.layoutChoice ?? { mode: 'auto' };
  const gutter = layoutMode.mode === 'double' ? layoutMode.gutter ?? current?.gutter ?? 0.5 : undefined;
  const activePages = Object.keys(drafts).map(Number).filter((number) => number >= range.first && number <= range.last);
  const selectedOcrPages = activePages.filter((number) => drafts[number].checked);

  function report(work: Work, text: string, error = false) {
    setFeedback((previous) => ({ ...previous, [work]: { text, error } }));
  }

  function clearNotice(work: Work) {
    setFeedback((previous) => ({ ...previous, [work]: undefined }));
  }

  useLayoutEffect(() => {
    if (busy || !restoreFocus.current) return;
    const controls = { open: chooseFile, extract: extractButton, ocr: ocrButton, save: saveButton, editor };
    controls[restoreFocus.current].current?.focus({ preventScroll: true });
    restoreFocus.current = undefined;
  });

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
    if (busy === 'save') return;
    clearNotice('open');
    if (file.size > pdfLimit) {
      report('open', '文件超过 25 MiB，请压缩 PDF、分割文件或粘贴正文。', true);
      chooseFile.current?.focus();
      return;
    }
    operation.current?.abort();
    const controller = new AbortController();
    operation.current = controller;
    setBusy('open');
    setProgress(undefined);
    setActivity('正在读取 PDF 和页数…');
    let task: PDFDocumentLoadingTask | undefined;
    const abortLoad = () => { void task?.destroy().catch(() => {}); };
    controller.signal.addEventListener('abort', abortLoad, { once: true });
    try {
      const library = await import('./pdf');
      controller.signal.throwIfAborted();
      const data = new Uint8Array(await file.arrayBuffer());
      controller.signal.throwIfAborted();
      task = library.loadPdf(data);
      const document = await task.promise;
      controller.signal.throwIfAborted();
      if (document.numPages > pdfPageLimit) throw new Error('这个 PDF 超过 50 页，请先分割文件或粘贴正文。');
      const metadata = await document.getMetadata().catch(() => null);
      controller.signal.throwIfAborted();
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
      setFocusedFigure(undefined);
      resetPageTools();
      setRange({ first: 0, last: 0 });
      setTab('original');
      setFeedback({ open: { text: 'PDF 已就绪。', error: false } });
      old?.release();
      void old?.task.destroy().catch(() => {});
    } catch (error) {
      void task?.destroy().catch(() => {});
      if (!controller.signal.aborted) {
        const library = await import('./pdf').catch(() => null);
        if (!controller.signal.aborted) report('open', error instanceof Error && error.message.includes('50 页') ? error.message :
          library?.pdfError(error) ?? '无法加载 PDF 解析器，请尝试粘贴正文。', true);
      }
    } finally {
      controller.signal.removeEventListener('abort', abortLoad);
      if (mounted.current && operation.current === controller) {
        operation.current = undefined;
        restoreFocus.current = 'open';
        setBusy(undefined);
        setActivity('');
      }
    }
  }

  async function extract(withKeyboard: boolean) {
    if (!pdf || busy) return;
    if (!Number.isInteger(first) || !Number.isInteger(last) || first < 1 || first > last || last > pdf.document.numPages) {
      report('extract', '请选择有效的连续页范围。', true);
      return;
    }
    const controller = new AbortController();
    operation.current = controller;
    setBusy('extract');
    setProgress(undefined);
    setDrawing(undefined);
    clearNotice('extract');
    setActivity('正在准备提取正文…');
    try {
      const { extractPages } = await import('./pdf');
      const results = await extractPages(pdf.document, first, last, (number) => {
        const max = last - first + 1;
        setActivity('正在提取第 ' + number + ' 页，共 ' + max + ' 页。');
        setProgress({ value: number - first, max, label: '已完成提取的页数' });
      }, controller.signal, Object.fromEntries(Object.entries(drafts).map(([number, draft]) => [number, draft.layoutChoice])));
      controller.signal.throwIfAborted();
      setDrafts((previous) => ({
        ...previous,
        ...Object.fromEntries(results.map((result, index) => [first + index, makeDraft(result, previous[first + index])])),
      }));
      setRange({ first, last });
      setPage(first);
      setTab('text');
      setFocusedFigure(undefined);
      resetPageTools();
      restoreFocus.current = withKeyboard ? 'editor' : 'extract';
      report('extract', '提取完成，可以逐页校对。');
    } catch (error) {
      if (mounted.current && operation.current === controller) {
        restoreFocus.current = 'extract';
        report('extract', controller.signal.aborted ? '提取已取消，已校对的内容仍保留。' : message(error), !controller.signal.aborted);
      }
    } finally {
      if (mounted.current && operation.current === controller) {
        operation.current = undefined;
        setBusy(undefined);
        setActivity('');
      }
    }
  }

  function update(number: number, values: Partial<DraftPage>) {
    setDrafts((previous) => ({ ...previous, [number]: { ...previous[number], ...values } }));
  }

  function resetPageTools() {
    setLayoutChoice(undefined);
    setLayoutPreview(undefined);
    setFormulaNotice('');
    formulaSelection.current = undefined;
  }

  function goToPage(number: number) {
    setDrawing(undefined);
    setFocusedFigure(undefined);
    resetPageTools();
    setPage(number);
  }

  function changeLayout(choice: LayoutChoice) {
    setLayoutChoice(choice);
    setLayoutPreview(undefined);
  }

  async function previewLayout() {
    if (!pdf || !current || busy) return;
    const choice: LayoutChoice = layoutMode.mode === 'double' ? { mode: 'double', gutter } : layoutMode;
    const controller = new AbortController();
    operation.current = controller;
    setBusy('extract');
    setProgress(undefined);
    setLayoutPreview(undefined);
    setActivity(`正在重新提取第 ${page} 页…`);
    try {
      const { extractPages } = await import('./pdf');
      const [result] = await extractPages(pdf.document, page, page, () => {}, controller.signal, { [page]: choice });
      controller.signal.throwIfAborted();
      if (!result.text) throw new Error('没有得到重排正文，可继续编辑校对稿或尝试 OCR。');
      setLayoutPreview({ ...makeDraft(result), layoutChoice: choice, checked: current.checked });
      report('extract', `第 ${page} 页重排预览已就绪。`);
    } catch (error) {
      if (mounted.current && operation.current === controller) report('extract',
        controller.signal.aborted ? '重排已取消。' : message(error), !controller.signal.aborted);
    } finally {
      if (mounted.current && operation.current === controller) {
        operation.current = undefined;
        setBusy(undefined);
        setActivity('');
      }
    }
  }

  function startDrawing(target: string, trigger: HTMLButtonElement) {
    setFormulaNotice('');
    if (target === 'new-formula') {
      const start = editor.current?.selectionStart ?? 0;
      const end = editor.current?.selectionEnd ?? 0;
      const selected = current?.text.slice(start, end);
      if (selected === undefined || /\n\s*\n|⟦|⟧/.test(selected) ||
        (start === end && /⟦[^⟧]*$/.test(current?.text.slice(0, start) ?? ''))) {
        setFormulaNotice('请把光标放在正文中的插入位置，或选中同一段中的公式文字。');
        editor.current?.focus();
        return;
      }
      formulaSelection.current = { start, end };
    }
    drawTrigger.current = trigger;
    setDrawing(target);
    setTab('original');
    requestAnimationFrame(() => {
      if (drawTrigger.current !== trigger) return;
      originalPanel.current?.querySelector<HTMLElement>('.figure-overlay.drawing')?.focus({ preventScroll: true });
      originalPanel.current?.querySelector('.preview-heading')?.scrollIntoView({ block: 'nearest' });
    });
  }

  function cancelDrawing() {
    setDrawing(undefined);
    const trigger = drawTrigger.current;
    drawTrigger.current = null;
    formulaSelection.current = undefined;
    if (trigger?.closest('.text-preview')) setTab('text');
    requestAnimationFrame(() => {
      if (!drawTrigger.current) trigger?.focus({ preventScroll: true });
    });
  }

  function locateFigure(id: string) {
    setFocusedFigure(id);
    setTab('original');
    requestAnimationFrame(() => {
      const target = originalPanel.current?.querySelector<HTMLElement>('.figure-box.active');
      const heading = originalPanel.current?.querySelector<HTMLElement>('.preview-heading h2');
      if (target) target.scrollIntoView({ block: 'nearest' });
      heading?.focus({ preventScroll: true });
    });
  }

  function saveBox(rect: PageRect) {
    if (!current || !drawing || busy) return;
    if (drawing === 'new-formula' || drawing.startsWith('⟦公式')) {
      const selection = formulaSelection.current;
      let token = drawing;
      if (drawing === 'new-formula' && selection) {
        const { start, end } = selection;
        const selected = current.text.slice(start, end);
        const fallback = selected.trim();
        let number = current.formulas.length + 1;
        while (current.formulas.some((formula) => formula.token === formulaToken(number))) number++;
        token = formulaToken(number);
        const before = current.text.slice(0, start);
        const after = current.text.slice(end);
        const replacement = fallback ? selected.replace(fallback, token) :
          (/\w$/.test(before) ? ' ' : '') + token + (/^\w/.test(after) ? ' ' : '');
        const text = before + replacement + after;
        const display = !((before.split('\n').at(-1) ?? '') + (after.split('\n')[0] ?? '')).trim();
        update(page, { ...editDraftText(current, text), edited: true, formulasEdited: true,
          formulas: [...current.formulas, { token, rect, display, fallback }] });
      } else {
        changeFormula(token, { rect, heightInEm: undefined });
      }
      finishDrawing(token);
      return;
    }
    const figures = drawing === 'new' ? [...current.figures, manualFigure(rect, current.paragraphs)] :
      current.figures.map((figure) => figure.id === drawing ? { ...figure, rect } : figure);
    update(page, { figures, figuresEdited: true });
    finishDrawing(drawing === 'new' ? figures.at(-1)!.id : drawing);
  }

  function changeFormula(token: string, change: Partial<DraftFormula>) {
    setDrafts((previous) => {
      const draft = previous[page];
      if (!draft || !draft.formulas.some((item) => item.token === token)) return previous;
      return { ...previous, [page]: { ...draft, formulasEdited: true,
        formulas: draft.formulas.map((item) => item.token === token ? { ...item, ...change } : item) } };
    });
  }

  function finishDrawing(id: string) {
    formulaSelection.current = undefined;
    drawTrigger.current = null;
    setFocusedFigure(id);
    setDrawing(undefined);
    setTab('text');
    requestAnimationFrame(() => {
      const candidates = editor.current?.closest('.text-preview')?.querySelectorAll<HTMLElement>('[data-figure-id]') ?? [];
      const candidate = Array.from(candidates).find((item) => item.dataset.figureId === id);
      candidate?.querySelector<HTMLElement>('legend')?.focus();
    });
  }

  async function ocr() {
    if (!pdf || busy) return;
    if (!selectedOcrPages.length || selectedOcrPages.length > maxOcrPages) {
      report('ocr', '请勾选 1 至 10 页进行 OCR，可逐页勾选或缩小提取范围。', true);
      return;
    }
    const controller = new AbortController();
    operation.current = controller;
    setBusy('ocr');
    setProgress(undefined);
    setDrawing(undefined);
    clearNotice('ocr');
    setActivity('正在启动本地英文识别引擎…');
    let failures = 0;
    try {
      const { recognizePages } = await import('./pdf');
      await recognizePages(pdf.document, selectedOcrPages, controller.signal, (number, percent) => {
        if (controller.signal.aborted) return;
        const label = '第 ' + number + ' 页 OCR 进度';
        setActivity('正在识别第 ' + number + ' 页');
        setProgress((previous) => ({ value: previous?.label === label ? Math.max(previous.value, percent) : percent,
          max: 100, label }));
      }, (number, result) => {
        if (controller.signal.aborted) return;
        if (!result?.text) {
          failures++;
          update(number, { ocrFailed: true });
        } else {
          const draft = drafts[number];
          update(number, {
            checked: false, ocrFailed: false,
            ...(draft.edited || draft.formulas.length
              ? { ocrCandidate: result }
              : { ...editDraftText(draft, result.text), flag: 'review', note: ocrNote(result) }),
          });
        }
      });
      controller.signal.throwIfAborted();
      report('ocr', failures ? failures + ' 页识别失败，可重试或编辑正文。' : 'OCR 已完成，请校对识别结果。', failures > 0);
    } catch {
      if (mounted.current && operation.current === controller) report('ocr', controller.signal.aborted ? 'OCR 已取消，已完成页仍保留。' :
        'OCR 引擎启动失败，请检查离线资源是否齐全，再重试或手动校对。', !controller.signal.aborted);
    } finally {
      if (mounted.current && operation.current === controller) {
        operation.current = undefined;
        restoreFocus.current = 'ocr';
        setBusy(undefined);
        setActivity('');
      }
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const fromPdf = mode === 'pdf' && pdf;
    if (mode === 'pdf' && (!fromPdf || range.first !== first || range.last !== last)) {
      report('save', '请先提取当前页范围并校对。', true);
      return;
    }
    const assembled = fromPdf ? assemblePdf(drafts, first, last) : undefined;
    const paragraphs = assembled?.paragraphs ?? pastedParagraphs(pastedText);
    if (!paragraphs.length) { report('save', '正文为空，请校对、运行 OCR 或粘贴英文。', true); return; }
    if (assembled) {
      if (assembled.invalidFormulaPage !== undefined) {
        goToPage(assembled.invalidFormulaPage);
        setTab('text');
        report('save', '第 ' + assembled.invalidFormulaPage + ' 页有重复或无效的公式标记，请修改正文。', true);
        return;
      }
      if (assembled.missingAnchorPage !== undefined) {
        goToPage(assembled.missingAnchorPage);
        setTab('text');
        report('save', '第 ' + assembled.missingAnchorPage + ' 页有插图的正文锚点已改变，请重新选择插入位置。', true);
        return;
      }
      if (assembled.figures.length > figureLimit) {
        report('save', '每篇文章最多保存 ' + figureLimit + ' 张插图，请取消部分候选。', true);
        return;
      }
      const confirmations = [];
      if (assembled.emptyPages) confirmations.push('有 ' + assembled.emptyPages + ' 页没有重排正文，已选插图仍会保留。');
      if (assembled.movedCaptions) confirmations.push('将已勾选的图注移到图下，移出正文的图注或图号共 ' + assembled.movedCaptions + ' 段。');
      if (confirmations.length && !window.confirm(confirmations.join('\n') + '\n继续保存？')) return;
    }
    setBusy('save');
    clearNotice('save');
    setActivity(fromPdf ? '正在保存文章和原 PDF…' : '正在保存文章…');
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
      if (mounted.current) {
        restoreFocus.current = 'save';
        report('save', message(error), true);
      }
    } finally {
      if (mounted.current) { setBusy(undefined); setActivity(''); }
    }
  }

  const previewFirst = range.first || 1;
  const previewLast = range.last || pdf?.document.numPages || 1;
  const rangeChanged = range.first > 0 && (range.first !== first || range.last !== last);
  const canSave = Boolean(current) && !rangeChanged && !busy && !drawing;

  function notice(work: Work) {
    const result = feedback[work];
    const text = busy === work ? activity : result?.text;
    const working = busy === work;
    return <div className="import-notice" data-working={working || undefined} id={'import-' + work + '-feedback'}>
      <span className="motion-status" role="status">{!result?.error && text}</span>
      {result?.error && <span role="alert">{result.text}</span>}
      {working && progress && work === 'ocr' && <span aria-hidden="true">{progress.value}%</span>}
      {working && progress && (work === 'extract' || work === 'ocr') && <div key={progress.label} className="import-progress">
        <progress aria-label={progress.label} value={progress.value} max={progress.max} />
        <span aria-hidden="true" style={{ scale: `${progress.value / progress.max} 1` }} />
      </div>}
    </div>;
  }

  function cancelWork() {
    operation.current?.abort();
    setProgress(undefined);
    setActivity('正在取消…');
  }

  function changeView(view: EditorView) {
    setTab(view);
    if (view === 'text') setDrawing(undefined);
  }

  function switchMode(next: 'pdf' | 'text') {
    if (mode === next) return;
    setMode(next);
    setFeedback({});
    setDrawing(undefined);
  }

  return <section className="import-page">
    <header className="row import-heading">
      <h1>导入文章</h1>
      <a href="#shelf">返回书架</a>
    </header>
    <div ref={modes} className="import-methods" aria-label="导入方式" role="group">
      <button type="button" disabled={Boolean(busy)} aria-pressed={mode === 'pdf'} onClick={() => switchMode('pdf')}>导入 PDF</button>
      <button type="button" disabled={Boolean(busy)} aria-pressed={mode === 'text'} onClick={() => switchMode('text')}>粘贴正文</button>
      <span className="nav-line-track" aria-hidden="true"><span className="nav-line" /></span>
    </div>

    {mode === 'pdf' ? <>
      <div className={(pdf ? 'file-summary' : 'drop-zone') + (dragging ? ' dragging' : '')}
        onDragOver={(event) => { event.preventDefault(); if (!busy) setDragging(true); }}
        onDragLeave={(event) => {
          if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault(); setDragging(false);
          if (event.dataTransfer.files[0]) void open(event.dataTransfer.files[0]);
        }}>
        <input ref={fileInput} type="file" accept=".pdf,application/pdf" hidden onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void open(file);
        }} />
        <div className="file-description">
          {pdf ? <>
            <p className="file-name"><bdi>{pdf.file.name}</bdi></p>
            <p className="muted file-meta"><span>{pdf.document.numPages} 页</span>
              <span>{(pdf.file.size / (1024 * 1024)).toFixed(2)} MiB</span>
            </p>
          </> : <>
            <h2>选择或拖入 PDF</h2>
            <p className="muted">单个文件最多 25 MiB、50 页，支持提取文字及扫描页英文 OCR。</p>
          </>}
        </div>
        <button ref={chooseFile} className={pdf ? undefined : 'primary'} type="button" disabled={busy === 'save'}
          aria-describedby="import-open-feedback" onClick={() => fileInput.current?.click()}>{pdf ? '更换 PDF' : '选择 PDF'}</button>
        {notice('open')}
      </div>
      {pdf && <form className="import-form" onSubmit={save}>
        <div className="import-setup">
        <div className="form-meta">
          <label>文章标题<input value={title} onChange={(event) => setTitle(event.target.value)} required maxLength={120} readOnly={Boolean(busy)} /></label>
          <label>来源（选填）<input value={source} onChange={(event) => setSource(event.target.value)} maxLength={120} readOnly={Boolean(busy)} /></label>
        </div>
        <div className="range-setup">
          <div className="row range-tools">
            <label>起始页 <input type="number" min="1" max={pdf.document.numPages} value={first || ''}
              disabled={Boolean(busy)} onChange={(event) => setFirst(Number(event.target.value))} /></label>
            <label>结束页 <input type="number" min="1" max={pdf.document.numPages} value={last || ''}
              disabled={Boolean(busy)} onChange={(event) => setLast(Number(event.target.value))} /></label>
            {busy === 'extract' ? <button type="button" className="range-action" onClick={cancelWork}>取消提取</button> :
              <button className={'range-action' + (current ? '' : ' primary')} ref={extractButton} type="button"
                disabled={Boolean(busy)} onClick={(event) => void extract(event.detail === 0)}>
                {current ? '应用页范围' : '提取正文'}
              </button>}
          </div>
          {notice('extract')}
          {rangeChanged && busy !== 'extract' && <p className="muted range-pending">应用新范围后可保存，已校对内容会保留。</p>}
        </div>
        </div>

        <div className={'workbench-bar' + (current ? ' has-draft' : '')}>
          <div className="row preview-toolbar">
            <div className="row page-control" role="group" aria-label="原件页码">
              <button type="button" aria-label="上一页" disabled={page <= previewFirst} onClick={() => goToPage(page - 1)}>‹</button>
              <label>原件第 <select value={page} onChange={(event) => goToPage(Number(event.target.value))}>
                {Array.from({ length: previewLast - previewFirst + 1 }, (_, index) => index + previewFirst)
                  .map((number) => <option key={number}>{number}</option>)}
              </select> 页</label>
              <button type="button" aria-label="下一页" disabled={page >= previewLast} onClick={() => goToPage(page + 1)}>›</button>
            </div>
            {current && <button ref={saveButton} className="primary" type="submit" disabled={!canSave}
              aria-describedby={feedback.save?.error ? 'import-save-feedback' : undefined}>
              {busy === 'save' ? '正在保存…' : '保存并阅读'}
            </button>}
          </div>
          {current && notice('save')}
        </div>

        {current && <div className="ocr-bar">
          <div className="row ocr-tools">
            <label className="inline-label"><input type="checkbox" checked={current.checked} disabled={Boolean(busy)}
              onChange={(event) => update(page, { checked: event.target.checked })} /> 对此页运行英文 OCR</label>
            {busy === 'ocr' ? <button type="button" className="ocr-action" onClick={cancelWork}>取消识别</button> :
              <button ref={ocrButton} type="button" className="ocr-action" disabled={Boolean(busy)}
                onClick={() => void ocr()}>识别已勾选页（{selectedOcrPages.length}）</button>}
          </div>
          {notice('ocr')}
        </div>}

        {current && <div className="segmented mobile-tabs" aria-label="校对视图" role="group">
          <button type="button" aria-pressed={tab === 'original'} aria-controls="import-original" onClick={() => changeView('original')}>原页</button>
          <button type="button" aria-pressed={tab === 'text'} aria-controls="import-text" onClick={() => changeView('text')}>正文</button>
        </div>}

        <div className={'preview-grid show-' + tab}>
          <div id="import-original" ref={originalPanel} className="original-preview">
            <div className="row preview-heading">
              <h2 tabIndex={-1}>第 {page} 页原页</h2>
              {current && <div className="row figure-tools">
                {drawing ? <button type="button" onClick={cancelDrawing}>取消框选</button> :
                  <button type="button" disabled={Boolean(busy)} onClick={(event) => startDrawing('new', event.currentTarget)}>框选插图</button>}
              </div>}
            </div>
            {drawing && <p id="crop-instructions" className="muted crop-instructions">
              拖动框选。也可用方向键移动光标，两次按 Enter 确定两个角，Esc 取消。
            </p>}
            <div className="source-sheet"><PdfView document={pdf.document} page={page} overlay={current &&
               <FigureOverlay key={page + ':' + drawing} figures={current.figures} drawing={drawing} active={focusedFigure}
                 formulas={current.formulas.filter(({ token }) => current.text.includes(token)).map(({ token, rect }) => ({ id: token, rect }))}
                 gutter={gutter} onGutter={gutter !== undefined && !busy ? (value) => changeLayout({ mode: 'double', gutter: value }) : undefined}
                onDraw={saveBox} onCancel={cancelDrawing} />} /></div>
          </div>
          <div id="import-text" className="text-preview">
            {current ? <>
              <div className="row preview-heading">
                <h2><label htmlFor="pdf-page-text">第 {page} 页正文</label></h2>
                <span className={'page-flag ' + current.flag}>{current.flag === 'scan' ? '扫描页' : current.flag === 'review' ? '待校对' : '已提取'}</span>
              </div>
               <details key={page} className="import-layout">
                 <summary>调整本页分栏{current.gutter !== undefined ? ' · 双栏' : ''}</summary>
                 <div className="row layout-controls">
                   <label>阅读顺序 <select value={layoutMode.mode} disabled={Boolean(busy) || Boolean(drawing)} onChange={(event) => {
                     const mode = event.target.value;
                     changeLayout(mode === 'double' ? { mode: 'double', gutter: current.gutter ?? 0.5 } :
                       { mode: mode === 'single' ? 'single' : 'auto' });
                   }}>
                     <option value="auto">自动识别</option><option value="single">单栏</option><option value="double">双栏</option>
                   </select></label>
                   {gutter !== undefined && <label>分栏线位置（{Math.round(gutter * 100)}%）
                     <input type="range" min={20} max={80} step={1} value={Math.round(gutter * 100)}
                       disabled={Boolean(busy) || Boolean(drawing)}
                       onChange={(event) => changeLayout({ mode: 'double', gutter: Number(event.target.value) / 100 })} />
                   </label>}
                   <button type="button" disabled={Boolean(busy) || Boolean(drawing)} onClick={() => void previewLayout()}>预览重排</button>
                 </div>
                 {layoutPreview && <div className="layout-preview">
                   <label>重排预览 <textarea lang="en" rows={6} readOnly value={layoutPreview.text} /></label>
                   {(current.edited || current.figuresEdited || current.formulasEdited) &&
                     <p className="page-note review">采用后会替换本页手工校对的正文、插图和公式。</p>}
                   <div className="row figure-actions">
                     <button type="button" disabled={Boolean(busy) || Boolean(drawing)} onClick={() => {
                       setDrafts((previous) => ({ ...previous, [page]: layoutPreview }));
                       setFocusedFigure(undefined);
                       resetPageTools();
                       editor.current?.focus({ preventScroll: true });
                     }}>采用重排结果</button>
                     <button type="button" onClick={() => resetPageTools()}>保留当前草稿</button>
                   </div>
                 </div>}
               </details>
               <textarea id="pdf-page-text" ref={editor} className="proof-text import-stage" lang="en" rows={12} value={current.text}
                 aria-describedby="pdf-page-note" readOnly={Boolean(busy) || Boolean(drawing)}
                onChange={(event) => update(page, { ...editDraftText(current, event.target.value), edited: true })} />
              <p id="pdf-page-note" className={'muted page-note ' + current.flag}>{current.note}</p>
              {current.ocrFailed && <p className="muted page-note review">此页 OCR 未识别出文字，可重试或手动补录。</p>}
              {current.ocrCandidate && <details key={page} className="ocr-candidate">
                <summary>查看 OCR 候选</summary>
                <label>OCR 候选正文 <textarea lang="en" rows={6} value={current.ocrCandidate.text} readOnly /></label>
                <p className="muted page-note">{ocrNote(current.ocrCandidate)}</p>
                <div className="row">
                  <button type="button" disabled={Boolean(busy)} onClick={() => {
                    const candidate = current.ocrCandidate;
                    if (!candidate) return;
                    editor.current?.focus({ preventScroll: true });
                    update(page, { ...editDraftText(current, candidate.text), flag: 'review',
                      note: ocrNote(candidate), ocrCandidate: undefined });
                  }}>采用 OCR 候选</button>
                  <button type="button" disabled={Boolean(busy)} onClick={() => {
                    editor.current?.focus({ preventScroll: true });
                    update(page, { ocrCandidate: undefined });
                  }}>保留校对稿</button>
                </div>
              </details>}
              {page > previewFirst && drafts[page - 1]?.text.trim() && current.text.trim() &&
                <label className="inline-label page-option">
                  <input type="checkbox" checked={joinsPrevious(current, drafts[page - 1])} disabled={Boolean(busy)}
                    onChange={(event) => update(page, { joinPrevious: event.target.checked })} />
                  将本页首段接到上一页末段
                </label>}
               {formulaNotice && <p role="status" className="page-note review">{formulaNotice}</p>}
               <ImportFormulas key={current.id} draft={current} document={pdf.document} page={page}
                 busy={Boolean(busy) || Boolean(drawing)} onChange={changeFormula} onCrop={startDrawing} onLocate={locateFigure}
                 onRemove={({ token, fallback }) => {
                   const text = current.text.replaceAll(token, () => fallback);
                   update(page, { ...editDraftText(current, text), edited: true, formulasEdited: true });
                 }} />
               <ImportFigures draft={current} document={pdf.document} page={page} busy={Boolean(busy) || Boolean(drawing)}
                active={focusedFigure} onLocate={locateFigure} onFocus={setFocusedFigure}
                onCrop={startDrawing} onChange={(figures) => update(page, { figures, figuresEdited: true })} />
            </> : <>
              <div className="row preview-heading"><h2>正文校对</h2></div>
              <p className="muted proof-empty">提取指定页范围后，可以逐页校对正文与插图。</p>
            </>}
          </div>
        </div>
      </form>}
    </> : <form className="paste-form" onSubmit={save}>
      <label>文章标题<input value={pastedTitle} onChange={(event) => setPastedTitle(event.target.value)} required maxLength={120} readOnly={Boolean(busy)} /></label>
      <label>来源（选填）<input value={pastedSource} onChange={(event) => setPastedSource(event.target.value)} maxLength={120} readOnly={Boolean(busy)} /></label>
      <label>英文正文<textarea rows={10} lang="en" placeholder="粘贴英文正文，以空行分段。" value={pastedText}
        onChange={(event) => setPastedText(event.target.value)} required maxLength={1000000} readOnly={Boolean(busy)} /></label>
      <div className="paste-actions">
        <button ref={saveButton} type="submit" className="primary" disabled={Boolean(busy)}
          aria-describedby={feedback.save?.error ? 'import-save-feedback' : undefined}>
          {busy === 'save' ? '正在保存…' : '保存并阅读'}
        </button>
        {notice('save')}
      </div>
    </form>}
  </section>;
}
