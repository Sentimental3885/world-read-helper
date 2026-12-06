import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { api, articleApi, articleUrl, masteryLevels, message, type CalendarRecord, type Mastery, type Summary, type Word } from './api';
import { DifficultyBadge } from './DifficultyBadge';
import { afterMotion, useListMotion } from './motion';

function useData<T>(path: string, initial: T, load?: (signal: AbortSignal) => Promise<T>) {
  const [data, setData] = useState(initial);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const request = load ? load(controller.signal) : api<T>(path, { signal: controller.signal });
    void request.then((result) => {
      if (!controller.signal.aborted) setData(result);
    }).catch((error) => {
      if (!controller.signal.aborted) setError(message(error));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [path, load, attempt]);
  return { data, setData, error, loading, retry: () => setAttempt((count) => count + 1) };
}

function LoadStatus({ error, loading, retry }: { error: string; loading: boolean; retry: () => void }) {
  if (error) return <div className="row feedback" role="alert"><span>{error}</span><button onClick={retry}>重试</button></div>;
  return loading ? <p className="feedback" role="status">正在加载…</p> : null;
}

export function Shelf({ notify, onRemoved }: { notify: (text: string) => void; onRemoved: (id: string) => void }) {
  const result = useData<Summary[]>('/articles', [], articleApi.list);
  const [pending, setPending] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const captureList = useListMotion(list);
  const articles = result.data.filter((item) => item.kind !== 'guide');
  const guide = result.data.find((item) => item.kind === 'guide');
  const ready = !result.loading && !result.error;
  async function remove(item: Summary) {
    if (pending || !window.confirm('删除《' + item.title + '》及其阅读记录？生词本里的原句仍会保留。')) return;
    setPending(item.id);
    try {
      await api('/articles/' + item.id, { method: 'DELETE' });
      captureList();
      result.setData((items) => items.filter(({ id }) => id !== item.id));
      onRemoved(item.id);
      heading.current?.focus({ preventScroll: true });
      notify('已删除文章。');
    } catch (error) { notify(message(error)); }
    finally { setPending(''); }
  }

  return <section className="shelf-page">
    <header className="row overview-heading shelf-intro">
      <h1 ref={heading} tabIndex={-1}>我的书架</h1>
      <div className="shelf-actions">
        <a className="button primary" href="#import"><span aria-hidden="true">＋</span> 导入 PDF</a>
        <a className="secondary-link" href="#import/text">粘贴正文</a>
      </div>
    </header>
    <div className="overview-content shelf-items">
      <LoadStatus {...result} />
      {ready && <p className="shelf-count muted">{articles.length ? articles.length + ' 篇已导入文章' : '还没有导入文章'}</p>}
      {ready && articles.length === 0 && <div className="shelf-empty shelf-item">
        <h2>导入一篇外刊，开始阅读</h2>
        <p className="muted">选中正文里的英文即可查词、收藏原句，并在有出处时核对 PDF 原页。</p>
        {guide && <a className="button" href={articleUrl(guide.id)}>阅读指南</a>}
      </div>}
      {ready && articles.length > 0 && <ul ref={list} className="shelf-list" aria-label="已导入文章">
        {articles.map((item) => {
          const titleId = 'shelf-title-' + item.id;
          return <li key={item.id} className="shelf-item">
            <div className="shelf-copy">
              <h2 id={titleId}><a href={articleUrl(item.id)} lang="en">{item.title}</a></h2>
              <div className="shelf-meta muted">
                {item.source && <span>{item.source}</span>}
                <span>{item.kind === 'pdf' ? 'PDF' : '粘贴正文'}</span>
                <DifficultyBadge difficulty={item.difficulty} disclose />
              </div>
            </div>
            <div className="shelf-progress">
              <div><span className="muted">阅读进度</span>
                <strong>{item.completedOn ? '已打卡' : item.progress ? item.progress + '%' : '未开始'}</strong></div>
              <progress max={100} value={item.progress} aria-label={item.title + '阅读进度'} />
            </div>
            <div className="shelf-item-actions">
              <a className="button" href={articleUrl(item.id)} aria-describedby={titleId}>{item.progress ? '继续阅读' : '开始阅读'}</a>
              <button className="quiet" aria-describedby={titleId} disabled={Boolean(pending)} onClick={() => void remove(item)}>删除</button>
            </div>
          </li>;
        })}
      </ul>}
      {ready && articles.length > 0 && guide && <footer className="shelf-footer">
        <a className="secondary-link" href={articleUrl(guide.id)}>使用指南</a>
      </footer>}
    </div>
  </section>;
}

type WordChange = { term: string; mastery?: Mastery };
type WordFeedback = { change: WordChange; text: string; error?: boolean };
type WordsReturn = { search: string; mastery: Mastery | ''; opened: string[]; focus: string };

function wordControl(term: string, control: 'heading' | 'mastery' | 'delete') {
  return 'word-' + control + '-' + encodeURIComponent(term);
}

function toggleWord(words: Set<string>, term: string) {
  const next = new Set(words);
  if (next.has(term)) next.delete(term); else next.add(term);
  return next;
}

function WordDisclosure({ id, open, render }: { id: string; open: boolean; render: () => ReactNode }) {
  const region = useRef<HTMLDivElement>(null);
  const [retained, setRetained] = useState(open);
  useLayoutEffect(() => {
    if (open) { setRetained(true); return; }
    if (!retained) return;
    return afterMotion(region.current, () => setRetained(false));
  }, [open, retained]);
  return <div ref={region} id={id} className="motion-disclosure" data-open={open} inert={!open}>
    {(open || retained) && render()}
  </div>;
}

function WordQuote({ sentence, form }: { sentence: string; form: string }) {
  const literal = form.trim().split(/\s+/).map((piece) =>
    piece.replace(/[.*+?$^()|[\]{}\\]/g, '\\$&').replace(/['’‘]/g, "['’‘]")).join('\\s+');
  const boundary = "[\\p{L}\\p{N}'’‘-]";
  const matches = literal ? [...sentence.matchAll(new RegExp('(?<!' + boundary + ')' + literal + '(?!' + boundary + ')', 'giu'))] : [];
  if (matches.length !== 1) return <blockquote lang="en">{sentence}</blockquote>;
  const start = matches[0].index;
  const end = start + matches[0][0].length;
  return <blockquote lang="en">{sentence.slice(0, start)}<mark>{sentence.slice(start, end)}</mark>{sentence.slice(end)}</blockquote>;
}

function WordOccurrence({ place, term, onReturn }: {
  place: Word['occurrences'][number]; term: string; onReturn: (id: string) => void;
}) {
  const start = place.firstPage;
  const end = place.lastPage;
  const pages = [...new Set([start, end])].filter((value): value is number => value !== null);
  const selection = place.selectionStart !== null && place.selectionEnd !== null ?
    { start: place.selectionStart, end: place.selectionEnd } : undefined;
  const link = (label: string, page?: number) => {
    const id = 'word-origin-' + place.id + '-' + (page ?? 'text');
    return <a key={id} id={id} href={articleUrl(place.articleId!, place.position, page, selection)} onClick={() => onReturn(id)}>{label}</a>;
  };
  return <li className="occurrence">
    {place.form !== term && <p className="word-form muted">原文词形 <bdi lang="en">{place.form}</bdi></p>}
    <WordQuote sentence={place.sentence} form={place.form} />
    <div className="word-citation">
      <p>{place.articleTitle}{place.articleId ? '' : '（文章已删除）'}</p>
      {place.articleId && <div className="word-source-links">
        {link(selection ? '回到原句' : '回到段落')}
        {pages.map((page) => link('PDF 第 ' + page + ' 页', page))}
      </div>}
      {!place.articleId && start !== null && <span className="muted">
        PDF 第 {start}{end !== null && end !== start ? '–' + end : ''} 页
      </span>}
    </div>
  </li>;
}

export function WordsPage() {
  const result = useData<Word[]>('/words', []);
  const [initial] = useState<WordsReturn | undefined>(() => history.state?.wordListReturn);
  const [search, setSearch] = useState(initial?.search ?? '');
  const [mastery, setMastery] = useState<Mastery | ''>(initial?.mastery ?? '');
  const [opened, setOpened] = useState(() => new Set(initial?.opened));
  const [fullDefinitions, setFullDefinitions] = useState(() => new Set<string>());
  const [pending, setPending] = useState<WordChange>();
  const [feedback, setFeedback] = useState<WordFeedback>();
  const searchInput = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const captureList = useListMotion(list);
  const requestedFocus = useRef(initial?.focus);
  const query = search.trim().normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'");
  const filtering = Boolean(query || mastery);
  const ready = !result.loading && !result.error;
  const filtered = result.data.filter((word) => (!mastery || word.mastery === mastery) &&
    (!query || word.term.includes(query) || word.occurrences.some((place) => place.form.includes(query))));
  const feedbackOutsideList = feedback && !filtered.some((word) => word.term === feedback.change.term);

  useLayoutEffect(() => {
    if (!ready || pending || !requestedFocus.current) return;
    const target = document.getElementById(requestedFocus.current) ?? searchInput.current;
    requestedFocus.current = undefined;
    target?.focus();
  }, [ready, pending, feedback]);

  function rememberReturn(focus: string) {
    const state: WordsReturn = { search, mastery, opened: [...opened], focus };
    history.replaceState({ ...history.state, wordListReturn: state }, '');
  }

  function clearFilters() {
    captureList(false);
    setSearch('');
    setMastery('');
    searchInput.current?.focus();
  }

  async function change(action: WordChange, trigger: HTMLElement, confirmed = false) {
    const { term, mastery: next } = action;
    if (pending) return;
    if (!next && !confirmed && !window.confirm('删除生词「' + term + '」及其全部出处？')) return;
    setPending(action);
    setFeedback(undefined);
    const moveFocus = (id: string) => {
      if (document.activeElement === trigger || document.activeElement === document.body) requestedFocus.current = id;
    };
    try {
      await api('/words/' + encodeURIComponent(term), {
        method: next ? 'PATCH' : 'DELETE', body: next ? { mastery: next } : undefined,
      });
      captureList();
      result.setData((items) => next ? items.map((item) => item.term === term ? { ...item, mastery: next } : item)
        : items.filter((item) => item.term !== term));
      if (next) {
        moveFocus(wordControl(term, 'mastery'));
        setFeedback({ change: action, text: '已设为' + next + '。' });
      } else {
        const index = filtered.findIndex((word) => word.term === term);
        const neighbor = filtered[index + 1] ?? filtered[index - 1];
        moveFocus(neighbor ? wordControl(neighbor.term, 'heading') : 'word-search');
        setFeedback({ change: action, text: '已删除「' + term + '」。' });
      }
    } catch (error) {
      moveFocus(wordControl(term, next ? 'mastery' : 'delete'));
      setFeedback({ change: action, text: message(error), error: true });
    } finally { setPending(undefined); }
  }

  return <section className="words-page">
    <header className="row overview-heading words-heading">
      <h1>生词本</h1>
      <a href="#shelf">回到书架</a>
    </header>
    <div className="overview-content words-layout">
      <div className="word-filters" role="search" aria-label="搜索生词">
        <label>
          <span>单词或词形</span>
          <input id="word-search" ref={searchInput} type="search" value={search}
            onChange={(event) => { captureList(false); setSearch(event.target.value); }} />
        </label>
        <label>
          <span>掌握度</span>
          <select aria-label="筛选掌握度" value={mastery}
            onChange={(event) => { captureList(false); setMastery(event.target.value as Mastery | ''); }}>
            <option value="">全部</option>{masteryLevels.map((level) => <option key={level}>{level}</option>)}
          </select>
        </label>
        {filtering && <button className="quiet word-clear" onClick={clearFilters}>清除筛选</button>}
      </div>
      <div className="word-results">
        <div className="word-results-head">
          <p role="status">{ready ? (filtering ? '找到 ' + filtered.length + ' 个词条' : result.data.length + ' 个词条') :
            result.loading ? '正在载入生词…' : '词条加载失败'}</p>
        </div>
        {result.error && <div className="word-list-state" role="alert">
          <p>{result.error}</p><button onClick={() => {
            requestedFocus.current = 'word-search';
            result.retry();
          }}>重试</button>
        </div>}
        {feedbackOutsideList && <div className="word-mutation-result" role={feedback.error ? 'alert' : 'status'}>
          {feedback.text}
        </div>}
        {ready && !filtered.length && <div className="word-list-state">
          <h2>{filtering ? '没有符合条件的词条。' : '还没有收藏生词'}</h2>
          <p className="muted">{filtering ? '试试其他词形或掌握度。' : '阅读时划选英文单词或短语，收藏后可在这里查看原句。'}</p>
          {!filtering && <a href="#shelf" className="button primary">去书架选文</a>}
        </div>}
        {ready && filtered.length > 0 && <ul ref={list} className="word-index" aria-label="生词列表">
          {filtered.map((word) => {
            const current = feedback?.change.term === word.term ? feedback : undefined;
            const errorId = current?.error ? 'word-error-' + encodeURIComponent(word.term) : undefined;
            const definition = word.definition?.trim();
            const lines = definition?.split(/\r?\n/) ?? [];
            const sourcesOpen = opened.has(word.term);
            const definitionOpen = fullDefinitions.has(word.term);
            const sourcesId = 'word-sources-' + encodeURIComponent(word.term);
            const definitionId = 'word-definition-' + encodeURIComponent(word.term);
            return <li key={word.term} className="word-item" aria-labelledby={wordControl(word.term, 'heading')}>
              <div className="word-entry">
                <h2 id={wordControl(word.term, 'heading')} tabIndex={-1} lang="en">{word.term}</h2>
                <div className="word-controls">
                  <select id={wordControl(word.term, 'mastery')} aria-label={word.term + '的掌握度'} value={word.mastery}
                    aria-describedby={current?.change.mastery ? errorId : undefined} disabled={Boolean(pending)}
                    onChange={(event) => void change({ term: word.term, mastery: event.target.value as Mastery }, event.currentTarget)}>
                    {masteryLevels.map((level) => <option key={level}>{level}</option>)}
                  </select>
                  <button id={wordControl(word.term, 'delete')} className="quiet word-delete" disabled={Boolean(pending)}
                    aria-describedby={current?.change.mastery ? undefined : errorId}
                    onClick={(event) => void change({ term: word.term }, event.currentTarget)}>删除</button>
                </div>
              </div>
              <p className={'definition' + (definition ? '' : ' muted')}>{lines.length ?
                lines.slice(0, 2).join('\n') : '暂无本地释义'}</p>
              {pending?.term === word.term && <p className="word-mutation-result" role="status">正在{pending.mastery ? '更新掌握度' : '删除词条'}…</p>}
              {current && <div className="word-mutation-result">
                <span id={errorId} role={current.error ? 'alert' : 'status'}>{current.text}</span>
                {current.error && <button disabled={Boolean(pending)}
                  onClick={(event) => void change(current.change, event.currentTarget, true)}>重试</button>}
              </div>}
              {(word.occurrences.length > 0 || lines.length > 2) && <div className="word-review-actions">
                {word.occurrences.length > 0 && <button type="button" className="word-source-toggle quiet"
                  aria-expanded={sourcesOpen} aria-controls={sourcesId} onClick={() => setOpened((current) => toggleWord(current, word.term))}>
                  {word.occurrences.length} 处原文
                </button>}
                {lines.length > 2 && <button type="button" className="quiet" aria-expanded={definitionOpen} aria-controls={definitionId}
                  onClick={() => setFullDefinitions((current) => toggleWord(current, word.term))}>
                  {definitionOpen ? '收起释义' : '完整释义'}
                </button>}
              </div>}
              {lines.length > 2 && <WordDisclosure id={definitionId} open={definitionOpen}
                render={() => <p className="definition">{lines.slice(2).join('\n')}</p>} />}
              {word.occurrences.length > 0 && <WordDisclosure id={sourcesId} open={sourcesOpen} render={() =>
                <ol className="word-occurrences">
                  {word.occurrences.map((place) => <WordOccurrence key={place.id} place={place}
                    term={word.term} onReturn={rememberReturn} />)}
                </ol>} />}
            </li>;
          })}
        </ul>}
      </div>
    </div>
  </section>;
}

const daysOfWeek = ['一', '二', '三', '四', '五', '六', '日'];
const weekdayLabel = new Intl.DateTimeFormat('zh-CN', { weekday: 'long', timeZone: 'UTC' });

const utcDay = (day: string) => new Date(day + 'T12:00:00Z');

function isoDay(date: Date) {
  const year = date.getUTCFullYear();
  return year >= 1 && year <= 9999 ? date.toISOString().slice(0, 10) : undefined;
}

function daysInMonth(month: string) {
  const date = utcDay(month + '-01');
  date.setUTCMonth(date.getUTCMonth() + 1, 0);
  return date.getUTCDate();
}

function shiftDay(day: string, offset: number) {
  const date = utcDay(day);
  date.setUTCDate(date.getUTCDate() + offset);
  return isoDay(date);
}

function shiftMonth(day: string, offset: number, keepDay: boolean) {
  const date = utcDay(day);
  const originalDay = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + offset, 1);
  const next = isoDay(date);
  if (!next || !keepDay) return next;
  date.setUTCDate(Math.min(originalDay, daysInMonth(next.slice(0, 7))));
  return isoDay(date);
}

function CalendarMonth({ today, day }: { today: string; day?: string }) {
  const [selected, setSelected] = useState(() => day && isoDay(utcDay(day)) === day ? day : today);
  const [monthDirection, setMonthDirection] = useState(0);
  const month = selected.slice(0, 7);
  const path = '/calendar?month=' + month;
  const load = useCallback(async (signal: AbortSignal) => ({
    ...await api<{ today: string; records: CalendarRecord[] }>(path, { signal }), month,
  }), [path, month]);
  const result = useData(path, { today, records: [] as CalendarRecord[], month: '' }, load);
  const ready = !result.loading && !result.error && result.data.month === month;
  const actualToday = result.data.today;
  const [year, monthNumber, selectedDay] = selected.split('-').map(Number);
  const first = utcDay(month + '-01');
  const leading = (first.getUTCDay() + 6) % 7;
  const dayCount = daysInMonth(month);
  const weeks = Math.ceil((leading + dayCount) / 7);
  const groups = new Map<string, CalendarRecord[]>();
  if (ready) {
    for (const record of result.data.records) {
      const existing = groups.get(record.day);
      if (existing) existing.push(record);
      else groups.set(record.day, [record]);
    }
  }
  const records = groups.get(selected) ?? [];
  const dateFocus = useRef<string | undefined>(undefined);
  const recordFocus = useRef<string | undefined>(history.state?.calendarRecordFocus);
  const retryFocus = useRef(false);
  const dayHeading = useRef<HTMLHeadingElement>(null);
  const retryButton = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    if (dateFocus.current !== selected) return;
    dateFocus.current = undefined;
    document.getElementById('calendar-day-' + selected)?.focus();
  }, [selected]);

  useLayoutEffect(() => {
    if (ready && recordFocus.current) {
      (document.getElementById(recordFocus.current) ?? dayHeading.current)?.focus();
      recordFocus.current = undefined;
    }
    if (retryFocus.current && (ready || result.error)) {
      (ready ? dayHeading.current : retryButton.current)?.focus({ preventScroll: true });
      retryFocus.current = false;
    }
  }, [ready, result.error]);

  function selectDate(next: string | undefined, focus = false, direction = 0) {
    if (!next) return;
    if (focus && next === selected) document.getElementById('calendar-day-' + next)?.focus();
    if (next === selected) return;
    if (focus) dateFocus.current = next;
    recordFocus.current = undefined;
    retryFocus.current = false;
    setMonthDirection(direction);
    setSelected(next);
    history.replaceState({ ...history.state, calendarRecordFocus: undefined }, '', '#calendar?day=' + next);
  }

  function monthButton(offset: number) {
    const date = shiftMonth(selected, offset, false);
    selectDate(date?.slice(0, 7) === actualToday.slice(0, 7) ? actualToday : date, false, offset);
  }

  function handleDateKey(event: React.KeyboardEvent<HTMLButtonElement>, date: string) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const weekDay = (utcDay(date).getUTCDay() + 6) % 7;
    const number = Number(date.slice(-2));
    let next: string | undefined;
    switch (event.key) {
      case 'ArrowLeft': next = shiftDay(date, -1); break;
      case 'ArrowRight': next = shiftDay(date, 1); break;
      case 'ArrowUp': next = shiftDay(date, -7); break;
      case 'ArrowDown': next = shiftDay(date, 7); break;
      case 'Home': next = shiftDay(date, -Math.min(weekDay, number - 1)); break;
      case 'End': next = shiftDay(date, Math.min(6 - weekDay, dayCount - number)); break;
      case 'PageUp': next = shiftMonth(date, -1, true); break;
      case 'PageDown': next = shiftMonth(date, 1, true); break;
      default: return;
    }
    event.preventDefault();
    selectDate(next, true);
  }

  return <>
    <header className="row overview-heading calendar-page-heading">
      <h1>打卡日历</h1>
      <button onClick={() => selectDate(actualToday, true)}>回到今天</button>
    </header>
    <div className="overview-content calendar-layout">
      <div className="calendar-month" data-month-direction={monthDirection || undefined}>
        <div className="row calendar-heading">
          <h2 key={month} id="calendar-month-heading">{year} 年 {monthNumber} 月</h2>
          <div className="calendar-month-controls">
            <button aria-label="上个月" disabled={!shiftMonth(selected, -1, false)} onClick={() => monthButton(-1)}>‹</button>
            <button aria-label="下个月" disabled={!shiftMonth(selected, 1, false)} onClick={() => monthButton(1)}>›</button>
          </div>
        </div>
        <p className="calendar-month-summary muted" role="status">
          {ready ? '本月读完 ' + result.data.records.length + ' 篇 · ' + groups.size + ' 天有打卡' : ''}
        </p>
        <table className="dates" aria-labelledby="calendar-month-heading">
          <thead><tr>{daysOfWeek.map((weekday) =>
            <th key={weekday} scope="col" aria-label={'星期' + weekday}>{weekday}</th>)}</tr></thead>
          <tbody key={month}>{Array.from({ length: weeks }, (_, week) => <tr key={week}>
            {Array.from({ length: 7 }, (_, weekday) => {
              const number = week * 7 + weekday - leading + 1;
              if (number < 1 || number > dayCount) return <td key={weekday} />;
              const date = month + '-' + String(number).padStart(2, '0');
              const isToday = date === actualToday;
              const count = groups.get(date)?.length ?? 0;
              return <td key={weekday}>
                <button id={'calendar-day-' + date} className={count ? 'recorded' : ''}
                  aria-label={date + (count ? '，完成 ' + count + ' 篇' : '')}
                  aria-pressed={selected === date} aria-current={isToday ? 'date' : undefined}
                  tabIndex={selected === date ? 0 : -1} onKeyDown={(event) => handleDateKey(event, date)}
                  onClick={() => selectDate(date)}>
                  <span className="calendar-day-label">
                    <span className="calendar-day-number">{number}</span>
                    {isToday && <span className="calendar-today" aria-hidden="true">
                      <span className="calendar-today-full">今天</span><span className="calendar-today-short">今</span>
                    </span>}
                  </span>
                  {count > 0 && <span className="calendar-day-count" aria-hidden="true">{count} 篇</span>}
                </button>
              </td>;
            })}
          </tr>)}</tbody>
        </table>
      </div>
      <section className="day-records" aria-labelledby="calendar-day-heading">
        <div className="row calendar-day-heading">
          <h2 ref={dayHeading} id="calendar-day-heading" tabIndex={-1}>
            <time dateTime={selected}>{monthNumber} 月 {selectedDay} 日</time>
          </h2>
          <span className="muted">{weekdayLabel.format(utcDay(selected))}</span>
        </div>
        {result.error ? <div className="calendar-day-status" role="alert">
          <p>{result.error}</p>
          <button ref={retryButton} onClick={() => { retryFocus.current = true; result.retry(); }}>重试</button>
        </div> : !ready ? <p className="calendar-day-status muted" role="status">正在加载打卡记录…</p> : <>
          <p className="calendar-day-status muted" role="status">
            {records.length ? '读完 ' + records.length + ' 篇' : '这一天还没有完成记录。'}
          </p>
          {records.length ? <ul key={selected} className="calendar-records">
            {records.map((record) => {
              const id = 'calendar-record-' + record.id;
              return <li key={record.id}>
                <a id={id} href={articleUrl(record.id)} onClick={() =>
                  history.replaceState({ ...history.state, calendarRecordFocus: id }, '', '#calendar?day=' + selected)}>
                  {record.title}
                </a>
                {record.source && <span className="muted">{record.source}</span>}
              </li>;
            })}
          </ul> : <a className="calendar-shelf-link" href="#shelf">去书架选文</a>}
        </>}
      </section>
    </div>
  </>;
}

export function CalendarPage({ day }: { day?: string }) {
  const result = useData<{ today: string }>('/status', { today: '' });
  return <section className="calendar-page">
    {result.data.today ? <CalendarMonth today={result.data.today} day={day} /> : <>
      <header className="row overview-heading calendar-page-heading"><h1>打卡日历</h1></header>
      <div className="overview-content calendar-pending"><LoadStatus {...result} /></div>
    </>}
  </section>;
}
