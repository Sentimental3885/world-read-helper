import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/spectral/latin-400.css';
import '@fontsource/spectral/latin-600.css';
import '@fontsource/spectral/latin-600-italic.css';
import './style.css';
import './motion.css';
import { api, articleApi, message, type Article, type Preferences } from './api';
import { ImportPage } from './ImportPage';
import { Reader } from './Reader';
import { CalendarPage, Shelf, WordsPage } from './LearningPages';
import { GuidePage } from './GuidePage';
import { defaultPreferences } from './ReadingSettings';
import { SettingsPage } from './SettingsPage';
import { reduceMotion } from './motion';

const navigation = [
  ['shelf', '书架'], ['reader', '阅读器'],
  ['words', '生词本'], ['calendar', '打卡日历'], ['settings', '设置'],
] as const;

function routeAt() {
  const [path, query] = (window.location.hash.slice(1) || 'shelf').split('?');
  const [name, id, position] = path.split('/');
  const params = new URLSearchParams(query);
  const page = params.get('page');
  const day = params.get('day');
  return {
    name: name === 'import' || navigation.some(([key]) => key === name) ? name : 'shelf',
    id: id && /^[a-z0-9-]+$/i.test(id) ? id : undefined,
    position: position && /^\d+$/.test(position) ? Number(position) : undefined,
    page: page && /^\d+$/.test(page) ? Number(page) : undefined,
    day: day && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(day) ? day : undefined,
    section: params.get('section'),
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
    void articleApi.get(id, controller.signal).then((article) => {
      if (!controller.signal.aborted) setArticle(article);
    }).catch((error) => { if (!controller.signal.aborted) setFailure(message(error)); });
    return () => controller.abort();
  }, [id, attempt]);
  if (failure) return <section><h1>阅读器</h1>
    <p className="feedback" role="alert">{failure}</p>
    <div className="row"><a href="#shelf">回到书架</a><button onClick={() => setAttempt(attempt + 1)}>重试</button></div>
  </section>;
  if (!article) return <p className="feedback" role="status">正在加载原文…</p>;
  if (article.kind === 'guide') return <GuidePage article={article} preferences={props.preferences}
    savePreferences={props.savePreferences} />;
  return <Reader article={article} {...props} />;
}

