import { createRoot } from 'react-dom/client';
import { useEffect, useRef, useState } from 'react';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/spectral/latin-400.css';
import '@fontsource/spectral/latin-600.css';
import '@fontsource/spectral/latin-600-italic.css';
import './style.css';
import { api, message, type Article, type Preferences } from './api';
import { ImportPage } from './ImportPage';
import { Reader } from './Reader';
import { CalendarPage, Shelf, WordsPage } from './LearningPages';

const navigation = [
  ['shelf', '书架'], ['import', '导入'], ['reader', '阅读器'],
  ['words', '生词本'], ['calendar', '打卡日历'],
] as const;

function routeAt() {
  const [path, query] = (window.location.hash.slice(1) || 'shelf').split('?');
  const [name, id, position] = path.split('/');
  const params = new URLSearchParams(query);
  const page = params.get('page');
  const day = params.get('day');
  return {
    name: navigation.some(([key]) => key === name) ? name : 'shelf',
    id: id && /^[a-z0-9-]+$/i.test(id) ? id : undefined,
    position: position && /^\d+$/.test(position) ? Number(position) : undefined,
    page: page && /^\d+$/.test(page) ? Number(page) : undefined,
    day: day && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(day) ? day : undefined,
  };
}

type ReaderProps = Omit<React.ComponentProps<typeof Reader>, 'article'> & { id: string };
function ReaderRoute({ id, ...props }: ReaderProps) {
  const [article, setArticle] = useState<Article>();
  const [failure, setFailure] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setFailure('');
    void api<Article>('/articles/' + id, { signal: controller.signal }).then((article) => {
      if (!controller.signal.aborted) setArticle(article);
    }).catch((error) => { if (!controller.signal.aborted) setFailure(message(error)); });
    return () => controller.abort();
  }, [id, attempt]);
  if (failure) return <section><h1>阅读器</h1>
    <p className="feedback" role="alert">{failure}</p>
    <div className="row"><a href="#shelf">回到书架</a><button onClick={() => setAttempt(attempt + 1)}>重试</button></div>
  </section>;
  return article ? <Reader article={article} {...props} /> : <p className="feedback" role="status">正在加载原文…</p>;
}

function App() {
  const [route, setRoute] = useState(routeAt);
  const [activeReader, setActiveReader] = useState(() => sessionStorage.getItem('press-reader-active') || 'quick-start');
  const [prefs, setPrefs] = useState<Preferences>({ size: 20, leading: 1.75, theme: 'light' });
  const [status, setStatus] = useState('');
  const toastTimer = useRef(0);
  const prefQueue = useRef(Promise.resolve());
  const changedPrefs = useRef(false);
  const readerId = route.id ?? activeReader;
  const routeName = route.name;

  function notify(text: string) {
    setStatus(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setStatus(''), 5000);
  }

  useEffect(() => {
    const change = () => setRoute(routeAt());
    history.scrollRestoration = 'manual';
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  useEffect(() => {
    if (routeName !== 'reader') {
      window.scrollTo(0, 0);
    } else if (route.id) {
      setActiveReader(route.id);
      sessionStorage.setItem('press-reader-active', route.id);
    }
  }, [route]);
  useEffect(() => {
    const controller = new AbortController();
    void api<Preferences>('/preferences', { signal: controller.signal }).then((saved) => {
      if (!controller.signal.aborted && !changedPrefs.current) setPrefs(saved);
    }).catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => { document.documentElement.dataset.theme = prefs.theme; }, [prefs.theme]);

  function savePreferences(preferences: Preferences) {
    changedPrefs.current = true;
    setPrefs(preferences);
    prefQueue.current = prefQueue.current.then(() =>
      api('/preferences', { method: 'PUT', body: preferences, keepalive: true }),
    ).then(() => {}, (error) => notify(message(error)));
  }

  return <>
    <a className="skip-link" href="#main-content" onClick={(event) => {
      event.preventDefault(); document.getElementById('main-content')?.focus();
    }}>跳到正文</a>
    <header className="masthead">
      <div className="edition"><span>英语阅读</span></div>
      <a className="brand" href="#shelf">外刊学习助手</a>
      <nav aria-label="主导航">
        {navigation.map(([key, label]) => <a key={key} href={'#' + key}
          aria-current={routeName === key ? 'page' : undefined}>{label}</a>)}
      </nav>
    </header>
    <main id="main-content" tabIndex={-1}>
      {routeName === 'shelf' && <Shelf notify={notify} onRemoved={(id) => {
        if (activeReader === id) {
          setActiveReader('quick-start');
          sessionStorage.removeItem('press-reader-active');
        }
      }} />}
      {routeName === 'import' && <ImportPage key={route.id ?? 'pdf'} initialMode={route.id === 'text' ? 'text' : 'pdf'} notify={notify} />}
      {routeName === 'reader' && <ReaderRoute key={readerId + ':' + route.position + ':' + route.page} id={readerId}
        initialPosition={route.position} initialPage={route.page} preferences={prefs} savePreferences={savePreferences} notify={notify} />}
      {routeName === 'words' && <WordsPage notify={notify} />}
      {routeName === 'calendar' && <CalendarPage key={route.day} day={route.day} />}
    </main>
    <div className={'toast' + (status ? ' visible' : '')} role="status" aria-live="polite">{status}</div>
  </>;
}

createRoot(document.getElementById('root')!).render(<App />);
