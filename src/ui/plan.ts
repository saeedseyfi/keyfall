// Today's plan as the pages show it.
import { useEffect, useMemo } from 'react';
import { activityById } from '../content/activities';
import { lessonById } from '../content/course';
import { ownById } from '../content/own';
import { PATH, pathOf } from '../content/path';
import { keepPlan, type Block, type DayPlan } from '../lib/journey';
import { named } from '../lib/names';
import { dayKey, savePlan, useProgress, useSettings } from '../lib/store';
import { VIEW_TITLE } from '../lib/video/views';

/** The day's plan, made or added to when it needs to be. */
export function usePlan(): DayPlan {
  const progress = useProgress();
  const { dailyGoal: minutes, film } = useSettings();
  const today = dayKey();
  const practised = (progress.days[today] ?? 0) / 60;
  const plan = useMemo(() => keepPlan(progress.plan, progress, { today, minutes, film }, practised), [progress, minutes, film, today, practised]);
  useEffect(() => savePlan(plan), [plan]);
  return plan;
}

export function blockText(b: Block): { what: string; title: string } {
  switch (b.kind) {
    case 'lesson':
      return { what: 'New lesson', title: named(lessonById(b.lesson)?.lesson.title ?? b.lesson) };
    case 'prove':
      return { what: b.review ? 'Keep it fresh' : 'Play for real', title: named(b.title) };
    case 'piece':
      return { what: ownById(b.piece) ? 'From your teacher' : 'Your piece', title: named(activityById(b.piece)?.title ?? b.piece) };
    case 'test':
      return { what: 'Test', title: `Unit ${PATH.indexOf(pathOf(b.unit)!) + 1}: ${named(pathOf(b.unit)!.unit.title)}` };
    case 'video':
      return { what: 'Film and check', title: VIEW_TITLE[b.view] };
  }
}

export const minutesText = (n: number) => `${Math.max(1, Math.round(n))} min`;
