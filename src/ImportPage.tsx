import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist';
import { api, articleUrl, message, type Paragraph } from './api';
import { PdfView } from './PdfView';
import type { PageDraft } from './pdf-layout';

const maxBytes = 25 * 1024 * 1024;
const maxPages = 50;
const maxOcrPages = 10;
type OpenPdf = { document: PDFDocumentProxy; file: File; fileName: string };
type DraftPage = PageDraft & { checked: boolean; joinPrevious?: boolean };

function paragraphsFrom(text: string, page: number | null): Paragraph[] {
  return text.trim().split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean)
    .map((part) => ({ text: part, firstPage: page, lastPage: page, pageStarts: [] }));
}

function joinsPrevious(draft: DraftPage, previous?: DraftPage) {
  if (!previous?.text.trim() || !draft.text.trim()) return false;
  if (draft.joinPrevious !== undefined) return draft.joinPrevious;
  return previous.flag === 'ok' && draft.flag === 'ok' &&
    /[a-zA-Z,)—]$/.test(previous.text.trimEnd()) && /^[a-z]/.test(draft.text.trimStart());
}

function pdfParagraphs(drafts: Record<number, DraftPage>, first: number, last: number) {
  const paragraphs: Paragraph[] = [];
  for (let page = first; page <= last; page++) {
    const draft = drafts[page];
    if (!draft) continue;
    const parts = paragraphsFrom(draft.text, page);
    const previous = paragraphs.at(-1);
    if (previous && parts.length && previous.lastPage === page - 1 && joinsPrevious(draft, drafts[page - 1])) {
      const continuation = parts.shift()!;
      previous.pageStarts.push(previous.text.length + 1);
      previous.text += ' ' + continuation.text;
      previous.lastPage = page;
    }
    paragraphs.push(...parts);
  }
  return paragraphs;
}

