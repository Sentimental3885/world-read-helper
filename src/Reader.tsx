import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { ArticleFigure } from '../shared/contracts';
import { AiConsentDialog } from './AiConsentDialog';
import { ApiError, aiApi, api, articleApi, message, saveWord, type Article, type Definition, type Explanation,
  type Preferences, type ReviewMode, type Summary } from './api';
import { DifficultyBadge } from './DifficultyBadge';
import { PdfCrop } from './PdfCrop';
import { PdfView, useRemotePdf } from './PdfView';
import { isTerm, isWord, readSelection, selectionBody, type Chosen } from './reader-selection';
import { readingAnchor, useReadingProgress } from './use-reading-progress';

type Highlight = { position: number; start: number; end: number };
type LayoutAnchor = { node: HTMLElement; top: number };
type ConsentIntent = 'manage' | { mode: ReviewMode; selection: Chosen };

function lookupPosition(selection: Chosen, body: HTMLElement | null) {
  const width = 365;
  const margin = 14;
  const maxHeight = Math.min(innerHeight * 0.47, 310);
  const verticalLimit = innerHeight - maxHeight - margin;
  const clampY = (y: number) => Math.max(margin, Math.min(y, verticalLimit));
  const text = body?.getBoundingClientRect();
  if (text && innerWidth - text.right > width + margin * 2) {
    return { x: text.right + margin, y: clampY(selection.y) };
  }
  if (text && text.left > width + margin * 2) {
    return { x: text.left - width - margin, y: clampY(selection.y) };
  }
  const y = selection.y + 12 <= verticalLimit ? selection.y + 12 : selection.y - maxHeight - 16;
  return { x: Math.max(margin, Math.min(selection.x, innerWidth - width - margin)), y: clampY(y) };
}

type Props = {
  article: Article; initialPosition?: number; initialPage?: number; preferences: Preferences;
  savePreferences: (preferences: Preferences) => void; notify: (text: string) => void;
};

