// The app shell: navigation around the list pages; practice takes the whole screen.
import { useEffect, useRef, type ReactNode } from 'react';
import { isFull, useRoute, type Route } from './lib/router';
import { DoPage, PlayPage } from './pages/DoPage';
import { FilmPage } from './pages/FilmPage';
import { LessonPage } from './pages/LessonPage';
import { NowPage } from './pages/NowPage';
import { Options } from './pages/Options';
import { Path } from './pages/Path';
import { Progress } from './pages/Progress';
import { TakePage } from './pages/TakePage';
import { TestPage } from './pages/TestPage';
import { Today } from './pages/Today';
import { OptionsIcon, PathIcon, ProgressIcon, TodayIcon } from './ui/Icons';
import { UpdateNotice } from './ui/Install';
import { useSoundFromTaps } from './ui/sound';

interface NavItem {
  page: Route['page'];
  label: string;
  icon: ReactNode;
}

const NAV: NavItem[] = [
  { page: 'today', label: 'Today', icon: <TodayIcon /> },
  { page: 'path', label: 'Path', icon: <PathIcon /> },
  { page: 'progress', label: 'Progress', icon: <ProgressIcon /> },
  { page: 'options', label: 'Options', icon: <OptionsIcon /> },
];

function Logo() {
  return (
    <svg className="logo" width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
      <rect x="1" y="1" width="26" height="26" rx="7" className="logo-bg" />
      <rect x="7" y="6" width="4" height="10" rx="2" className="logo-r" />
      <rect x="17" y="9" width="4" height="7" rx="2" className="logo-l" />
      <path d="M5 19.5h18" className="logo-line" />
    </svg>
  );
}

function Nav({ page }: { page: Route['page'] }) {
  return (
    <nav className="nav" aria-label="Main">
      <a className="brand" href="#today">
        <Logo />
        <span>Keyfall</span>
      </a>
      <ul>
        {NAV.map((n) => (
          <li key={n.page}>
            <a href={`#${n.page}`} aria-current={page === n.page ? 'page' : undefined}>
              {n.icon}
              <span>{n.label}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function pageFor(route: Route): ReactNode {
  switch (route.page) {
    case 'today':
      return <Today />;
    case 'path':
      return <Path />;
    case 'progress':
      return <Progress key={String(route.teacher)} teacher={route.teacher} />;
    case 'options':
      return <Options />;
    case 'now':
      return <NowPage id={route.id} />;
    case 'lesson':
      return <LessonPage id={route.id} />;
    case 'play':
      return <PlayPage id={route.id} />;
    case 'do':
      return <DoPage id={route.id} />;
    case 'test':
      return <TestPage id={route.id} />;
    case 'take':
      return <TakePage id={route.id} />;
    case 'film':
      return <FilmPage id={route.id} />;
  }
}

const TITLES: Partial<Record<Route['page'], string>> = {
  path: 'Path · Keyfall',
  progress: 'Progress · Keyfall',
  options: 'Options · Keyfall',
  test: 'Test · Keyfall',
};

export function App() {
  const route = useRoute();
  const full = isFull(route);
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);
  const key = route.page + ('id' in route ? `-${route.id}` : '');
  useSoundFromTaps();

  useEffect(() => {
    document.title = TITLES[route.page] ?? 'Keyfall';
    if (first.current) {
      first.current = false;
      return;
    }
    // A new page starts at the top, and screen readers start at its content.
    const el = main.current;
    if (el) {
      el.scrollTop = 0;
      el.focus({ preventScroll: true });
    }
  }, [key, route.page]);

  if (full) {
    return (
      <div className="app full" key={key}>
        {pageFor(route)}
      </div>
    );
  }
  return (
    <div className="app">
      <Nav page={route.page} />
      <main className="main" ref={main} tabIndex={-1}>
        {pageFor(route)}
      </main>
      <UpdateNotice />
    </div>
  );
}