function fileData(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('原 PDF 读取失败，请重新选择文件。'));
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.readAsDataURL(file);
  });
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
  const [busy, setBusy] = useState('');
  const [activity, setActivity] = useState('');
  const [feedback, setFeedback] = useState('');
  const [dragging, setDragging] = useState(false);
  const loadingTask = useRef<PDFDocumentLoadingTask | undefined>(undefined);
  const operation = useRef<AbortController | undefined>(undefined);
  const fileInput = useRef<HTMLInputElement>(null);
  const requestId = useRef(crypto.randomUUID());
  const mounted = useRef(true);
  const current = drafts[page];
  const selectedOcrPages = Object.keys(drafts).map(Number).filter((number) => drafts[number].checked);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      operation.current?.abort();
      void loadingTask.current?.destroy().catch(() => {});
    };
  }, []);

  async function open(file: File) {
    if (busy) return;
    setFeedback('');
    if (file.size > maxBytes) {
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
      if (document.numPages > maxPages) throw new Error('这个 PDF 超过 50 页，请先分割文件或粘贴正文。');
      const metadata = await document.getMetadata().catch(() => null);
      if (!mounted.current) { await task.destroy(); return; }
      const fileName = file.name.replace(/\.pdf$/i, '');
      const info = metadata?.info as { Title?: unknown; Author?: unknown } | undefined;
      const metadataTitle = typeof info?.Title === 'string' ? info.Title.trim() : '';
      const author = typeof info?.Author === 'string' ? info.Author.trim() : '';
      const old = loadingTask.current;
      loadingTask.current = task;
      setPdf({ document, file, fileName });
      setTitle((metadataTitle || fileName).slice(0, 120));
      setSource(author.slice(0, 120));
      setFirst(1);
      setLast(document.numPages);
      setPage(1);
      setDrafts({});
      setRange({ first: 0, last: 0 });
      setTab('original');
      void old?.destroy().catch(() => {});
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
    setFeedback('');
    try {
      const { extractPages } = await import('./pdf');
      const results = await extractPages(pdf.document, first, last, (number) =>
        setActivity('正在提取第 ' + number + ' 页，共 ' + (last - first + 1) + ' 页。'), controller.signal);
      setDrafts(Object.fromEntries(results.map((result, index) => {
        const number = first + index;
        return [number, drafts[number] ?? { ...result, checked: result.flag === 'scan' }];
      })));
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

  async function ocr() {
    if (!pdf || busy) return;
    if (!selectedOcrPages.length || selectedOcrPages.length > maxOcrPages) {
      setFeedback('请勾选 1 至 10 页进行 OCR，可逐页勾选或缩小提取范围。');
      return;
    }
    const controller = new AbortController();
    operation.current = controller;
    setBusy('ocr');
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
          update(number, { flag: 'review', note: '此页 OCR 未识别出文字，可重试或手动补录。' });
        } else {
          update(number, { text: result.text, checked: false, flag: 'review',
            note: 'OCR 识别完成，置信度 ' + Math.round(result.confidence) + '%，请校对。' });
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
    const paragraphs = fromPdf ? pdfParagraphs(drafts, first, last) : paragraphsFrom(pastedText, null);
    if (!paragraphs.length) { setFeedback('正文为空，请校对、运行 OCR 或粘贴英文。'); return; }
    if (fromPdf) {
      const blanks = Object.values(drafts).filter((draft) => !draft.text.trim()).length;
      if (blanks && !window.confirm('有 ' + blanks + ' 页没有正文，保存时会跳过其重排内容。继续保存？')) return;
    }
    setBusy('save');
    setFeedback('');
    setActivity('正在保存文章和原 PDF…');
    try {
      const result = await api<{ id: string; reused: boolean }>('/articles', {
        method: 'POST',
        body: {
          title: fromPdf ? title : pastedTitle,
          source: fromPdf ? source : pastedSource,
          paragraphs, requestId: requestId.current,
          pdf: fromPdf ? { first, last, total: fromPdf.document.numPages, data: await fileData(fromPdf.file) } : undefined,
        },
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
      <button type="button" disabled={Boolean(busy)} aria-pressed={mode === 'text'} onClick={() => { setMode('text'); setFeedback(''); }}>粘贴正文</button>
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
            <button type="button" aria-label="上一页" disabled={page <= previewFirst} onClick={() => setPage(page - 1)}>‹</button>
            <label>原件第 <select value={page} onChange={(event) => setPage(Number(event.target.value))}>
              {Array.from({ length: previewLast - previewFirst + 1 }, (_, index) => index + previewFirst)
                .map((number) => <option key={number}>{number}</option>)}
            </select> 页</label>
            <button type="button" aria-label="下一页" disabled={page >= previewLast} onClick={() => setPage(page + 1)}>›</button>
          </div>
          {range.first > 0 && <button type="button" disabled={Boolean(busy)} onClick={() => void ocr()}>识别已勾选页（{selectedOcrPages.length}）</button>}
        </div>
        <div className="segmented mobile-tabs" aria-label="校对视图">
          <button type="button" aria-pressed={tab === 'original'} onClick={() => setTab('original')}>原页</button>
          <button type="button" aria-pressed={tab === 'text'} onClick={() => setTab('text')}>正文</button>
        </div>
        <div className={'preview-grid show-' + tab}>
          <div className="original-preview"><PdfView document={pdf.document} page={page} /></div>
          <div className="text-preview">
            {current ? <>
              <label>第 {page} 页正文 <textarea lang="en" rows={17} value={current.text} readOnly={Boolean(busy)}
                onChange={(event) => update(page, { text: event.target.value })} /></label>
              <p className={'muted page-note ' + current.flag}>{current.note}</p>
              {page > previewFirst && drafts[page - 1]?.text.trim() && current.text.trim() &&
                <label className="inline-label page-option">
                  <input type="checkbox" checked={joinsPrevious(current, drafts[page - 1])} disabled={Boolean(busy)}
                    onChange={(event) => update(page, { joinPrevious: event.target.checked })} />
                  将本页首段接到上一页末段
                </label>}
              <label className="inline-label"><input type="checkbox" checked={current.checked} disabled={Boolean(busy)}
                onChange={(event) => update(page, { checked: event.target.checked })} /> 对此页运行英文 OCR</label>
            </> : <p className="muted">选择页范围并点击「提取正文」，即可在此校对原文。</p>}
          </div>
        </div>
        <button className="primary" type="submit" disabled={Boolean(busy) || !current || range.first !== first || range.last !== last}>保存并阅读</button>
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