export function Reader({ article, initialPosition, initialPage, preferences, savePreferences, notify }: Props) {
  const [current, setCurrent] = useState<Summary>(article);
  const [settings, setSettings] = useState(false);
  const [chosen, setChosen] = useState<Chosen>();
  const [lookup, setLookup] = useState<Chosen>();
  const [definition, setDefinition] = useState<Definition>();
  const [lookupState, setLookupState] = useState('');
  const [lookupFailed, setLookupFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedSelection, setSavedSelection] = useState<Chosen>();
  const [side, setSide] = useState<'ai' | 'original'>();
  const [reviewMode, setReviewMode] = useState<ReviewMode>('syntax');
  const [reviewInput, setReviewInput] = useState<Chosen>();
  const [review, setReview] = useState<Explanation>();
  const [reviewState, setReviewState] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [consentIntent, setConsentIntent] = useState<ConsentIntent>();
  const [highlight, setHighlight] = useState<Highlight>();
  const [page, setPage] = useState(initialPage ?? article.firstPage ?? 1);
  const [finishing, setFinishing] = useState(false);
  const [needsPdf, setNeedsPdf] = useState(false);
  const requestPdf = useCallback(() => setNeedsPdf(true), []);
  const sourcePdf = useRemotePdf(article.kind === 'pdf' && (needsPdf || side === 'original') ?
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
  const sideRef = useRef<HTMLElement>(null);
  const openedBy = useRef<HTMLElement | null>(null);
  const ready = useRef(false);
  const anchor = useRef<LayoutAnchor | null>(null);
  const lookupAbort = useRef<AbortController | undefined>(undefined);
  const reviewAbort = useRef<AbortController | undefined>(undefined);
  const chosenRef = useRef<Chosen | undefined>(undefined);
  const ignoreSelection = useRef(false);
  const isGuide = article.kind === 'guide';
  const readerStyle = { '--article-size': preferences.size + 'px', '--article-leading': preferences.leading } as CSSProperties;
  const firstPage = article.firstPage ?? 1;
  const lastPage = article.lastPage ?? 1;
  const saved = Boolean(lookup && savedSelection === lookup);
  useReadingProgress(article, bodyRef, ready, (updated) => setCurrent((previous) => ({
    ...updated,
    progress: Math.max(previous.progress, updated.progress),
    completedOn: previous.completedOn ?? updated.completedOn,
  })), notify);

  useLayoutEffect(() => {
    const position = initialPosition ?? article.lastPosition;
    ready.current = false;
    if (initialPage && initialPage >= firstPage && initialPage <= lastPage && article.kind === 'pdf') setSide('original');
    const go = () => {
      if (position === null || (position === 0 && initialPosition === undefined)) window.scrollTo(0, 0);
      else {
        const target = bodyRef.current?.querySelector('[data-position="' + position + '"]');
        if (target) window.scrollBy(0, target.getBoundingClientRect().top - readingAnchor());
      }
    };
    go();
    const frame = requestAnimationFrame(() => { ready.current = true; });
    return () => { cancelAnimationFrame(frame); ready.current = false; };
  }, [article, firstPage, initialPage, initialPosition, lastPage]);

  useLayoutEffect(() => {
    if (!anchor.current) return;
    const { node, top } = anchor.current;
    anchor.current = null;
    window.scrollBy(0, node.getBoundingClientRect().top - top);
  }, [preferences.size, preferences.leading, settings, side]);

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
    setLookup(selection);
    setDefinition(undefined);
    setSavedSelection(undefined);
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

  useEffect(() => {
    if (isGuide || !bodyRef.current) return;
    let timer = 0;
    const changed = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (ignoreSelection.current) return;
        const next = remember();
        if (next && window.matchMedia('(pointer: coarse)').matches) showDefinition(next);
      }, 250);
    };
    document.addEventListener('selectionchange', changed);
    return () => { document.removeEventListener('selectionchange', changed); clearTimeout(timer); };
  }, [article.id, isGuide]);

  function chooseFromBody() {
    if (isGuide) return;
    ignoreSelection.current = false;
    const selection = remember();
    if (selection) showDefinition(selection);
  }

  function closeLookup() {
    lookupAbort.current?.abort();
    if (document.activeElement?.closest('.lookup')) bodyRef.current?.focus({ preventScroll: true });
    setLookup(undefined);
    ignoreSelection.current = true;
  }

  function closeSide() {
    pinLayout();
    reviewAbort.current?.abort();
    setSide(undefined);
    setHighlight(undefined);
    if (openedBy.current?.isConnected) openedBy.current.focus({ preventScroll: true });
    else bodyRef.current?.focus({ preventScroll: true });
  }

  async function addWord() {
    if (!lookup || saving || saved) return;
    setSaving(true);
    try {
      const result = await saveWord(selectionBody(lookup));
      setSavedSelection(lookup);
      notify('已收藏 ' + result.term + '。');
    } catch (error) { notify(message(error)); }
    finally { setSaving(false); }
  }

  function reveal(kind: 'ai' | 'original', focus?: HTMLElement) {
    if (side === kind) return;
    pinLayout();
    openedBy.current = focus ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    if (kind === 'original') {
      reviewAbort.current?.abort();
      setHighlight(undefined);
    }
    setSide(kind);
    requestAnimationFrame(() => sideRef.current?.focus({ preventScroll: true }));
  }

  function figuresAt(slot: number) {
    return figuresBySlot.get(slot)?.map((figure, index) => {
      const label = '查看插图原页，第 ' + figure.page + ' 页';
      return <figure className="article-figure" key={index}>
        <button type="button" aria-label={label} onClick={(event) => {
          setPage(figure.page);
          requestPdf();
          reveal('original', event.currentTarget);
        }}>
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
    reveal('ai');
    closeLookup();
    setHighlight(undefined);
    setReviewMode(mode);
    setReviewInput(selection);
    setReview(undefined);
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
        if (error instanceof ApiError && error.code === 'AI_CONSENT_REQUIRED') setConsentIntent({ mode, selection });
      }
    } finally {
      if (!controller.signal.aborted) setReviewBusy(false);
    }
  }

  function keyboard(event: React.KeyboardEvent) {
    if (consentIntent) return;
    if (event.key === 'Escape') {
      if (lookup) closeLookup();
      else if (side) closeSide();
    }
    if (event.altKey && event.key.toLowerCase() === 'l' && !isGuide) {
      event.preventDefault();
      const selection = remember() ?? chosenRef.current;
      if (selection) showDefinition(selection);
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

  const coordinates = lookup && lookupPosition(lookup, bodyRef.current);
  const lookupStyle = coordinates ? { '--lookup-x': coordinates.x + 'px', '--lookup-y': coordinates.y + 'px' } as CSSProperties : {};
  return <section className="reader-page" onKeyDown={keyboard}>
    <div className="reader-controls">
    <div className="row toolbar">
      <a href="#shelf">返回书架</a>
      <span className="muted grow">{isGuide ? '使用指南' : '阅读进度 ' + current.progress + '%'}</span>
      {article.kind === 'pdf' && <button aria-label="查看 PDF 原版" onClick={(event) => reveal('original', event.currentTarget)}>PDF 原版</button>}
      <button aria-expanded={settings} aria-controls="reader-settings" onClick={() => { pinLayout(); setSettings(!settings); }}>Aa 排版</button>
    </div>
    {settings && <div className="row reader-settings" id="reader-settings">
      <label>字号 <input type="range" min={16} max={28} step={1} value={preferences.size}
        onChange={(event) => { pinLayout(); savePreferences({ ...preferences, size: Number(event.target.value) }); }} /> {preferences.size} px</label>
      <label>行距 <input type="range" min={1.45} max={2.1} step={0.05} value={preferences.leading}
        onChange={(event) => { pinLayout(); savePreferences({ ...preferences, leading: Number(event.target.value) }); }} /> {preferences.leading} 倍</label>
      <label>主题 <select value={preferences.theme} onChange={(event) => savePreferences({ ...preferences, theme: event.target.value === 'dark' ? 'dark' : 'light' })}>
        <option value="light">浅色</option><option value="dark">深色</option>
      </select></label>
      <button onClick={() => setConsentIntent('manage')}>管理 AI 同意</button>
    </div>}
    </div>
    <div className={'reader-layout' + (side ? ' with-side' : '')} style={readerStyle}>
      <article className="reading">
        <h1 lang={isGuide ? 'zh-CN' : 'en'}>{article.title}</h1>
        <div className="metadata">
          {article.source && <span>{article.source}</span>}
          <DifficultyBadge difficulty={article.difficulty} />
          {article.kind === 'pdf' && <span className="muted">PDF 第 {firstPage}{lastPage === firstPage ? '' : '–' + lastPage} 页</span>}
        </div>
        {!isGuide && <div className="row selection-tools">
          <span className="muted grow">划选英文查词，也可按 Alt+L。</span>
          <button disabled={!chosen} onClick={() => { const choice = remember() ?? chosenRef.current; if (choice) showDefinition(choice); }}>查所选内容</button>
          <button disabled={!chosen} onClick={() => { const choice = remember() ?? chosenRef.current; if (choice) void explain('syntax', choice); }}>解析所选句</button>
        </div>}
        <div ref={bodyRef} id="article-body" lang={isGuide ? 'zh-CN' : 'en'} tabIndex={0}
          onPointerDown={() => { ignoreSelection.current = false; }}
          onPointerUp={chooseFromBody} onKeyUp={(event) => { if (event.shiftKey) remember(); }}>
          {figuresAt(0)}
          {article.paragraphs.map((paragraph, index) => {
            const active = highlight?.position === index ? highlight : undefined;
            const previousPage = article.paragraphs[index - 1]?.lastPage ?? 0;
            const firstNewPage = Math.max(paragraph.firstPage ?? 1, previousPage + 1);
            const newPages = Math.max(0, (paragraph.lastPage ?? 0) - firstNewPage + 1);
            return <div className="paragraph-wrap" key={index}>
              {newPages > 0 && <div className="page-links" lang="zh-CN">
                {Array.from({ length: newPages }, (_, offset) => {
                  const sourcePage = firstNewPage + offset;
                  return <button key={sourcePage} className="page-link" onClick={(event) => {
                    setPage(sourcePage); reveal('original', event.currentTarget);
                  }}>原版第 {sourcePage} 页</button>;
                })}
              </div>}
              <p data-position={index}>{active ? <>{paragraph.text.slice(0, active.start)}
                <mark>{paragraph.text.slice(active.start, active.end)}</mark>{paragraph.text.slice(active.end)}</> : paragraph.text}</p>
              {figuresAt(index + 1)}
            </div>;
          })}
        </div>
        <div className="row article-end">
          {isGuide ? <a className="button primary" href="#import">导入 PDF</a> : <>
            {current.completedOn && <a href={'#calendar?day=' + current.completedOn}>查看 {current.completedOn} 的打卡</a>}
            <button className="primary" disabled={finishing || Boolean(current.completedOn)} onClick={() => void finish()}>
              {current.completedOn ? '已读完并打卡' : finishing ? '正在打卡…' : '读完并打卡'}
            </button>
          </>}
        </div>
      </article>
      {side && <aside ref={sideRef} tabIndex={-1} className={'reader-side ' + side}
        aria-label={side === 'ai' ? 'AI 解释' : 'PDF 原版'}>
        <div className="row side-heading">
          <h2>{side === 'original' ? 'PDF 原版' : reviewMode === 'syntax' ? '长难句解析' : '语境释义'}</h2>
          <button onClick={closeSide} aria-label={side === 'original' ? '关闭 PDF 原版' : '关闭 AI 解释'}>×</button>
        </div>
        {side === 'original' ? <>
          <div className="row side-pages">
            <button aria-label="上一页" disabled={page <= firstPage} onClick={() => setPage(page - 1)}>‹</button>
            <span>原件第 {page} 页</span>
            <button aria-label="下一页" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>›</button>
          </div>
          <PdfView document={sourcePdf?.document} error={sourcePdf?.error} page={page} />
        </> : <>
          {reviewState && <p role="status">{reviewState}</p>}
          {reviewState && !reviewBusy && reviewInput && <button className="retry" onClick={() => void explain(reviewMode, reviewInput)}>重试</button>}
          {review && <>
            {review.cached && <p className="muted">来自本机缓存</p>}
            <blockquote lang="en">{review.sentence}</blockquote>
            {review.mode === 'context' ? <><h3>{review.meaning}</h3><p>{review.usage}</p></> :
              <><p><strong>句子主干</strong> {review.core}</p><p><strong>参考译文</strong> {review.translation}</p></>}
            <div className="review-parts">
              {review.parts.map((part, index) => <button key={index} aria-pressed={highlight?.start === part.start && highlight?.end === part.end} onClick={() => {
                const position = reviewInput!.position;
                setHighlight({ position, start: part.start, end: part.end });
                const paragraph = bodyRef.current?.querySelector('[data-position="' + position + '"]');
                if (paragraph) window.scrollBy(0, paragraph.getBoundingClientRect().top - innerHeight * 0.25);
              }}>
                <strong>{part.label}</strong><span lang="en">{part.quote}</span><span>{part.explanation}</span>
              </button>)}
            </div>
          </>}
        </>}
      </aside>}
    </div>
    {lookup && <aside className="lookup" style={lookupStyle} aria-label="划词释义">
      <div className="row lookup-heading"><strong lang="en">{lookup.text.length > 110 ? lookup.text.slice(0, 110) + '…' : lookup.text}</strong>
        <button onClick={closeLookup} aria-label="关闭释义">×</button></div>
      <div aria-live="polite">
        {lookupState && <p>{lookupState}</p>}
        {definition && definition.head !== definition.term && <p className="muted">词典词头 <strong lang="en">{definition.head}</strong></p>}
        {definition?.definition && <p className="definition">{definition.definition}</p>}
        {definition?.inflectedDefinition && <p className="definition muted">{definition.term} · {definition.inflectedDefinition}</p>}
      </div>
      <div className="row lookup-actions">
        {lookupFailed && <button onClick={() => showDefinition(lookup)}>重试查词</button>}
        {isTerm(lookup.text) && <>
          <button disabled={saving || saved} onClick={() => void addWord()}>{saved ? '已收藏' : '收藏到生词本'}</button>
          <button onClick={() => void explain('context', lookup)}>解释这句里的意思</button>
        </>}
        <button onClick={() => void explain('syntax', lookup)}>解析这个句子</button>
      </div>
    </aside>}
    {consentIntent && <AiConsentDialog forReview={consentIntent !== 'manage'} onClose={() => setConsentIntent(undefined)}
      onContinue={() => {
        if (consentIntent !== 'manage') void explain(consentIntent.mode, consentIntent.selection);
      }} notify={notify} />}
  </section>;
}