function App() {
  const [route, setRoute] = useState(routeAt);
  const [activeReader, setActiveReader] = useState(() => sessionStorage.getItem('press-reader-active') || 'quick-start');
  const [prefs, setPrefs] = useState<Preferences>(() => ({ ...defaultPreferences,
    theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light' }));
  const [status, setStatus] = useState('');
  const [statusVisible, setStatusVisible] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const movedBetweenRoutes = useRef(false);
  const routeScroll = useRef(0);
  const animateTheme = useRef(false);
  const toastTimer = useRef(0);
  const prefQueue = useRef(Promise.resolve());
  const changedPrefs = useRef(false);
  const readerId = route.id ?? activeReader;
  const routeName = route.name;

  function notify(text: string) {
    setStatus(text);
    setStatusVisible(true);
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setStatusVisible(false), 5000);
  }

  useEffect(() => {
    const entry = () => {
      const saved = history.state?.scrollEntry as string | undefined;
      if (saved) return saved;
      const id = crypto.randomUUID();
      history.replaceState({ ...history.state, scrollEntry: id }, '');
      return id;
    };
    const positions = new Map<string, number>();
    let currentEntry = entry();
    let transition: ViewTransition | undefined;
    let active = true;
    let revision = 0;
    const change = () => {
      const latest = ++revision;
      const nextEntry = entry();
      if (nextEntry !== currentEntry) positions.set(currentEntry, window.scrollY);
      currentEntry = nextEntry;
      const hash = location.hash;
      const next = routeAt();
      const apply = () => {
        if (!active || latest !== revision || hash !== location.hash) return;
        routeScroll.current = positions.get(nextEntry) ?? 0;
        movedBetweenRoutes.current = true;
        flushSync(() => setRoute(next));
      };
      transition?.skipTransition();
      if (reduceMotion() || !document.startViewTransition || document.querySelector('dialog[open]') ||
        window.scrollY > 32 || (positions.get(nextEntry) ?? 0) > 32) {
        apply();
        return;
      }
      const root = document.documentElement;
      root.dataset.routeMotion = '';
      const current = document.startViewTransition(apply);
      transition = current;
      // Skipping before capture rejects ready even though the route update still runs.
      void current.ready.catch(() => {});
      const finish = () => { if (transition === current) delete root.dataset.routeMotion; };
      void current.finished.then(finish, finish);
    };
    history.scrollRestoration = 'manual';
    window.addEventListener('hashchange', change);
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    const stopMotion = () => transition?.skipTransition();
    preference.addEventListener('change', stopMotion);
    window.addEventListener('pointerdown', stopMotion, true);
    window.addEventListener('keydown', stopMotion, true);
    window.addEventListener('wheel', stopMotion, { passive: true });
    return () => {
      active = false;
      window.removeEventListener('hashchange', change);
      preference.removeEventListener('change', stopMotion);
      window.removeEventListener('pointerdown', stopMotion, true);
      window.removeEventListener('keydown', stopMotion, true);
      window.removeEventListener('wheel', stopMotion);
      clearTimeout(toastTimer.current);
      stopMotion();
    };
  }, []);
  useLayoutEffect(() => {
    let observer: ResizeObserver | undefined;
    const stopRestoring = () => {
      observer?.disconnect();
      window.removeEventListener('pointerdown', stopRestoring, true);
      window.removeEventListener('keydown', stopRestoring, true);
      window.removeEventListener('wheel', stopRestoring, true);
    };
    if (routeName !== 'reader') {
      const top = routeScroll.current;
      const main = mainRef.current;
      window.scrollTo(0, top);
      if (main && window.scrollY < top - 1) {
        observer = new ResizeObserver(() => {
          if (document.documentElement.scrollHeight - window.innerHeight < top - 1) return;
          stopRestoring();
          window.scrollTo(0, top);
        });
        observer.observe(main);
        window.addEventListener('pointerdown', stopRestoring, true);
        window.addEventListener('keydown', stopRestoring, true);
        window.addEventListener('wheel', stopRestoring, { capture: true, passive: true });
      }
    } else if (route.id) {
      setActiveReader(route.id);
      sessionStorage.setItem('press-reader-active', route.id);
    }
    if (movedBetweenRoutes.current) {
      movedBetweenRoutes.current = false;
      if (!mainRef.current?.contains(document.activeElement)) mainRef.current?.focus({ preventScroll: true });
    }
    if (routeName === 'settings') {
      const heading = route.section === 'ai' ? 'ai-settings-heading' : route.section === 'consent' ?
        'ai-consent-settings-heading' : route.section === 'reading' ? 'reading-settings-heading' : undefined;
      const target = heading && document.getElementById(heading);
      if (target) target.focus();
    }
    return stopRestoring;
  }, [route]);
  useEffect(() => {
    const controller = new AbortController();
    void api<Preferences>('/preferences', { signal: controller.signal }).then((saved) => {
      if (!controller.signal.aborted && !changedPrefs.current) setPrefs(saved);
    }).catch(() => {});
    return () => controller.abort();
  }, []);
  useLayoutEffect(() => {
    const root = document.documentElement;
    const change = animateTheme.current && !reduceMotion();
    animateTheme.current = false;
    root.toggleAttribute('data-theme-changing', change);
    root.dataset.theme = prefs.theme;
    try { localStorage.setItem('press-reader-theme', prefs.theme); } catch { /* Storage is optional. */ }
    if (!change) return;
    let active = true;
    const frame = requestAnimationFrame(() => {
      void Promise.allSettled(document.body.getAnimations().map((animation) => animation.finished)).then(() => {
        if (active) root.removeAttribute('data-theme-changing');
      });
    });
    return () => { active = false; cancelAnimationFrame(frame); };
  }, [prefs.theme]);

  function savePreferences(preferences: Preferences) {
    changedPrefs.current = true;
    animateTheme.current = document.documentElement.dataset.theme !== preferences.theme;
    setPrefs(preferences);
    const saved = prefQueue.current.then(() =>
      api<void>('/preferences', { method: 'PUT', body: preferences, keepalive: true }));
    prefQueue.current = saved.catch(() => {});
    return saved;
  }

  return <>
    <a className="skip-link" href="#main-content" onClick={(event) => {
      event.preventDefault(); mainRef.current?.focus();
    }}>跳到正文</a>
    <header className="masthead">
      <a className="brand" href="#shelf">外刊学习助手</a>
      <nav aria-label="主导航">
        {navigation.map(([key, label]) => <a key={key} href={'#' + key}
          aria-current={routeName === key ? 'page' : routeName === 'import' && key === 'shelf' ? 'location' : undefined}>{label}</a>)}
      </nav>
    </header>
    <main ref={mainRef} id="main-content" tabIndex={-1}>
      <div className="page-content">
      {routeName === 'shelf' && <Shelf notify={notify} onRemoved={(id) => {
        if (activeReader === id) {
          setActiveReader('quick-start');
          sessionStorage.removeItem('press-reader-active');
        }
      }} />}
      {routeName === 'import' && <ImportPage key={route.id ?? 'pdf'} initialMode={route.id === 'text' ? 'text' : 'pdf'} notify={notify} />}
      {routeName === 'reader' && <ReaderRoute key={readerId + ':' + route.position + ':' + route.page} id={readerId}
        initialPosition={route.position} initialPage={route.page} preferences={prefs} savePreferences={savePreferences} notify={notify} />}
      {routeName === 'words' && <WordsPage />}
      {routeName === 'calendar' && <CalendarPage key={route.day} day={route.day} />}
      {routeName === 'settings' && <SettingsPage preferences={prefs} onChange={savePreferences} />}
      </div>
    </main>
    <div className={'toast' + (statusVisible ? ' visible' : '')} aria-hidden="true">{status}</div>
    <div className="screen-reader-only" role="status">{statusVisible ? status : ''}</div>
  </>;
}

createRoot(document.getElementById('root')!).render(<App />);
