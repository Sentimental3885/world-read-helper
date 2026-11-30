import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { api, message, type Article, type Definition, type Explanation, type Preferences, type ReviewMode, type Selection } from './api';
import { PdfView } from './PdfView';

type Chosen = Selection & { text: string; x: number; y: number };
type Highlight = { position: number; start: number; end: number };
type LayoutAnchor = { node: HTMLElement; top: number };
const selectable = /[a-z]/i;
const englishWords = /[a-z]+(?:['’–-][a-z]+)*/gi;
const isTerm = (value: string) => {
  const count = value.match(englishWords)?.length ?? 0;
  return value.length <= 180 && count > 0 && count <= 12 && (count === 1 || !/[.!?]["”’)]?$/.test(value));
};

function isWord(value: string) {
  return /^[^a-z0-9]*[a-z]+(?:['’–-][a-z]+)*[^a-z0-9]*$/i.test(value);
}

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

function readSelection(body: HTMLElement, articleId: string): Chosen | null {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  const paragraphAt = (node: Node) =>
    (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>('[data-position]');
  const first = paragraphAt(range.startContainer);
  const last = paragraphAt(range.endContainer);
  if (!first || first !== last || !body.contains(first)) return null;
  const prefix = range.cloneRange();
  prefix.setStart(first, 0);
  prefix.setEnd(range.startContainer, range.startOffset);
  const selected = range.toString();
  const text = selected.trim();
  if (!selectable.test(text) || text.length > 4000) return null;
  const start = prefix.toString().length + selected.indexOf(text);
  const rect = range.getBoundingClientRect();
  return { articleId, position: Number(first.dataset.position), start, end: start + text.length,
    text, x: rect.left, y: rect.bottom };
}

export function DifficultyBadge({ difficulty }: Pick<Article, 'difficulty'>) {
  return difficulty && <span className="difficulty-group">
    <span className="level" data-level={difficulty.level}>{difficulty.level}</span>
    <span className="muted difficulty-reason">{difficulty.reasons.join(' · ')}</span>
  </span>;
}

function useProgress(article: Article, bodyRef: RefObject<HTMLDivElement | null>, ready: RefObject<boolean>,
  onPosition: (article: Article) => void, onError: (text: string) => void) {
  const latest = useRef({ onPosition, onError });
  latest.current = { onPosition, onError };
  useEffect(() => {
    if (article.kind === 'guide') return;
    let timer = 0;
    let queued: number | null = null;
    let last = article.lastPosition;
    let sending = Promise.resolve();
    let showError = true;
    function send() {
      if (queued === null || queued === last) return;
      const position = queued;
      queued = null;
      last = position;
      sending = sending.then(async () => {
        try {
          const result = await api<Article>('/articles/' + article.id + '/position', { method: 'PUT', body: { position }, keepalive: true });
          latest.current.onPosition({ ...article, ...result });
          showError = true;
        } catch (error) {
          if (last === position) last = null;
          if (showError && document.visibilityState !== 'hidden') {
            latest.current.onError(message(error));
            showError = false;
          }
        }
      });
    }
    function changed() {
      if (!ready.current) return;
      const paragraphs = bodyRef.current?.querySelectorAll<HTMLElement>('[data-position]');
      if (!paragraphs?.length) return;
      const anchor = Math.min(180, Math.round(window.innerHeight * 0.3));
      const visible = [...paragraphs].find((element) => element.getBoundingClientRect().bottom >= anchor);
      const candidate = visible ?? paragraphs[paragraphs.length - 1];
      if (candidate.getBoundingClientRect().top >= window.innerHeight) return;
      queued = Number(candidate.dataset.position);
      clearTimeout(timer);
      timer = window.setTimeout(send, 180);
    }
    window.addEventListener('scroll', changed, { passive: true });
    window.addEventListener('pagehide', send);
    return () => {
      window.removeEventListener('scroll', changed);
      window.removeEventListener('pagehide', send);
      clearTimeout(timer);
      send();
    };
  }, [article, bodyRef, ready]);
}

type Props = {
  article: Article; initialPosition?: number; initialPage?: number; preferences: Preferences;
  savePreferences: (preferences: Preferences) => void; notify: (text: string) => void;
};

export function Reader({ article, initialPosition, initialPage, preferences, savePreferences, notify }: Props) {
  const [current, setCurrent] = useState(article);
  const [settings, setSettings] = useState(false);
  const [chosen, setChosen] = useState<Chosen>();
  const [lookup, setLookup] = useState<Chosen>();
  const [definition, setDefinition] = useState<Definition>();
  const [lookupState, setLookupState] = useState('');
  const [lookupFailed, setLookupFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [side, setSide] = useState<'ai' | 'original'>();
  const [reviewMode, setReviewMode] = useState<ReviewMode>('syntax');
  const [reviewInput, setReviewInput] = useState<Chosen>();
  const [review, setReview] = useState<Explanation>();
  const [reviewState, setReviewState] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [highlight, setHighlight] = useState<Highlight>();
  const [page, setPage] = useState(initialPage ?? article.firstPage ?? 1);
  const [finishing, setFinishing] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const sideRef = useRef<HTMLElement>(null);
  const disclosure = useRef<HTMLDialogElement>(null);
  const openedBy = useRef<HTMLElement | null>(null);
  const confirmed = useRef(localStorage.getItem('press-reader-ai-consent-v1') === 'yes');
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
  useProgress(article, bodyRef, ready, (updated) => setCurrent((previous) => ({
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
      else bodyRef.current?.querySelector('[data-position="' + position + '"]')?.scrollIntoView({ block: 'start' });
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
    setSaved(false);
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
      const result = await api<{ term: string }>('/words', { method: 'POST', body: lookup });
      setSaved(true);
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
      const value = await api<Explanation>('/ai', { method: 'POST', body: { ...selection, mode }, signal: controller.signal });
      if (controller.signal.aborted) return;
      setReview(value);
      setReviewState('');
    } catch (error) {
      if (!controller.signal.aborted) setReviewState(message(error));
    } finally {
      if (!controller.signal.aborted) setReviewBusy(false);
    }
  }

  function requestReview(mode: ReviewMode, selection: Chosen) {
    if (!confirmed.current) {
      setReviewMode(mode);
      setReviewInput(selection);
      disclosure.current?.showModal();
      return;
    }
    void explain(mode, selection);
  }

  function keyboard(event: React.KeyboardEvent) {
    if (event.key === 'Escape' && !disclosure.current?.open) {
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
      const result = await api<{ completedOn: string }>('/articles/' + article.id + '/finish', { method: 'POST' });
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
          <button disabled={!chosen} onClick={() => { const choice = remember() ?? chosenRef.current; if (choice) requestReview('syntax', choice); }}>解析所选句</button>
        </div>}
        <div ref={bodyRef} id="article-body" lang={isGuide ? 'zh-CN' : 'en'} tabIndex={0}
          onPointerDown={() => { ignoreSelection.current = false; }}
          onPointerUp={chooseFromBody} onKeyUp={(event) => { if (event.shiftKey) remember(); }}>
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
          <PdfView url={'/api/articles/' + article.id + '/pdf'} page={page} />
        </> : <>
          {reviewState && <p role="status">{reviewState}</p>}
          {reviewState && !reviewBusy && reviewInput && <button className="retry" onClick={() => requestReview(reviewMode, reviewInput)}>重试</button>}
          {review && <>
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
          <button onClick={() => requestReview('context', lookup)}>解释这句里的意思</button>
        </>}
        <button onClick={() => requestReview('syntax', lookup)}>解析这个句子</button>
      </div>
    </aside>}
    <dialog ref={disclosure}>
      <h2>使用 DeepSeek 解释</h2>
      <p>解释词义时会发送所选词或短语和它所在的原句。解析句子时只发送该原句。</p>
      <div className="row dialog-actions">
        <button onClick={() => disclosure.current?.close()}>取消</button>
        <button className="primary" onClick={() => {
          confirmed.current = true;
          localStorage.setItem('press-reader-ai-consent-v1', 'yes');
          disclosure.current?.close();
          if (reviewInput) void explain(reviewMode, reviewInput);
        }}>同意并生成</button>
      </div>
    </dialog>
  </section>;
}
