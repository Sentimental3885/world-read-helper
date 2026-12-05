import { cloneElement, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import type { ArticleFigure } from '../shared/contracts';
import { AiConsentDialog } from './AiConsentDialog';
import { ApiError, aiApi, api, articleApi, message, saveWord, type Article, type Definition, type Explanation,
  type Preferences, type ReviewMode, type Summary } from './api';
import { DifficultyBadge } from './DifficultyBadge';
import { PdfCrop } from './PdfCrop';
import { PdfView, useRemotePdf } from './PdfView';
import { TypographyPopover } from './ReadingSettings';
import { isTerm, isWord, readSelection, sameSelection, selectionBody, selectionContext, type Chosen } from './reader-selection';
import { readingAnchor, useReadingProgress } from './use-reading-progress';
import { afterMotion, afterOverlayExit, reduceMotion } from './motion';

type Highlight = { position: number; start: number; end: number };
type LayoutAnchor = { node: HTMLElement; top: number };
type ConsentIntent = { mode: ReviewMode; selection: Chosen };
type LeavingNote = { selection: Chosen; view: ReactElement<{ inert?: boolean; 'data-closing'?: boolean }> };

const splitPdfQuery = '(min-width: 1080px)';

function paragraphPiece(text: string, start: number, end: number, range?: Highlight, ai = false) {
  if (!range || range.start >= end || range.end <= start) return text.slice(start, end);
  const from = Math.max(start, range.start);
  const to = Math.min(end, range.end);
  const selected = text.slice(from, to);
  return <>{text.slice(start, from)}{ai ? <mark>{selected}</mark> : <span className="selected-text">{selected}</span>}
    {text.slice(to, end)}</>;
}

function keepPdfFocus(event: React.KeyboardEvent<HTMLDialogElement>) {
  if (event.key !== 'Tab') return;
  const items = event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), [tabindex="0"]');
  const first = items[0];
  const last = items[items.length - 1];
  const from = event.shiftKey ? first : last;
  if (document.activeElement !== from) return;
  event.preventDefault();
  (event.shiftKey ? last : first)?.focus();
}

type Props = {
  article: Article; initialPosition?: number; initialPage?: number; preferences: Preferences;
  savePreferences: (preferences: Preferences) => Promise<void>; notify: (text: string) => void;
};

