// The app shell: navigation around the list pages; songs and lessons take the whole screen.
import { useEffect, useRef, type ReactNode } from 'react';
import { useRoute, type Route } from './lib/router';
import { Courses } from './pages/Courses';
import { FreePlay } from './pages/FreePlay';
import { Home } from './pages/Home';
import { LessonPage } from './pages/LessonPage';
import { SightPage } from './pages/SightPage';
import { Options } from './pages/Options';
import { PlayPage } from './pages/PlayPage';
import { Songs } from './pages/Songs';
import { Teacher } from './pages/Teacher';
import { Trainer } from './pages/Trainer';
import { CourseIcon, FreeIcon, HomeIcon, OptionsIcon, SongsIcon, TeacherIcon, TrainerIcon } from './ui/Icons';
import { UpdateNotice } from './ui/Install';

interface NavItem {
  hash: string;
  page: Route['page'];
  label: string;
  short?: string;
  icon: ReactNode;
}

const NAV: NavItem[] = [
  { hash: 'home', page: 'home', label: 'Home', icon: <HomeIcon /> },
  { hash: 'songs', page: 'songs', label: 'Songs', icon: <SongsIcon /> },
  { hash: 'courses', page: 'courses', label: 'Course', icon: <CourseIcon /> },
  { hash: 'trainer', page: 'trainer', label: 'Trainer', icon: <TrainerIcon /> },
  { hash: 'free-play', page: 'free', label: 'Free play', icon: <FreeIcon /> },
  { hash: 'teacher', page: 'teacher', label: 'Teacher', icon: <TeacherIcon /> },
  { hash: 'options', page: 'options', label: 'Options', icon: <OptionsIcon /> },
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
      <a className="brand" href="#home">
        <Logo />
        <span>Keyfall</span>
      </a>
      <ul>
        {NAV.map((n) => (
          <li key={n.hash}>
            <a href={`#${n.hash}`} aria-current={page === n.page ? 'page' : undefined}>
              {n.icon}
              <span className="nav-long">{n.label}</span>
              <span className="nav-short" aria-hidden="true">
                {n.short ?? n.label}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function pageFor(route: Route): ReactNode {
  switch (route.page) {
    case 'home':
      return <Home />;
    case 'songs':
      return <Songs />;
    case 'courses':
      return <Courses />;
    case 'trainer':
      return <Trainer />;
    case 'free':
      return <FreePlay />;
    case 'teacher':
      return <Teacher />;
    case 'options':
      return <Options />;
    case 'play':
      return <PlayPage id={route.id} />;
    case 'lesson':
      return <LessonPage id={route.id} />;
    case 'sight':
      return <SightPage id={route.id} />;
  }
}

const TITLES: Record<Route['page'], string> = {
  home: 'Keyfall',
  songs: 'Songs · Keyfall',
  courses: 'Course · Keyfall',
  trainer: 'Trainer · Keyfall',
  free: 'Free play · Keyfall',
  teacher: 'Teacher · Keyfall',
  options: 'Options · Keyfall',
  play: 'Keyfall',
  lesson: 'Keyfall',
  sight: 'Sight-reading · Keyfall',
};

export function App() {
  const route = useRoute();
  const full = route.page === 'play' || route.page === 'lesson' || route.page === 'sight';
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);
  const key = route.page + ('id' in route ? `-${route.id}` : '');

  useEffect(() => {
    document.title = TITLES[route.page];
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
