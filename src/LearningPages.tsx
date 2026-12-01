import { useEffect, useState } from 'react';
import { api, articleApi, articleUrl, masteryLevels, message, type CalendarRecord, type Mastery, type Summary, type Word } from './api';
import { DifficultyBadge } from './DifficultyBadge';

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
  const count = result.data.filter((item) => item.kind !== 'guide').length;
  async function remove(item: Summary) {
    if (pending || !window.confirm('删除《' + item.title + '》及其阅读记录？生词本里的原句仍会保留。')) return;
    setPending(item.id);
    try {
      await api('/articles/' + item.id, { method: 'DELETE' });
      result.setData((items) => items.filter(({ id }) => id !== item.id));
      onRemoved(item.id);
      notify('已删除文章。');
    } catch (error) { notify(message(error)); }
    finally { setPending(''); }
  }

  return <section className="shelf-page">
    <div className="shelf-intro">
      <div><h1>我的书架</h1>
        {!result.loading && !result.error && <p className="muted">{count ? count + ' 篇已导入文章' : '导入一篇外刊，开始阅读。'}</p>}
      </div>
      <div className="shelf-actions">
        <a className="button primary" href="#import"><span aria-hidden="true">＋</span> 导入 PDF</a>
        <a className="secondary-link" href="#import/text">粘贴正文</a>
      </div>
    </div>
    <div className="ruled shelf-items">
      <LoadStatus {...result} />
      {result.data.map((item) => <article key={item.id} className={'item shelf-item ' + (item.kind === 'guide' ? 'guide-item' : '')}>
        <div className="shelf-copy">
          {item.kind === 'guide' && <p className="guide-label">指南</p>}
          <h2><a href={articleUrl(item.id)} lang={item.kind === 'guide' ? 'zh-CN' : 'en'}>{item.title}</a></h2>
          {item.kind !== 'guide' && <>
            <div className="shelf-meta">
              {item.source && <span>{item.source}</span>}
              <DifficultyBadge difficulty={item.difficulty} />
            </div>
            <div className="shelf-progress">
              <progress max={100} value={item.progress} aria-label={item.title + '阅读进度'} />
              <span className="muted">{item.completedOn ? '已打卡' : item.progress + '%'}</span>
            </div>
          </>}
        </div>
        <div className="shelf-item-actions">
          <a className="button" href={articleUrl(item.id)}>{item.kind === 'guide' ? '阅读指南' : item.progress ? '继续阅读' : '开始阅读'}</a>
          {item.kind !== 'guide' && <button className="quiet" disabled={Boolean(pending)} onClick={() => void remove(item)}>删除</button>}
        </div>
      </article>)}
    </div>
  </section>;
}

export function WordsPage({ notify }: { notify: (text: string) => void }) {
  const result = useData<Word[]>('/words', []);
  const [search, setSearch] = useState('');
  const [mastery, setMastery] = useState<Mastery | ''>('');
  const [pending, setPending] = useState('');
  const query = search.trim().normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'");
  const filtered = result.data.filter((word) => (!mastery || word.mastery === mastery) &&
    (!query || word.term.includes(query) || word.occurrences.some((place) => place.form.includes(query))));

  async function change(word: Word, next?: Mastery) {
    if (pending || (!next && !window.confirm('删除生词「' + word.term + '」及其全部出处？'))) return;
    setPending(word.term);
    try {
      await api('/words/' + encodeURIComponent(word.term), {
        method: next ? 'PATCH' : 'DELETE', body: next ? { mastery: next } : undefined,
      });
      result.setData((items) => next ? items.map((item) => item.term === word.term ? { ...item, mastery: next } : item)
        : items.filter((item) => item.term !== word.term));
    } catch (error) { notify(message(error)); }
    finally { setPending(''); }
  }

  return <section>
    <div className="row"><h1>生词本</h1><a href="#shelf">回到书架</a></div>
    <div className="row filters">
      <label>搜索 <input type="search" placeholder="输入单词或词形" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
      <label>掌握度 <select value={mastery} onChange={(event) => setMastery(event.target.value as Mastery | '')}>
        <option value="">全部</option>{masteryLevels.map((level) => <option key={level}>{level}</option>)}
      </select></label>
    </div>
    <div className="ruled">
      <LoadStatus {...result} />
      {!result.loading && !result.error && !filtered.length && <div className="empty">
        <p>{result.data.length ? '没有符合条件的词条。' : '还没有收藏生词。阅读时划选单词或短语即可收藏。'}</p>
        {!result.data.length && <a href="#shelf" className="button">去书架选文</a>}
      </div>}
      {filtered.map((word) => <article key={word.term} className="item word-item">
        <div className="row">
          <h2 lang="en">{word.term}</h2>
          <div className="row mastery">
            <select aria-label={word.term + '的掌握度'} value={word.mastery} disabled={Boolean(pending)}
              onChange={(event) => void change(word, event.target.value as Mastery)}>
              {masteryLevels.map((level) => <option key={level}>{level}</option>)}
            </select>
            <button className="quiet" disabled={Boolean(pending)} onClick={() => void change(word)}>删除</button>
          </div>
        </div>
        <p className="definition">{word.definition ?? '暂无本地释义'}</p>
        <details>
          <summary>{word.occurrences.length} 处原文</summary>
          {word.occurrences.map((place) => <div className="occurrence" key={place.id}>
            <blockquote lang="en">{place.sentence}</blockquote>
            <div className="row">
              <span>{place.articleTitle}{place.articleId ? '' : '（文章已删除）'}</span>
              {place.articleId && <div className="row">
                <a href={articleUrl(place.articleId, place.position)}>回到段落</a>
                {place.firstPage && <a href={articleUrl(place.articleId, place.position, place.firstPage)}>PDF 第 {place.firstPage} 页</a>}
                {place.lastPage && place.lastPage !== place.firstPage &&
                  <a href={articleUrl(place.articleId, place.position, place.lastPage)}>PDF 第 {place.lastPage} 页</a>}
              </div>}
            </div>
          </div>)}
        </details>
      </article>)}
    </div>
  </section>;
}