export function Reader({ article, initialPosition, initialPage, preferences, savePreferences, notify }: Props) {
  const [current, setCurrent] = useState<Summary>(article);
  const [chosen, setChosen] = useState<Chosen>();
  const [lookup, setLookup] = useState<Chosen>();
  const [definition, setDefinition] = useState<Definition>();
  const [lookupState, setLookupState] = useState('');
  const [lookupFailed, setLookupFailed] = useState(false);
  const [leavingNote, setLeavingNote] = useState<LeavingNote>();
  const [saving, setSaving] = useState(false);
  const [savedSelection, setSavedSelection] = useState<Chosen>();
  const [saveError, setSaveError] = useState<{ selection: Chosen; text: string }>();
  const [originalOpen, setOriginalOpen] = useState(false);
  const [expandedOriginal, setExpandedOriginal] = useState(false);
  const [closingPdf, setClosingPdf] = useState(false);
  const [closingDock, setClosingDock] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [splitPdf, setSplitPdf] = useState(() => matchMedia(splitPdfQuery).matches);
  const [reviewMode, setReviewMode] = useState<ReviewMode>('syntax');
  const [reviewInput, setReviewInput] = useState<Chosen>();
  const [review, setReview] = useState<Explanation>();
  const [reviewState, setReviewState] = useState('');
  const [reviewRetry, setReviewRetry] = useState(false);
  const [reviewNeedsConfiguration, setReviewNeedsConfiguration] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [consentIntent, setConsentIntent] = useState<ConsentIntent>();
  const [highlight, setHighlight] = useState<Highlight>();
  const [page, setPage] = useState(initialPage ?? article.firstPage ?? 1);
  const [finishing, setFinishing] = useState(false);
  const [needsPdf, setNeedsPdf] = useState(false);
  const requestPdf = useCallback(() => setNeedsPdf(true), []);
  const sourcePdf = useRemotePdf(article.kind === 'pdf' && needsPdf ?
    '/api/articles/' + article.id + '/pdf' : undefined);
  const figuresBySlot = useMemo(() => {
    const slots = new Map<number, ArticleFigure[]>();
    for (const figure of article.figures) {
      const existing = slots.get(figure.slot);
      if (existing) existing.push(figure);
      else slots.set(figure.slot, [figure]);
    }
    return slots;
  }, [article.figures]);
  const bodyRef = useRef<HTMLDivElement>(null);
  const pdfDialog = useRef<HTMLDialogElement>(null);
  const pdfClose = useRef<HTMLButtonElement>(null);
  const pdfModalClose = useRef<HTMLButtonElement>(null);
  const pdfDock = useRef<HTMLElement>(null);
  const pdfExpand = useRef<HTMLButtonElement>(null);
  const pdfViewport = useRef<HTMLDivElement>(null);
  const pdfReadingScroll = useRef<number | undefined>(undefined);
  const returnToPreview = useRef(false);
  const zoomAnchor = useRef<{ x: number; y: number; zoom: number } | undefined>(undefined);
  const pdfTrigger = useRef<HTMLElement | null>(null);
  const restorePdfFocus = useRef(false);
  const noteHeading = useRef<HTMLHeadingElement>(null);
  const focusNote = useRef(false);
  const noteTrigger = useRef<HTMLElement | null>(null);
  const ready = useRef(false);
  const anchor = useRef<LayoutAnchor | null>(null);
  const lookupAbort = useRef<AbortController | undefined>(undefined);
  const pointerLookup = useRef<Chosen | undefined>(undefined);
  const reviewAbort = useRef<AbortController | undefined>(undefined);
  const chosenRef = useRef<Chosen | undefined>(undefined);
  const ignoreSelection = useRef(false);
  const readerStyle = { '--article-size': preferences.size + 'px', '--article-leading': preferences.leading } as CSSProperties;
  const firstPage = article.firstPage ?? 1;
  const lastPage = article.lastPage ?? 1;
  const [readingPage, setReadingPage] = useState(firstPage);
  const activeNote = reviewInput ?? lookup;
  const shownNote = activeNote ?? leavingNote?.selection;
  const inlineNote = !splitPdf || originalOpen || closingDock;
  const modalOriginal = originalOpen && (!splitPdf || expandedOriginal);
  const saved = Boolean(activeNote && sameSelection(savedSelection, activeNote));
  const pageIndex = useMemo(() => {
    const entries = new Map<number, number>();
    article.paragraphs.forEach((paragraph, position) => {
      if (paragraph.firstPage === null || paragraph.lastPage === null) return;
      for (let page = paragraph.firstPage; page <= paragraph.lastPage; page++) {
        if (!entries.has(page)) entries.set(page, position);
      }
    });
    return [...entries].map(([page, position]) => ({ page, position }));
  }, [article.paragraphs]);
  useReadingProgress(article, bodyRef, ready, (updated) => setCurrent((previous) => ({
    ...updated,
    progress: Math.max(previous.progress, updated.progress),
    completedOn: previous.completedOn ?? updated.completedOn,
  })), notify);

  useLayoutEffect(() => {
    const position = initialPosition ?? article.lastPosition;
    ready.current = false;
    if (initialPage && initialPage >= firstPage && initialPage <= lastPage && article.kind === 'pdf') {
      setNeedsPdf(true);
      setOriginalOpen(true);
    }
    const go = () => {
      if (position === null || (position === 0 && initialPosition === undefined)) window.scrollTo(0, 0);
      else {
        const target = bodyRef.current?.querySelector('[data-position="' + position + '"]');
        if (target) window.scrollBy(0, target.getBoundingClientRect().top - readingAnchor());
      }
    };
    go();
    const restoredScroll = window.scrollY;
    let active = true;
    const frame = requestAnimationFrame(() => { ready.current = true; });
    if (position && document.fonts.status === 'loading') {
      void document.fonts.ready.then(() => {
        if (active && Math.abs(window.scrollY - restoredScroll) < 2) go();
      });
    }
    return () => { active = false; cancelAnimationFrame(frame); ready.current = false; };
  }, [article, firstPage, initialPage, initialPosition, lastPage]);

  useLayoutEffect(() => {
    if (!anchor.current) return;
    const { node, top } = anchor.current;
    anchor.current = null;
    window.scrollBy(0, node.getBoundingClientRect().top - top);
  }, [preferences.size, preferences.leading, originalOpen, closingDock, splitPdf, shownNote]);

  useEffect(() => {
    const query = matchMedia(splitPdfQuery);
    const change = () => setSplitPdf(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);

  useLayoutEffect(() => {
    if (!modalOriginal && pdfDialog.current?.open) pdfDialog.current.close();
    if (originalOpen) {
      if (modalOriginal && !pdfDialog.current?.open) {
        pdfReadingScroll.current = window.scrollY;
        pdfDialog.current?.showModal();
      }
      const returning = returnToPreview.current && !modalOriginal;
      (returning ? pdfExpand.current ?? pdfClose.current : modalOriginal ? pdfModalClose.current : pdfClose.current)
        ?.focus({ preventScroll: true });
      if (returning) returnToPreview.current = false;
    } else if (restorePdfFocus.current) {
      restorePdfFocus.current = false;
      (pdfTrigger.current?.isConnected ? pdfTrigger.current : bodyRef.current)?.focus({ preventScroll: true });
    }
    if (pdfReadingScroll.current !== undefined) {
      window.scrollTo(0, pdfReadingScroll.current);
      if (!modalOriginal) pdfReadingScroll.current = undefined;
    }
  }, [originalOpen, modalOriginal]);

  useLayoutEffect(() => {
    const viewport = pdfViewport.current;
    const anchor = zoomAnchor.current;
    if (viewport && anchor) {
      const ratio = zoom / anchor.zoom;
      viewport.scrollTo(anchor.x * ratio - viewport.clientWidth / 2, anchor.y * ratio - viewport.clientHeight / 2);
    }
    zoomAnchor.current = undefined;
  }, [zoom]);

  useLayoutEffect(() => { if (modalOriginal) pdfViewport.current?.scrollTo(0, 0); }, [page, modalOriginal]);

  useLayoutEffect(() => {
    if (!leavingNote) return;
    const note = noteHeading.current?.closest('.reader-annotation') ?? null;
    afterMotion(note, () => setLeavingNote((value) => value === leavingNote ? undefined : value));
  }, [leavingNote]);

  useLayoutEffect(() => {
    if (!closingDock) return;
    let active = true;
    afterMotion(pdfDock.current, () => {
      if (!active) return;
      pinLayout();
      setClosingDock(false);
    });
    return () => { active = false; };
  }, [closingDock]);

  useLayoutEffect(() => {
    const heading = noteHeading.current;
    const paragraph = heading?.closest<HTMLElement>('.annotated-paragraph');
    const selected = paragraph?.querySelector('.selected-text, mark');
    if (!heading || !paragraph || !selected) return;
    function alignConnector() {
      if (!paragraph || !selected) return;
      const line = selected.getClientRects()[0];
      if (line) paragraph.style.setProperty('--note-top', Math.max(0, line.top + line.height / 2 - paragraph.getBoundingClientRect().top - 17) + 'px');
    }
    alignConnector();
    const observer = new ResizeObserver(alignConnector);
    observer.observe(paragraph);
    if (!focusNote.current) return () => observer.disconnect();
    focusNote.current = false;
    heading.focus({ preventScroll: true });
    const rect = heading.getBoundingClientRect();
    const toolbarBottom = document.querySelector('.reader-controls')?.getBoundingClientRect().bottom ?? 0;
    if (rect.top < toolbarBottom + 8 || rect.bottom > innerHeight - 64) {
      window.scrollBy(0, rect.top - Math.max(readingAnchor(), toolbarBottom + 12));
    }
    return () => observer.disconnect();
  }, [activeNote, reviewInput, reviewMode, reviewBusy, highlight, inlineNote, preferences.size, preferences.leading]);

  useEffect(() => {
    if (article.kind !== 'pdf') return;
    const body = bodyRef.current;
    if (!body) return;
    const markers = Array.from(body.querySelectorAll<HTMLElement>('[data-source-page]')).reverse();
    let frame = 0;
    const track = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const marker = markers.find((item) => item.getBoundingClientRect().top <= readingAnchor() + 2);
        setReadingPage(marker ? Number(marker.dataset.sourcePage) : firstPage);
      });
    };
    track();
    window.addEventListener('scroll', track, { passive: true });
    window.addEventListener('resize', track);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', track);
      window.removeEventListener('resize', track);
    };
  }, [article.kind, firstPage, pageIndex]);

  useEffect(() => () => {
    lookupAbort.current?.abort();
    reviewAbort.current?.abort();
  }, []);

  function pinLayout() {
    const node = [...(bodyRef.current?.querySelectorAll<HTMLElement>('[data-position]') ?? [])].find((item) => {
      const rect = item.getBoundingClientRect();
      return rect.bottom >= 96 && rect.top < window.innerHeight;
    });
    if (node) anchor.current = { node, top: node.getBoundingClientRect().top };
  }

  function remember() {
    if (!bodyRef.current) return null;
    const selection = readSelection(bodyRef.current, article.id);
    if (selection) {
      chosenRef.current = selection;
      setChosen(selection);
    }
    return selection;
  }

  function showDefinition(selection: Chosen) {
    lookupAbort.current?.abort();
    pointerLookup.current = selection;
    setLookup(selection);
    setDefinition(undefined);
    setLookupFailed(false);
    if (!isWord(selection.text)) {
      setLookupState(isTerm(selection.text) ? '短语可收藏，也可查看语境释义。' : '可查看整句的结构和参考译文。');
      return;
    }
    const controller = new AbortController();
    lookupAbort.current = controller;
    setLookupState('正在查询本地词典…');
    void api<Definition>('/dictionary?term=' + encodeURIComponent(selection.text), { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        setDefinition(result);
        setLookupState(result.definition ? '' : '本地词典未收录这个词。');
      })
      .catch((error) => {
        if (!controller.signal.aborted) { setLookupState(message(error)); setLookupFailed(true); }
      });
  }

  function selectForLookup(selection: Chosen, trigger?: HTMLElement) {
    setLeavingNote(undefined);
    reviewAbort.current?.abort();
    setReviewInput(undefined);
    setHighlight(undefined);
    if (trigger) {
      noteTrigger.current = trigger;
      focusNote.current = true;
    }
    showDefinition(selection);
  }

  useEffect(() => {
    if (!bodyRef.current) return;
    let timer = 0;
    const changed = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (ignoreSelection.current) return;
        const next = remember();
        if (next && !sameSelection(pointerLookup.current, next) &&
          window.matchMedia('(pointer: coarse)').matches) selectForLookup(next);
      }, 250);
    };
    document.addEventListener('selectionchange', changed);
    return () => { document.removeEventListener('selectionchange', changed); clearTimeout(timer); };
  }, [article.id]);

  function chooseFromBody(event: React.PointerEvent) {
    if (!(event.target as Element).closest('[data-text-offset]')) return;
    const selection = remember();
    if (selection && !sameSelection(pointerLookup.current, selection)) selectForLookup(selection);
  }

  function closeLookup(animate = true) {
    lookupAbort.current?.abort();
    if (document.activeElement?.closest('.reader-annotation')) {
      const paragraph = bodyRef.current?.querySelector<HTMLElement>('[data-position="' + activeNote?.position + '"]');
      const target = noteTrigger.current?.isConnected ? noteTrigger.current : paragraph ?? bodyRef.current;
      target?.focus({ preventScroll: true });
      const selected = paragraph?.querySelector('.selected-text, mark');
      const limit = document.querySelector('.reader-controls')?.getBoundingClientRect().bottom ?? 0;
      if (selected && selected.getBoundingClientRect().top < limit) {
        window.scrollBy(0, selected.getBoundingClientRect().top - readingAnchor());
      }
    }
    if (animate && activeNote && !reduceMotion()) setLeavingNote({ selection: activeNote, view: annotation(activeNote) });
    setLookup(undefined);
    pointerLookup.current = undefined;
    noteTrigger.current = null;
    ignoreSelection.current = true;
  }

  function closeReview() {
    reviewAbort.current?.abort();
    setReviewInput(undefined);
    setHighlight(undefined);
    if (lookup) focusNote.current = true;
    else closeLookup();
  }

  async function addWord() {
    if (!activeNote || saving || saved) return;
    setSaving(true);
    setSaveError(undefined);
    try {
      await saveWord(selectionBody(activeNote));
      setSavedSelection(activeNote);
    } catch (error) { setSaveError({ selection: activeNote, text: message(error) }); }
    finally { setSaving(false); }
  }

  function openOriginal(sourcePage: number, trigger: HTMLElement) {
    setPage(sourcePage);
    requestPdf();
    if (originalOpen) {
      (modalOriginal ? pdfModalClose.current : pdfClose.current)?.focus({ preventScroll: true });
      return;
    }
    pinLayout();
    setZoom(100);
    setClosingDock(false);
    pdfTrigger.current = trigger;
    setOriginalOpen(true);
  }

  function closeOriginal() {
    if (!modalOriginal) pinLayout();
    if (splitPdf && !modalOriginal && !reduceMotion()) setClosingDock(true);
    closeModal();
    restorePdfFocus.current = true;
    setExpandedOriginal(false);
    setOriginalOpen(false);
  }

  function closePdfView() {
    if (splitPdf && expandedOriginal) {
      closeModal();
      returnToPreview.current = true;
      setExpandedOriginal(false);
    } else closeOriginal();
  }

  function closeModal() {
    const dialog = pdfDialog.current;
    if (!dialog?.open) return;
    dialog.close();
    setClosingPdf(true);
    afterOverlayExit(dialog, () => setClosingPdf(false));
  }

  function changeZoom(next: number) {
    const value = Math.max(50, Math.min(300, next));
    if (value === zoom) return;
    const viewport = pdfViewport.current;
    if (viewport) zoomAnchor.current = {
      x: viewport.scrollLeft + viewport.clientWidth / 2,
      y: viewport.scrollTop + viewport.clientHeight / 2,
      zoom,
    };
    setZoom(value);
  }

  function figuresAt(slot: number) {
    return figuresBySlot.get(slot)?.map((figure, index) => {
      const label = '查看插图原页，第 ' + figure.page + ' 页';
      return <figure className="article-figure" key={index}>
        <button type="button" aria-label={label} onClick={(event) => openOriginal(figure.page, event.currentTarget)}>
          <PdfCrop document={sourcePdf?.document} page={figure.page} rect={figure.rect}
            label={figure.caption || '外刊插图，第 ' + figure.page + ' 页'} error={sourcePdf?.error} onNeeded={requestPdf}
            aspectRatio={figure.aspectRatio} />
        </button>
        {figure.caption && <figcaption>{figure.caption}</figcaption>}
      </figure>;
    });
  }

  async function explain(mode: ReviewMode, selection: Chosen) {
    reviewAbort.current?.abort();
    const controller = new AbortController();
    reviewAbort.current = controller;
    if (lookup && !sameSelection(lookup, selection)) closeLookup(false);
    setLeavingNote(undefined);
    focusNote.current = true;
    setHighlight(undefined);
    setReviewMode(mode);
    setReviewInput(selection);
    setReview(undefined);
    setReviewRetry(false);
    setReviewNeedsConfiguration(false);
    setReviewBusy(true);
    setReviewState('正在生成解释…');
    try {
      const value = await aiApi.explain({ ...selectionBody(selection), mode }, controller.signal);
      if (controller.signal.aborted) return;
      setReview(value);
      setReviewState('');
    } catch (error) {
      if (!controller.signal.aborted) {
        setReviewState(message(error));
        if (error instanceof ApiError && error.code === 'AI_CONSENT_REQUIRED') {
          setReviewRetry(true);
          setConsentIntent({ mode, selection });
        } else {
          const missing = error instanceof ApiError && error.code === 'AI_UNCONFIGURED';
          setReviewNeedsConfiguration(missing);
          setReviewRetry(!missing);
        }
      }
    } finally {
      if (!controller.signal.aborted) setReviewBusy(false);
    }
  }

  function keyboard(event: React.KeyboardEvent) {
    if (consentIntent && document.querySelector('dialog[open]')) return;
    if (event.key === 'Escape') {
      if (originalOpen && !modalOriginal) closeOriginal();
      else if (!originalOpen && reviewInput) closeReview();
      else if (!originalOpen && lookup) closeLookup();
    }
    if (event.altKey && event.key.toLowerCase() === 'l' && !originalOpen) {
      event.preventDefault();
      const selection = remember() ?? chosenRef.current;
      if (selection) selectForLookup(selection, document.activeElement instanceof HTMLElement ?
        document.activeElement.closest<HTMLElement>('#article-body') ?? bodyRef.current ?? undefined : undefined);
    }
  }

  async function finish() {
    if (finishing || current.completedOn) return;
    setFinishing(true);
    try {
      const result = await articleApi.finish(article.id);
      setCurrent((previous) => ({ ...previous, completedOn: result.completedOn, progress: 100 }));
      notify('已打卡 · ' + result.completedOn);
    } catch (error) { notify(message(error)); }
    finally { setFinishing(false); }
  }

  function jumpToPage(sourcePage: number) {
    const marker = bodyRef.current?.querySelector<HTMLElement>('[data-source-page="' + sourcePage + '"]');
    if (!marker) return;
    marker.focus({ preventScroll: true });
    window.scrollBy(0, marker.getBoundingClientRect().top - readingAnchor());
    if (!reduceMotion()) {
      const tokens = getComputedStyle(document.documentElement);
      marker.animate([{ backgroundColor: tokens.getPropertyValue('--wash').trim() }, { backgroundColor: 'transparent' }], {
        duration: parseFloat(tokens.getPropertyValue('--motion-moderate')),
      });
    }
    setReadingPage(sourcePage);
  }

  const pdfPanel = (modal: boolean) => <aside className="reader-side original" ref={modal ? undefined : pdfDock}
    data-closing={!modal && closingDock || undefined} inert={!modal && closingDock}
    aria-labelledby={modal ? 'reader-pdf-title' : 'reader-dock-title'}>
    <div className="row side-heading">
      <h2 id={modal ? 'reader-pdf-title' : 'reader-dock-title'}>PDF 原版</h2>
      <button ref={modal ? pdfModalClose : pdfClose} onClick={closePdfView}
        aria-label={modal && splitPdf ? '关闭原页大图' : '关闭 PDF 原版'}>×</button>
    </div>
    <div className="row side-pages">
      <button aria-label="上一页" disabled={page <= firstPage} onClick={() => setPage(page - 1)}>‹</button>
      <span aria-live="polite">原件第 {page} 页</span>
      <button aria-label="下一页" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>›</button>
    </div>
    {modal ? <>
      <div className="pdf-zoom" role="group" aria-label="原页缩放">
        <button type="button" aria-label="缩小" aria-disabled={zoom <= 50} onClick={() => changeZoom(zoom - 25)}>−</button>
        <output aria-live="polite">{zoom}%</output>
        <button type="button" aria-label="放大" aria-disabled={zoom >= 300} onClick={() => changeZoom(zoom + 25)}>＋</button>
        <button type="button" onClick={() => changeZoom(100)}>适应宽度</button>
      </div>
      <div className="pdf-zoom-viewport" ref={pdfViewport} tabIndex={0} role="region"
        aria-label={'PDF 原页预览，第 ' + page + ' 页'} style={{ '--pdf-zoom': zoom + '%' } as CSSProperties}>
        <PdfView document={sourcePdf?.document} error={sourcePdf?.error} page={page} maxSide={splitPdf ? 3200 : 2400} />
      </div>
    </> : <div className="pdf-dock-preview">
      <PdfView document={sourcePdf?.document} error={sourcePdf?.error} page={page} />
      {sourcePdf?.document && <button className="pdf-expand" ref={pdfExpand} type="button" onClick={() => {
        setZoom(100);
        setExpandedOriginal(true);
      }}>
        <span>查看原页大图</span>
      </button>}
    </div>}
  </aside>;

  function annotation(selection: Chosen) {
    const { sentence, sentenceEnd, source } = selectionContext(article.paragraphs[selection.position], selection);
    const displayText = selection.text.length > 110 ? selection.text.slice(0, 110) + '…' : selection.text;
    const savedError = saveError && sameSelection(saveError.selection, selection) ? saveError.text : '';
    const originalSentence = (reviewInput && review?.sentence) || sentence;
    const sentenceStart = sentence && sentenceEnd !== undefined ? sentenceEnd - sentence.length : undefined;
    const originalQuote = originalSentence === sentence && sentenceStart !== undefined && sentenceEnd !== undefined
      ? paragraphPiece(article.paragraphs[selection.position].text, sentenceStart, sentenceEnd, selection, true)
      : originalSentence;
    return <aside key={selection.position + ':' + selection.start + ':' + selection.end}
      className={'reader-annotation ' + (reviewInput ? 'ai' : 'lookup')} lang="zh-CN"
      aria-label={reviewInput ? 'AI 解释' : '划词释义'}>
      <div className="row note-label">
        <span>{reviewInput ? reviewMode === 'context' ? 'AI 语境释义' : '长难句解析' : '页边批注'}</span>
        <button onClick={() => { if (reviewInput) closeReview(); else closeLookup(); }}
          aria-label={reviewInput ? '关闭 AI 解释' : '关闭释义'}>×</button>
      </div>
      <h2 id="reader-note-heading" ref={noteHeading} tabIndex={-1} lang="en"><strong>{displayText}</strong></h2>
      {reviewInput ? <>
        <p className="motion-status" role={reviewState && !reviewBusy ? 'alert' : 'status'} hidden={!reviewState}>{reviewState}</p>
        {reviewState && !reviewBusy && reviewRetry && <button className="retry" onClick={() => void explain(reviewMode, reviewInput)}>重试</button>}
        {reviewNeedsConfiguration && <a className="button" href="#settings?section=ai">前往 AI 接入设置</a>}
        {review && <div className="motion-result">
          {review.cached && <p className="muted">来自本机缓存</p>}
          {review.mode === 'context' ? <><h3>{review.meaning}</h3><p>{review.usage}</p></> :
            <><p><strong>句子主干</strong> {review.core}</p><p><strong>参考译文</strong> {review.translation}</p></>}
          <div className="review-parts">
            {review.parts.map((part, index) => <button key={index} aria-pressed={highlight?.start === part.start && highlight?.end === part.end} onClick={() => {
              setHighlight({ position: selection.position, start: part.start, end: part.end });
              const paragraph = bodyRef.current?.querySelector('[data-position="' + selection.position + '"]');
              if (paragraph) window.scrollBy(0, paragraph.getBoundingClientRect().top - readingAnchor());
            }}>
              <strong>{part.label}</strong><span lang="en">{part.quote}</span><span>{part.explanation}</span>
            </button>)}
          </div>
        </div>}
      </> : <>
        <div aria-live="polite">
          {lookupState && <p>{lookupState}</p>}
          {definition && definition.head !== definition.term && <p className="muted">词典词头 <strong lang="en">{definition.head}</strong></p>}
          {definition?.definition && <p className="definition motion-result">{definition.definition}</p>}
          {definition?.inflectedDefinition && <p className="definition muted">{definition.term} · {definition.inflectedDefinition}</p>}
        </div>
        {lookupFailed && <button onClick={() => showDefinition(selection)}>重试查词</button>}
      </>}
      {originalSentence && <div className="note-sentence">
        <span>英文原句</span>
        <blockquote lang="en">{originalQuote}</blockquote>
      </div>}
      {source && <div className="row note-source">
        <span>原版出处</span>
        {Array.from(new Set(source)).map((sourcePage) => <button key={sourcePage}
          onClick={(event) => openOriginal(sourcePage, event.currentTarget)}>核对 PDF 第 {sourcePage} 页</button>)}
        {source[1] > source[0] + 1 && <span>所选段落跨原版第 {source[0]}–{source[1]} 页</span>}
      </div>}
      <div className="row note-actions">
        {isTerm(selection.text) && <button data-confirmed={saved || undefined} aria-disabled={saving || saved} onClick={() => void addWord()}>
          {saved ? '已收藏' : saving ? '正在收藏…' : '收藏到生词本'}
        </button>}
        {!reviewInput && <>
          {isTerm(selection.text) && <button onClick={() => void explain('context', selection)}>解释这句里的意思</button>}
          <button onClick={() => void explain('syntax', selection)}>解析这个句子</button>
        </>}
        <button className="quiet" onClick={() => { setReviewInput(undefined); setHighlight(undefined); reviewAbort.current?.abort(); closeLookup(); }}>
          继续阅读
        </button>
      </div>
      <span className="screen-reader-only" role="status">{saved ? '已收藏到生词本。' : ''}</span>
      {savedError && <p className="note-error" role="alert">{savedError}</p>}
    </aside>;
  }

  return <section className="reader-page" onKeyDown={keyboard}>
    <div className="reader-controls">
    <div className="row toolbar">
      <a href="#shelf">返回书架</a>
      <span className="muted grow">阅读进度 {current.progress}%</span>
      {article.kind === 'pdf' && <button aria-label="查看 PDF 原版" onClick={(event) => openOriginal(readingPage, event.currentTarget)}>PDF 原版</button>}
      <TypographyPopover preferences={preferences} onChange={(next) => {
        if (next.size !== preferences.size || next.leading !== preferences.leading) pinLayout();
        return savePreferences(next);
      }} />
    </div>
    </div>
    <div className={'reader-layout' + (splitPdf && (originalOpen || closingDock) ? ' with-side' : '') +
      (shownNote && !inlineNote ? ' with-annotation' : '')} style={readerStyle}>
      <article className="reading">
        <h1 lang="en" data-long-title={article.title.length > 90 || undefined}>{article.title}</h1>
        <div className="metadata">
          {article.source && <span>{article.source}</span>}
          <DifficultyBadge difficulty={article.difficulty} disclose />
          {article.kind === 'pdf' && <span className="muted">PDF 第 {firstPage}{lastPage === firstPage ? '' : '–' + lastPage} 页</span>}
        </div>
        {pageIndex.length > 0 && <div className="reader-index-slot"><nav className="reader-index" aria-label="原版页码索引">
          <span>页码索引</span>
          {pageIndex.map(({ page: sourcePage }) => <button key={sourcePage}
            aria-label={'跳到正文原版第 ' + sourcePage + ' 页'} aria-current={sourcePage === readingPage ? 'location' : undefined}
            onClick={() => jumpToPage(sourcePage)}>{sourcePage}</button>)}
        </nav></div>}
        <div className="row selection-tools">
          <span className="muted grow">划选英文查词，也可按 Alt+L。</span>
          {chosen && <>
            <button onClick={(event) => { const choice = remember() ?? chosenRef.current; if (choice) selectForLookup(choice, event.currentTarget); }}>查所选内容</button>
            <button onClick={(event) => {
              const choice = remember() ?? chosenRef.current;
              if (choice) { noteTrigger.current = event.currentTarget; void explain('syntax', choice); }
            }}>解析所选句</button>
          </>}
        </div>
        <div ref={bodyRef} id="article-body" lang="en" tabIndex={0}
          onPointerDown={(event) => {
            if ((event.target as Element).closest('[data-text-offset]')) {
              ignoreSelection.current = false;
              pointerLookup.current = undefined;
            }
          }}
          onPointerUp={chooseFromBody} onKeyUp={(event) => { if (event.shiftKey) remember(); }}>
          {figuresAt(0)}
          {article.paragraphs.map((paragraph, index) => {
            const note = shownNote?.position === index ? shownNote : undefined;
            const selected = activeNote?.position === index ? activeNote : undefined;
            const part = highlight?.position === index ? highlight : undefined;
            const range = part ?? selected;
            const breakAt = note && inlineNote ?
              selectionContext(paragraph, note).sentenceEnd ?? paragraph.text.length : paragraph.text.length;
            const pages = pageIndex.filter((entry) => entry.position === index);
            return <div className="paragraph-wrap" key={index}>
              {pages.length > 0 && <div className="page-links" lang="zh-CN">
                {pages.map(({ page: sourcePage }) => <button key={sourcePage} data-source-page={sourcePage}
                  className="page-link" onClick={(event) => openOriginal(sourcePage, event.currentTarget)}>原版第 {sourcePage} 页</button>)}
              </div>}
              <div className={'annotated-paragraph' + (note ? ' has-note' : '')} data-position={index} tabIndex={-1}>
                <p data-text-offset={0}>{paragraphPiece(paragraph.text, 0, breakAt, range, Boolean(part))}</p>
                {selected ? annotation(selected) : note && leavingNote ?
                  cloneElement(leavingNote.view, { inert: true, 'data-closing': true }) : null}
                {breakAt < paragraph.text.length &&
                  <p className="paragraph-continuation" data-text-offset={breakAt}>
                    {paragraphPiece(paragraph.text, breakAt, paragraph.text.length, range, Boolean(part))}
                  </p>}
              </div>
              {figuresAt(index + 1)}
            </div>;
          })}
        </div>
        <div className="row article-end">
          {current.completedOn && <a href={'#calendar?day=' + current.completedOn}>查看 {current.completedOn} 的打卡</a>}
          <button className="primary" data-confirmed={Boolean(current.completedOn) || undefined}
            aria-disabled={finishing || Boolean(current.completedOn)} onClick={() => void finish()}>
            {current.completedOn ? '已读完并打卡' : finishing ? '正在打卡…' : '读完并打卡'}
          </button>
        </div>
      </article>
      {splitPdf && (originalOpen && !modalOriginal || closingDock) && pdfPanel(false)}
    </div>
    {article.kind === 'pdf' && <dialog ref={pdfDialog} className={'reader-pdf-dialog' + (splitPdf ? ' expanded-pdf' : '')}
      aria-labelledby="reader-pdf-title" onKeyDown={keepPdfFocus}
      onCancel={(event) => { event.preventDefault(); closePdfView(); }}>{(modalOriginal || closingPdf) && pdfPanel(true)}</dialog>}
    {consentIntent && <AiConsentDialog onClose={() => setConsentIntent(undefined)}
      onContinue={() => { void explain(consentIntent.mode, consentIntent.selection); }} />}
  </section>;
}
