// What a teacher sees at a lesson: the practice since the last one, and the same as
// plain text to send them.
import { lessonById } from '../content/course';
import { skillById } from '../content/skills';
import { songById } from '../content/songs';
import { techniqueById } from '../content/technique';
import { dayKey, type Progress } from './store';

export interface SinceLesson {
  /** The last lesson's date, or a week ago when there is none. */
  from: string;
  /** Every date from `from` to today. */
  days: string[];
  /** Days with a minute of practice or more. */
  practised: number;
  minutes: number;
  lessons: { id: string; title: string; stars: number }[];
  songs: { id: string; title: string; stars: number; plays: number }[];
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
  const after = (iso: string) => Boolean(iso) && dayKey(new Date(iso)) >= from;

  const lessons = Object.entries(p.lessons)
    .filter(([, l]) => l.stars > 0 && after(l.at))
    .sort(([, a], [, b]) => a.at.localeCompare(b.at))
    .map(([id, l]) => ({ id, title: lessonById(id)?.lesson.title ?? id, stars: l.stars }));
  const songs = Object.entries(p.songs)
    .filter(([, s]) => after(s.last))
    .sort(([, a], [, b]) => b.last.localeCompare(a.last))
    .map(([id, s]) => ({ id, title: songById(id)?.title ?? techniqueById(id)?.title ?? id, stars: s.stars, plays: s.plays }));

  return {
    from,
    days,
    practised: seconds.filter((s) => s >= 60).length,
    minutes: Math.round(seconds.reduce((a, b) => a + b, 0) / 60),
    lessons,
    songs,
  };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A date such as "Mon 14 Dec" in the reader's language. */
export function shortDate(key: string): string {
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${key}T12:00:00`));
}

/** The summary as plain text, to paste into a message. */
export function summaryText(p: Progress, now = new Date()): string {
  const s = sinceLastLesson(p, now);
  const t = p.teacher;
  const lines = [
    `Keyfall practice since ${shortDate(s.from)}`,
    `Practised on ${s.practised} of ${plural(s.days.length, 'day')}, ${plural(s.minutes, 'minute')} in all.`,
  ];
  if (s.lessons.length) lines.push(`Course lessons finished: ${s.lessons.map((l) => l.title).join(', ')}.`);
  if (s.songs.length) lines.push(`Pieces played: ${s.songs.map((x) => `${x.title} (${plural(x.stars, 'star')}, ${plural(x.plays, 'play')})`).join(', ')}.`);
  if (t.tasks.length) {
    lines.push('Tasks:');
    for (const task of t.tasks) lines.push(`${task.done ? '[x]' : '[ ]'} ${task.text}`);
  }
  const marks = Object.entries(t.marks).flatMap(([id, m]) => {
    const skill = skillById(id);
    return skill ? [`${skill.title} (${m.level === 'secure' ? 'secure' : 'working on it'})`] : [];
  });
  if (marks.length) lines.push(`Marked by the teacher: ${marks.join(', ')}.`);
  return lines.join('\n');
}