const daysOfWeek = ['一', '二', '三', '四', '五', '六', '日'];
const two = (number: number) => String(number).padStart(2, '0');

function CalendarMonth({ today, day }: { today: string; day?: string }) {
  const [selected, setSelected] = useState(day ?? today);
  const [month, setMonth] = useState(selected.slice(0, 7));
  const result = useData<{ today: string; records: CalendarRecord[] }>('/calendar?month=' + month, { today, records: [] });
  const [year, number] = month.split('-').map(Number);
  const leading = (new Date(Date.UTC(year, number - 1, 1)).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const groups = new Map<string, CalendarRecord[]>();
  for (const record of result.data.records) groups.set(record.day, [...(groups.get(record.day) ?? []), record]);
  const records = groups.get(selected) ?? [];

  function changeMonth(offset: number) {
    const date = new Date(Date.UTC(year, number - 1 + offset, 1));
    const next = date.getUTCFullYear() + '-' + two(date.getUTCMonth() + 1);
    setMonth(next);
    setSelected(next === result.data.today.slice(0, 7) ? result.data.today : next + '-01');
  }

  return <div className="calendar-layout ruled">
    <div>
      <div className="row calendar-heading">
        <button aria-label="上个月" onClick={() => changeMonth(-1)}>‹</button>
        <h2>{year} 年 {number} 月</h2>
        <button aria-label="下个月" onClick={() => changeMonth(1)}>›</button>
      </div>
      <div className="dates">
        {daysOfWeek.map((day) => <span key={day} className="muted">{day}</span>)}
        {Array.from({ length: leading }, (_, index) => <span key={'empty-' + index} aria-hidden />)}
        {Array.from({ length: days }, (_, index) => {
          const day = month + '-' + two(index + 1);
          const count = groups.get(day)?.length ?? 0;
          return <button className={count ? 'recorded' : ''} key={day} aria-label={day + (count ? '，完成 ' + count + ' 篇' : '')}
            aria-pressed={selected === day} aria-current={result.data.today === day ? 'date' : undefined}
            onClick={() => setSelected(day)}>{index + 1}{Boolean(count) && <span aria-hidden="true">{count} 篇</span>}</button>;
        })}
      </div>
    </div>
    <div className="day-records" aria-live="polite">
      <h2>{selected.slice(5, 7)} 月 {selected.slice(8)} 日</h2>
      <LoadStatus {...result} />
      {!result.loading && !result.error && (records.length ? <ul>
        {records.map((record) => <li key={record.id}><a href={articleUrl(record.id)}>{record.title}</a>
          {record.source && <span className="muted"> · {record.source}</span>}</li>)}
      </ul> : <div className="empty"><p className="muted">这一天还没有完成记录。</p><a href="#shelf">去书架选文</a></div>)}
    </div>
  </div>;
}

export function CalendarPage({ day }: { day?: string }) {
  const result = useData<{ today: string }>('/status', { today: '' });
  return <section>
    <h1>打卡日历</h1>
    <LoadStatus {...result} />
    {result.data.today && <CalendarMonth today={result.data.today} day={day} />}
  </section>;
}
