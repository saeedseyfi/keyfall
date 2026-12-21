import { describe, expect, it } from 'vitest';
import { featuresOf, type Feature } from '../lib/music/features';
import { buildScore } from '../lib/music/parse';
import type { Hand } from '../lib/music/score';
import type { Guide } from '../lib/practice/session';
import { LESSONS, UNITS, lessonById, type Lesson, type Step } from './course';
import { PLAYBACK_LEVELS, RHYTHM_LEVELS, SIGHT_LEVELS } from './drills';
import { SKILLS, skillById } from './skills';

/** The skill a feature of a piece needs. 'none' marks what no skill of the map covers. */
const FEATURE_SKILL: Record<Feature, string> = {
  'four-four': 'rhythm.four-four',
  'three-four': 'rhythm.three-four',
  'two-four': 'rhythm.two-four',
  'six-eight': 'rhythm.six-eight',
  'other-metre': 'none',
  whole: 'rhythm.note-values',
  half: 'rhythm.note-values',
  quarter: 'rhythm.note-values',
  eighth: 'rhythm.eighths',
  sixteenth: 'none',
  'dotted-half': 'rhythm.dotted-half',
  'dotted-quarter': 'rhythm.dotted-quarter',
  'other-value': 'none',
  rest: 'rhythm.rests',
  'eighth-rest': 'rhythm.eighths',
  tie: 'rhythm.ties',
  pickup: 'rhythm.pickup',
  'key-signature': 'read.key-signatures',
  accidental: 'read.accidentals',
  'black-key': 'theory.sharps-flats',
  'both-hands': 'read.grand-staff',
  'held-under': 'tech.hold-under',
  'hands-together': 'tech.hands-together',
  chord: 'read.intervals',
  shift: 'tech.shifts',
  'thumb-under': 'tech.thumb-under',
  'ledger-near': 'read.ledger-c',
  'ledger-far': 'read.wide-range',
  'forte-piano': 'expr.f-p',
  mezzo: 'expr.mf-mp',
  hairpin: 'expr.hairpins',
  staccato: 'expr.articulation',
  accent: 'expr.accents',
  slur: 'expr.articulation',
};

/** What the first piece brings in at once. A black key comes with an accidental or a key signature, so it isn't counted on its own. */
const BASELINE: ReadonlySet<Feature> = new Set(['four-four', 'quarter']);
const UNCOUNTED: ReadonlySet<Feature> = new Set(['black-key']);

const HELP: Record<Guide, number> = { notes: 2, lights: 1, sheet: 0 };

const rhythmHas = (level: number, value: string) => (RHYTHM_LEVELS[level]?.spec.values as readonly string[] | undefined)?.includes(value) ?? false;

