// What a teacher sees at a lesson: the practice since the last one, and the same as
// plain text to send them.
import { activityById } from '../content/activities';
import { lessonById } from '../content/course';
import { pathOf } from '../content/path';
import { skillById } from '../content/skills';
import { MARKS, askedOf, lastLook, learnedOn, provenOn, timesOf } from './journey';
import { named } from './names';
import { lastPlayed } from './practice/rounds';
import { dayKey, type Progress } from './store';
import { checkById } from './video/checks';
import { VIEWS, VIEW_NAME, type Look, type View } from './video/views';

export interface PlayedSince {
  id: string;
  title: string;
  /** Good runs, ever, and the different days they were on. */
  times: number;
  days: number;
  /** The last run's score, from 0 to 1. */
  last: number;
}

export interface SinceLesson {
  /** The last lesson's date, or a week ago when there is none. */
  from: string;
  /** Every date from `from` to today. */
  days: string[];
  /** Days with a minute of practice or more. */
  practised: number;
  minutes: number;
  lessons: { id: string; title: string }[];
  /** Pieces and exercises played for real, and the other drills, latest first. */
  played: PlayedSince[];
  drills: PlayedSince[];
  learned: { id: string; title: string }[];
  proven: { id: string; title: string }[];
  tests: { unit: string; title: string; marks: number; passed: boolean }[];
  /** What the last film of each view showed. */
  films: { view: View; text: string }[];
}

function datesFrom(from: string, now: Date): string[] {
  const out: string[] = [];
  const today = dayKey(now);
  for (const d = new Date(`${from}T12:00:00`); dayKey(d) <= today; d.setDate(d.getDate() + 1)) out.push(dayKey(d));
  return out;
}

export function sinceLastLesson(p: Progress, now = new Date()): SinceLesson {
  const last = p.teacher.lessons.at(-1)?.on;
  const weekAgo = new Date(now);
  weekAgo.setDate(weekAgo.getDate() - 6);
  const from = last ?? dayKey(weekAgo);
  const days = datesFrom(from, now);
  const seconds = days.map((d) => p.days[d] ?? 0);

  const lessons = Object.entries(p.lessons)
    .filter(([, l]) => l.stars > 0 && l.at && dayKey(new Date(l.at)) >= from)
    .sort(([, a], [, b]) => a.at.localeCompare(b.at))
    .map(([id]) => ({ id, title: lessonById(id)?.lesson.title ?? id }));
  const runs = Object.entries(p.runs)
    .filter(([id, r]) => r.last.on >= from && activityById(id))
    .sort(([, a], [, b]) => b.last.on.localeCompare(a.last.on))
    .map(([id, r]) => ({ id, title: activityById(id)!.title, times: timesOf(r), days: r.good.length, last: r.last.score, plays: ['play', 'sight'].includes(activityById(id)!.kind) }));
  const of = (plays: boolean): PlayedSince[] => runs.filter((r) => r.plays === plays).map(({ plays: _, ...r }) => r);

  return {
    from,
    days,
    practised: seconds.filter((s) => s >= 60).length,
    minutes: Math.round(seconds.reduce((a, b) => a + b, 0) / 60),
    lessons,
    played: of(true),
    drills: of(false),
    learned: askedOf(p).filter((a) => (learnedOn(p, a.id, a.items) ?? '') >= from).map(({ id, title }) => ({ id, title })),
    proven: askedOf(p).filter((a) => (provenOn(p, a.id, a.items) ?? '') >= from).map(({ id, title }) => ({ id, title })),
    tests: Object.entries(p.checks)
      .filter(([, c]) => c.on >= from)
      .map(([unit, c]) => ({ unit, title: pathOf(unit)?.unit.title ?? unit, marks: c.marks, passed: !!c.passed })),
    films: VIEWS.flatMap((view) => {
      const look = lastLook(p.looks, view);
      return look && look.on >= from ? [{ view, text: filmText(look) }] : [];
    }),
  };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A date such as "Mon 14 Dec" in the reader's language. */
export function shortDate(key: string): string {
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${key}T12:00:00`));
}

/** How far something has come: "right 4 times, on 2 days". */
export const rightText = ({ times, days }: Pick<PlayedSince, 'times' | 'days'>) =>
  times ? `right ${times === 1 ? 'once' : `${plural(times, 'time')}, on ${plural(days, 'day')}`}` : 'not right yet';

/** What a film showed: "wrist level, knuckles up; to work on: fingers curved". */
export function filmText(look: Look): string {
  const goods = (ids: string[]) => ids.flatMap((id) => checkById(id.split('-')[0])?.good.toLowerCase() ?? []).join(', ');
  return [goods(look.good), look.fix.length ? `to work on: ${goods(look.fix)}` : ''].filter(Boolean).join('; ');
}

/** The summary as plain text, to paste into a message. */
export function summaryText(p: Progress, now = new Date()): string {
  const s = sinceLastLesson(p, now);
  const t = p.teacher;
  const lines = [
    `Keyfall practice since ${shortDate(s.from)}`,
    `Practised on ${s.practised} of ${plural(s.days.length, 'day')}, ${plural(s.minutes, 'minute')} in all.`,
  ];
  if (s.lessons.length) lines.push(`Lessons finished: ${s.lessons.map((l) => named(l.title)).join(', ')}.`);
  if (s.played.length) lines.push(`Played: ${s.played.map((x) => `${named(x.title)} (${rightText(x)})`).join(', ')}.`);
  for (const { id, title } of t.pieces) {
    const on = lastPlayed(p.rounds[id]);
    if (on && on >= s.from) lines.push(`${named(title)}, on ${shortDate(on)}: ${p.rounds[id][on].filter((m) => m === 'first').length} of ${p.rounds[id][on].length} rounds right on the first go.`);
  }
  if (s.learned.length) lines.push(`Learned: ${s.learned.map((x) => named(x.title)).join(', ')}.`);
  if (s.proven.length) lines.push(`Proven: ${s.proven.map((x) => named(x.title)).join(', ')}.`);
  for (const x of s.tests) lines.push(`Test on ${named(x.title)}: ${x.marks} of ${MARKS.total}, ${x.passed ? 'passed' : 'not passed yet'}.`);
  for (const f of s.films) lines.push(`On video, ${VIEW_NAME[f.view]}: ${f.text}.`);
  if (t.tasks.length) {
    lines.push('Tasks:');
    for (const task of t.tasks) lines.push(`${task.done ? '[x]' : '[ ]'} ${task.text}`);
  }
  const marks = Object.entries(t.marks).flatMap(([id, m]) => {
    const skill = skillById(id);
    return skill ? [`${named(skill.title)} (${m.level === 'secure' ? 'secure' : 'working on it'})`] : [];
  });
  if (marks.length) lines.push(`Marked by the teacher: ${marks.join(', ')}.`);
  return lines.join('\n');
}
