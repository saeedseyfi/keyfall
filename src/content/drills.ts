// Settings for the generated drills: ear tests, rhythms to tap, tunes to play back and
// sight-reading pieces, from the first steps to the Grade 1 and Level 1 tests.
import { pick, rng, type EarDrill, type KeyName, type PlaybackSpec, type RhythmSpec, type RhythmValue, type SightSpec } from '../lib/music/generate';
import type { Stage } from './skills';

export const EAR_DRILLS: { drill: EarDrill; label: string }[] = [
  { drill: 'high-low', label: 'Higher or lower' },
  { drill: 'step-skip', label: 'Step or skip' },
  { drill: 'major-minor', label: 'Major or minor' },
  { drill: 'thirds', label: 'Thirds' },
  { drill: 'metre', label: 'Two or three' },
  { drill: 'change', label: 'What changed' },
  { drill: 'dynamics', label: 'Loud or quiet' },
  { drill: 'articulation', label: 'Smooth or detached' },
];

export interface RhythmLevel {
  label: string;
  spec: RhythmSpec;
  bpm: number;
}

export const RHYTHM_LEVELS: RhythmLevel[] = [
  { label: 'The beat', spec: { time: [4, 4], bars: 2, values: ['q'] }, bpm: 80 },
  { label: 'Quarter, half and whole notes', spec: { time: [4, 4], bars: 2, values: ['q', 'h', 'w'] }, bpm: 80 },
  { label: 'Rests', spec: { time: [4, 4], bars: 2, values: ['q', 'h', 'rq'], must: 'rq' }, bpm: 80 },
  { label: 'Eighth notes', spec: { time: [4, 4], bars: 2, values: ['q', 'ee', 'h'], must: 'ee' }, bpm: 80 },
  { label: 'Eighths and rests', spec: { time: [4, 4], bars: 2, values: ['q', 'ee', 'h', 'rq'], must: 'ee' }, bpm: 80 },
  { label: 'Three beats in a bar', spec: { time: [3, 4], bars: 4, values: ['q', 'ee', 'h', 'h.'], must: 'h.' }, bpm: 84 },
  { label: 'Dotted quarter notes', spec: { time: [4, 4], bars: 2, values: ['q', 'ee', 'h', 'q.e'], must: 'q.e' }, bpm: 72 },
];

export const PLAYBACK_LEVELS: { label: string; spec: PlaybackSpec }[] = [
  { label: 'A tune on three notes', spec: { keys: ['C', 'G'], span: 3, starts: [0, 2], length: 4 } },
  { label: 'A tune on three notes, minor too', spec: { keys: ['C', 'G', 'Am'], span: 3, starts: [0, 2], length: 4 } },
  { label: 'A tune on five notes', spec: { keys: ['C', 'G', 'Am'], span: 5, starts: [0, 4], length: 5 } },
];

export interface SightLevel {
  label: string;
  body: string;
  stage: Stage;
  keys: KeyName[];
  hands: SightSpec['hands'][];
  times: [number, number][];
  bars: number;
  values: RhythmValue[];
  leap: number;
  oneWay?: boolean;
  bpm: number;
}

export const SIGHT_LEVELS: SightLevel[] = [
  {
    label: 'Two bars by step',
    body: 'One hand, moving by step in one direction, in C or G.',
    stage: 1,
    keys: ['C', 'G'],
    hands: ['R', 'L'],
    times: [[4, 4]],
    bars: 2,
    values: ['q', 'h'],
    leap: 1,
    oneWay: true,
    bpm: 72,
  },
  {
    label: 'Four bars, one hand',
    body: 'Steps and skips in one hand, in two or three beats a bar.',
    stage: 2,
    keys: ['C', 'G', 'F'],
    hands: ['R', 'L'],
    times: [
      [4, 4],
      [3, 4],
    ],
    bars: 4,
    values: ['q', 'h', 'h.', 'w'],
    leap: 2,
    bpm: 76,
  },
  {
    label: 'Hands take turns',
    body: 'The tune passes from one hand to the other half way, with eighth notes.',
    stage: 3,
    keys: ['C', 'G', 'F', 'Am'],
    hands: ['RL', 'LR'],
    times: [
      [4, 4],
      [3, 4],
    ],
    bars: 4,
    values: ['q', 'h', 'h.', 'ee'],
    leap: 2,
    bpm: 76,
  },
  {
    label: 'Grade 1 style',
    body: 'Four bars between the hands with rests and dotted rhythms, as in the Grade 1 and Level 1 tests.',
    stage: 4,
    keys: ['C', 'G', 'F', 'Am', 'Dm'],
    hands: ['RL', 'LR'],
    times: [
      [4, 4],
      [3, 4],
    ],
    bars: 4,
    values: ['q', 'h', 'h.', 'ee', 'q.e', 'rq'],
    leap: 3,
    bpm: 80,
  },
];

/** The piece settings for a sight-reading level, with the key, hands and metre picked by the seed. */
export function sightSpec(level: SightLevel, seed: number): SightSpec {
  const rand = rng(seed ^ 0x5bd1e995);
  const time = pick(rand, level.times);
  // Values longer than a bar can't be written in it.
  const bar = (time[0] * 4) / time[1];
  const values = level.values.filter((v) => (v === 'w' ? bar >= 4 : true));
  return { key: pick(rand, level.keys), hands: pick(rand, level.hands), time, bars: level.bars, values, leap: level.leap, oneWay: level.oneWay, bpm: level.bpm };
}

/** Stars for a drill from the share it got right: three for nine in ten, two for seven, one for half. */
export function drillStars(share: number): number {
  return share >= 0.9 ? 3 : share >= 0.7 ? 2 : share >= 0.5 ? 1 : 0;
}