/** The steps that exercise each ear, sight-reading and creative skill the app judges. */
const EXERCISED_BY: Record<string, (s: Step) => boolean> = {
  'ear.high-low': (s) => s.kind === 'ear' && s.drill === 'high-low',
  'ear.pulse': (s) => s.kind === 'tap' && !s.echo,
  'ear.step-skip': (s) => s.kind === 'ear' && s.drill === 'step-skip',
  'ear.clapback': (s) => s.kind === 'tap' && !!s.echo,
  'ear.playback-3': (s) => s.kind === 'playback' && PLAYBACK_LEVELS[s.level].spec.span === 3 && !PLAYBACK_LEVELS[s.level].spec.keys.includes('Am'),
  'ear.major-minor': (s) => s.kind === 'ear' && s.drill === 'major-minor',
  'ear.loud-smooth': (s) => s.kind === 'ear' && (s.drill === 'articulation' || s.drill === 'dynamics'),
  'ear.playback-minor': (s) => s.kind === 'playback' && PLAYBACK_LEVELS[s.level].spec.keys.includes('Am'),
  'ear.metre': (s) => s.kind === 'ear' && s.drill === 'metre',
  'ear.pitch-change': (s) => s.kind === 'ear' && s.drill === 'change',
  'ear.changes': (s) => s.kind === 'ear' && s.drill === 'dynamics',
  'ear.thirds': (s) => s.kind === 'ear' && s.drill === 'thirds',
  'ear.clapback-dotted': (s) => s.kind === 'tap' && !!s.echo && rhythmHas(s.level, 'q.e'),
  'ear.playback-5': (s) => s.kind === 'playback' && PLAYBACK_LEVELS[s.level].spec.span === 5,
  'sight.rhythm': (s) => s.kind === 'tap' && !s.echo && rhythmHas(s.level, 'ee'),
  'sight.steps': (s) => s.kind === 'sight' && SIGHT_LEVELS[s.level].stage === 1,
  'sight.keep-going': (s) => s.kind === 'sight',
  'sight.initial': (s) => s.kind === 'sight' && SIGHT_LEVELS[s.level].stage === 2,
  'sight.prep-b': (s) => s.kind === 'sight' && SIGHT_LEVELS[s.level].stage === 3,
  'sight.grade-1': (s) => s.kind === 'sight' && SIGHT_LEVELS[s.level].stage === 4,
  'sight.level-1': (s) => s.kind === 'sight' && SIGHT_LEVELS[s.level].stage === 4,
  'create.improvise': (s) => s.kind === 'improvise' && !s.answer,
  'create.answer': (s) => s.kind === 'improvise' && !!s.answer,
  'create.by-ear': (s) => s.kind === 'find' && !!s.ordered,
  'create.harmonise': (s) => s.kind === 'play' && leftHandChords(s),
};

type PlayStep = Extract<Step, { kind: 'play' }>;

function leftHandChords(step: PlayStep): boolean {
  const left = buildScore(step.song).score.notes.filter((n) => n.hand === 'L');
  return left.some((n, i) => left.some((m, j) => j !== i && m.start === n.start));
}

function featuresOfStep(step: PlayStep): Set<Feature> {
  const hands = step.config?.hands ?? 'both';
  const played: Hand[] = hands === 'both' ? ['R', 'L'] : [hands];
  return featuresOf(step.song, buildScore(step.song).score, played);
}

/** Skills taught before each lesson, and in it. */
function taughtBy(lesson: Lesson): Set<string> {
  const i = LESSONS.indexOf(lesson);
  return new Set(LESSONS.slice(0, i + 1).flatMap((l) => l.teaches));
}

const plays = (l: Lesson) => l.steps.filter((s): s is PlayStep => s.kind === 'play');

describe('course', () => {
  it('has unique lesson ids', () => {
    const ids = LESSONS.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  for (const lesson of LESSONS) {
    it(`${lesson.title} has valid steps`, () => {
      for (const step of lesson.steps) {
        if (step.kind === 'play') {
          const { errors, warnings } = buildScore(step.song);
          expect(errors, step.title).toEqual([]);
          expect(warnings, step.title).toEqual([]);
        }
        if (step.kind === 'quiz') expect(step.options[step.answer]).toBeDefined();
        if (step.kind === 'find') expect(step.targets.length).toBeGreaterThan(0);
        if (step.kind === 'tap') expect(RHYTHM_LEVELS[step.level]).toBeDefined();
        if (step.kind === 'playback') expect(PLAYBACK_LEVELS[step.level]).toBeDefined();
        if (step.kind === 'sight') expect(SIGHT_LEVELS[step.level]).toBeDefined();
      }
    });
  }
});

describe('curriculum', () => {
  it('teaches every skill of the map once', () => {
    const taught = LESSONS.flatMap((l) => l.teaches);
    for (const id of taught) expect(skillById(id), id).toBeDefined();
    const twice = taught.filter((id, i) => taught.indexOf(id) !== i);
    expect(twice).toEqual([]);
    expect(SKILLS.map((s) => s.id).filter((id) => !taught.includes(id))).toEqual([]);
  });

  it('teaches the skills a skill needs before it', () => {
    const taught = new Set<string>();
    for (const lesson of LESSONS) {
      for (const id of lesson.teaches) {
        for (const need of skillById(id)?.needs ?? []) expect(taught.has(need), `${lesson.id}: ${id} needs ${need}`).toBe(true);
        taught.add(id);
      }
    }
  });

  it('teaches each skill in a unit of its stage, with the stages in order', () => {
    for (const unit of UNITS) {
      for (const lesson of unit.lessons) for (const id of lesson.teaches) expect(skillById(id)!.stage, `${lesson.id}: ${id}`).toBeLessThanOrEqual(unit.stage);
    }
    const stages = UNITS.map((u) => u.stage);
    expect(stages).toEqual([...stages].sort());
  });

  it('reviews only skills taught before', () => {
    for (const lesson of LESSONS) {
      const before = new Set(LESSONS.slice(0, LESSONS.indexOf(lesson)).flatMap((l) => l.teaches));
      for (const id of lesson.reviews ?? []) expect(before.has(id), `${lesson.id} reviews ${id}`).toBe(true);
    }
  });

  it('plays only what has been taught', () => {
    for (const lesson of LESSONS) {
      const taught = taughtBy(lesson);
      for (const step of plays(lesson)) {
        for (const f of featuresOfStep(step)) expect(taught.has(FEATURE_SKILL[f]), `${lesson.id}, ${step.title}: ${f} needs ${FEATURE_SKILL[f]}`).toBe(true);
      }
    }
  });

  it('brings in at most one new feature with each piece', () => {
    const seen = new Set<Feature>(BASELINE);
    for (const lesson of LESSONS) {
      for (const step of plays(lesson)) {
        const fresh = [...featuresOfStep(step)].filter((f) => !seen.has(f) && !UNCOUNTED.has(f));
        expect(fresh.length, `${lesson.id}, ${step.title}: ${fresh.join(', ')}`).toBeLessThanOrEqual(1);
        for (const f of featuresOfStep(step)) seen.add(f);
      }
    }
  });

  it('ends each lesson that plays with a run in Play mode', () => {
    for (const lesson of LESSONS) {
      const last = plays(lesson).at(-1);
      if (last) expect(last.config?.mode, lesson.id).toBe('play');
    }
  });

  it('gives no more help as a lesson goes on', () => {
    for (const lesson of LESSONS) {
      const help = lesson.steps.flatMap((s) => (s.kind === 'play' ? [HELP[s.guide ?? 'notes']] : s.kind === 'sight' ? [HELP.sheet] : []));
      for (let i = 1; i < help.length; i++) expect(help[i], `${lesson.id}, step ${i + 1}`).toBeLessThanOrEqual(help[i - 1]);
    }
  });

  it('ends on the sheet alone once reading from the staff is taught', () => {
    const from = LESSONS.indexOf(lessonById(LESSONS.find((l) => l.teaches.includes('read.from-staff'))!.id)!.lesson);
    for (const lesson of LESSONS.slice(from)) {
      const last = plays(lesson).at(-1);
      if (last) expect(last.guide, lesson.id).toBe('sheet');
    }
  });

  it('exercises ear, sight-reading and creative skills with their drills', () => {
    for (const lesson of LESSONS) {
      for (const id of lesson.teaches) {
        const check = EXERCISED_BY[id];
        if (check) expect(lesson.steps.some(check), `${lesson.id}: ${id}`).toBe(true);
      }
    }
  });

  it('has a drill for every ear, sight-reading and creative skill the app judges', () => {
    const judged = SKILLS.filter((s) => (s.strand === 'ear' || s.strand === 'sight' || s.strand === 'creative') && s.judge === 'app');
    expect(judged.map((s) => s.id).filter((id) => !EXERCISED_BY[id])).toEqual([]);
    for (const id of Object.keys(EXERCISED_BY)) expect(skillById(id), id).toBeDefined();
  });
});
