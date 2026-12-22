// What a video shows of the hands and the body: angles between the joints the models find
// (models.ts) in a picture taken from the side, and what to change when they stay outside
// the range of comfortable playing. The ranges are Keyfall's own and wide, as players differ
// and the models are off by some degrees: what falls outside shows plainly in the picture.
import type { Look, View } from './views';

/** A joint in the picture: x to the right and y down, in picture heights, and how sure the model is that it shows. */
export interface Joint {
  x: number;
  y: number;
  seen: number;
}

/** Why a picture can't be read: nobody there, too far off, cut off at an edge, or not seen from the side. */
export type Problem = 'none' | 'far' | 'cut' | 'turned';

export type CheckId = 'wrist' | 'knuckles' | 'fingers' | 'stray' | 'seat' | 'reach' | 'back' | 'head';

/** Which side of its range a value falls on. */
export type Side = 'low' | 'high';

export interface Fault {
  title: string;
  fix: string;
}

export interface Check {
  id: CheckId;
  /** What it comes to when it is right. */
  good: string;
  /** The range that passes: degrees, or for `stray` a share of the hand's length. */
  range: [number, number];
  low?: Fault;
  high?: Fault;
}

// In the order to work on them: what comes first throws off what follows.
export const HAND_CHECKS: Check[] = [
  {
    id: 'wrist',
    good: 'Wrist level',
    // From the wrist up to the knuckles.
    range: [-15, 30],
    low: { title: 'Your wrist is high', fix: 'Let it down until the back of your hand is level. If it stays high, the bench may be too high.' },
    high: { title: 'Your wrist sinks', fix: 'Float it up until the back of your hand is level. With the wrist hanging, the fingers have to do all the work.' },
  },
  {
    id: 'knuckles',
    good: 'Knuckles up',
    // How far the fingers turn down at the knuckles.
    range: [-5, 95],
    low: { title: 'Your knuckles cave in', fix: 'Round your hand as if it held an orange, with the knuckles as its highest point, and keep that shape as each finger presses.' },
  },
  {
    id: 'fingers',
    good: 'Fingers curved',
    // How far they bend at their two joints together.
    range: [30, 135],
    low: { title: 'Your fingers lie flat', fix: 'Curve them so that each one plays on its tip, next to the nail.' },
    high: { title: 'Your fingers curl in', fix: 'Open them a little, so that the tips play and not the nails.' },
  },
  {
    id: 'stray',
    good: 'Fingers close to the keys',
    // How far the highest fingertip is above its knuckle.
    range: [-Infinity, 0.12],
    high: { title: 'A finger points up', fix: 'Let the fingers that wait rest on their keys. Play slowly enough that none of them lifts.' },
  },
];

export const BODY_CHECKS: Check[] = [
  {
    id: 'seat',
    good: 'Forearms level',
    // From the elbow up to the wrist.
    range: [-25, 25],
    low: { title: 'You sit high', fix: 'Lower the bench until your forearms are level with the keys.' },
    high: { title: 'You sit low', fix: 'Raise the bench, or put a firm cushion on it, until your forearms are level with the keys.' },
  },
  {
    id: 'reach',
    good: 'A good distance from the keys',
    // The angle inside the elbow.
    range: [70, 140],
    low: { title: 'You sit close', fix: 'Move the bench back until your elbows are just in front of your body and free to move.' },
    high: { title: 'You have to reach', fix: 'Move the bench forward until your elbows bend and hang just in front of your body.' },
  },
  {
    id: 'back',
    good: 'Back upright',
    // From the hip to the shoulder, forward of upright.
    range: [-10, 25],
    low: { title: 'You lean back', fix: 'Sit on the front half of the bench with both feet on the floor, tall and a touch forward.' },
    high: { title: 'You lean over the keys', fix: 'Sit tall on the front half of the bench. If you have to lean to reach the keys, move the bench forward.' },
  },
  {
    id: 'head',
    good: 'Head over your shoulders',
    // From the shoulder to the ear, forward of upright.
    range: [-Infinity, 38],
    high: { title: 'Your head hangs forward', fix: 'Look down with your eyes and not your neck, and raise the music to eye height.' },
  },
];

export const checksOf = (view: View): Check[] => (view === 'body' ? BODY_CHECKS : HAND_CHECKS);

export function checkById(id: string): Check | undefined {
  return [...HAND_CHECKS, ...BODY_CHECKS].find((c) => c.id === id);
}

export type Values = Partial<Record<CheckId, number>>;

const DEG = 180 / Math.PI;
const dist = (a: Joint, b: Joint) => Math.hypot(a.x - b.x, a.y - b.y);
/** Degrees above the horizontal from a to b, for a player who faces `dir`. */
const slope = (a: Joint, b: Joint, dir: number) => Math.atan2(a.y - b.y, (b.x - a.x) * dir) * DEG;
const turn = (from: number, to: number) => ((((from - to + 180) % 360) + 360) % 360) - 180;
const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
const middle = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];

// The hand model's joints: the wrist, then four for each finger from the thumb on.
const KNUCKLES = [5, 9, 13, 17];
const knucklesOf = (j: Joint[]): Joint => ({ x: mean(KNUCKLES.map((k) => j[k].x)), y: mean(KNUCKLES.map((k) => j[k].y)), seen: 1 });
/** 1 for a hand that points right in the picture, -1 for one that points left. */
const pointing = (j: Joint[]) => Math.sign(mean(KNUCKLES.map((k) => j[k + 3].x)) - j[0].x) || 1;
/** How far a finger turns down at its knuckle, and how far it bends beyond it. */
const atKnuckle = (j: Joint[], k: number, dir: number) => turn(slope(j[0], j[k], dir), slope(j[k], j[k + 1], dir));
const curve = (j: Joint[], k: number, dir: number) => turn(slope(j[k], j[k + 1], dir), slope(j[k + 2], j[k + 3], dir));
/** How much of the picture's height the hand has to span. */
const HAND_SPAN = 0.18;

/** The angles of a hand seen from its side, or why they can't be read. */
export function readHand(j: Joint[] | null, aspect: number): Values | Problem {
  if (!j) return 'none';
  const xs = j.map((p) => p.x);
  const ys = j.map((p) => p.y);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  if (left < 0 || top < 0 || right > aspect || bottom > 1) return 'cut';
  if (Math.max(right - left, bottom - top) < HAND_SPAN) return 'far';
  const wrist = j[0];
  const size = dist(wrist, j[9]);
  // From above, the hand is about as wide across the knuckles as it is long.
  if (dist(j[5], j[17]) > 0.95 * size) return 'turned';
  const dir = pointing(j);
  const knuckles = knucklesOf(j);
  if ((knuckles.x - wrist.x) * dir <= 0) return 'turned';
  return {
    wrist: slope(wrist, knuckles, dir),
    knuckles: middle(KNUCKLES.map((k) => atKnuckle(j, k, dir))),
    fingers: middle(KNUCKLES.map((k) => curve(j, k, dir))),
    stray: Math.max(...KNUCKLES.map((k) => (j[k].y - j[k + 3].y) / size)),
  };
}

// The body model's joints on the player's left; those on the right come one later.
const EAR = 7;
const SHOULDER = 11;
const ELBOW = 13;
const WRIST = 15;
const HIP = 23;
/** Less sure than this, a joint is hidden or out of the picture. */
const SEEN = 0.5;
/** How much of the picture's height the back has to span. */
const BACK_SPAN = 0.16;

/** The side nearer to the camera: 0 for the player's left, 1 for the right. */
const nearSide = (j: Joint[]): 0 | 1 => (j[ELBOW + 1].seen + j[WRIST + 1].seen >= j[ELBOW].seen + j[WRIST].seen ? 1 : 0);

/** The ear, shoulder, elbow, wrist and hip on that side. */
const sideOf = (j: Joint[]) => [EAR, SHOULDER, ELBOW, WRIST, HIP].map((k) => j[k + nearSide(j)]);
/** 1 for a player who faces right in the picture, -1 for one who faces left. */
const facing = (j: Joint[]) => Math.sign(j[0].x - (j[EAR].x + j[EAR + 1].x) / 2) || 1;

/** The angles of a player seen from the side, or why they can't be read. */
export function readBody(j: Joint[] | null, aspect: number): Values | Problem {
  if (!j) return 'none';
  const [ear, shoulder, elbow, wrist, hip] = sideOf(j);
  const all = [ear, shoulder, elbow, wrist, hip];
  if (all.some((p) => p.seen < SEEN || p.x < 0 || p.x > aspect || p.y < 0 || p.y > 1)) return 'cut';
  // The model draws a whole body even when it sees a part of one, so what it draws has to make sense.
  const back = dist(shoulder, hip);
  const upper = dist(shoulder, elbow) / back;
  const fore = dist(elbow, wrist) / back;
  if (ear.y > shoulder.y || shoulder.y > hip.y || upper < 0.35 || upper > 0.95 || fore < 0.25 || fore > 0.9) return 'cut';
  if (back < BACK_SPAN) return 'far';
  const dir = facing(j);
  if (Math.abs(j[SHOULDER].x - j[SHOULDER + 1].x) > 0.45 * back || (wrist.x - shoulder.x) * dir <= 0) return 'turned';
  return {
    seat: slope(elbow, wrist, dir),
    reach: Math.abs(turn(slope(elbow, shoulder, dir), slope(elbow, wrist, dir))),
    back: 90 - slope(hip, shoulder, dir),
    head: 90 - slope(shoulder, ear, dir),
  };
}

export const readPicture = (view: View, joints: Joint[] | null, aspect: number) => (view === 'body' ? readBody : readHand)(joints, aspect);

/** Whether a picture shows someone at the keys, and not still walking up to them. */
export const atKeys = (view: View, values: Values): boolean => view !== 'body' || (Math.abs(values.seat!) < 60 && values.reach! < 160);

/** The lines to draw on a picture. */
export function linesOf(view: View, j: Joint[]): Joint[][] {
  if (view !== 'body') return [[0, ...KNUCKLES, 0], [0, 1, 2, 3, 4], ...KNUCKLES.map((k) => [k, k + 1, k + 2, k + 3])].map((line) => line.map((i) => j[i]));
  const [ear, shoulder, elbow, wrist, hip] = sideOf(j);
  return [[ear, shoulder, hip], [shoulder, elbow, wrist]];
}

/** What a check is about in a picture, and the line it would follow if it were level or upright. */
export function markOf(check: CheckId, j: Joint[]): { part: Joint[]; ideal?: [Joint, Joint] } {
  const by = (f: (k: number) => number) => [...KNUCKLES].sort((a, b) => f(a) - f(b));
  const level = (a: Joint, b: Joint, dir: number): [Joint, Joint] => [a, { ...a, x: a.x + dir * dist(a, b) }];
  const upright = (a: Joint, b: Joint): [Joint, Joint] => [a, { ...a, y: a.y - dist(a, b) }];
  switch (check) {
    case 'wrist':
      return { part: [j[0], knucklesOf(j)], ideal: level(j[0], knucklesOf(j), pointing(j)) };
    case 'knuckles': {
      const k = by((k) => atKnuckle(j, k, pointing(j)))[2];
      return { part: [j[0], j[k], j[k + 1]] };
    }
    case 'fingers': {
      const k = by((k) => curve(j, k, pointing(j)))[2];
      return { part: j.slice(k, k + 4) };
    }
    case 'stray': {
      const k = by((k) => j[k].y - j[k + 3].y)[3];
      return { part: j.slice(k, k + 4) };
    }
  }
  const [ear, shoulder, elbow, wrist, hip] = sideOf(j);
  switch (check) {
    case 'seat':
      return { part: [elbow, wrist], ideal: level(elbow, wrist, facing(j)) };
    case 'reach':
      return { part: [shoulder, elbow, wrist] };
    case 'back':
      return { part: [hip, shoulder], ideal: upright(hip, shoulder) };
    case 'head':
      return { part: [shoulder, ear], ideal: upright(shoulder, ear) };
  }
}

/** One picture of a video, `at` seconds in. */
export interface Frame {
  at: number;
  joints: Joint[] | null;
}

export interface Verdict {
  check: CheckId;
  /** The side its value was off to for much of the video, or null when it was right. */
  off: Side | null;
  /** The share of the video it was off for. */
  share: number;
  /** The frame that shows it best. */
  frame: number;
}

/** Off for more of the video than this, something is worth changing. */
const OFTEN = 0.35;
/** Frames, and the share of all, that have to be readable for a verdict. */
const ENOUGH = { frames: 20, share: 0.4 };

/** What a video shows, or why most of it can't be read. */
export function judge(view: View, frames: Frame[], aspect: number): Verdict[] | Problem {
  const read = frames.map((f) => readPicture(view, f.joints, aspect));
  const good = read.flatMap((r, i) => (typeof r === 'string' ? [] : [{ i, values: r }]));
  if (good.length < ENOUGH.frames || good.length < ENOUGH.share * frames.length) {
    const count = new Map<Problem, number>();
    for (const r of read) if (typeof r === 'string') count.set(r, (count.get(r) ?? 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'none';
  }
  return checksOf(view).map(({ id, range: [lo, hi] }) => {
    const values = good.map(({ i, values }) => ({ i, v: values[id]! })).sort((a, b) => a.v - b.v);
    const low = values.filter((x) => x.v < lo);
    const high = values.filter((x) => x.v > hi);
    const off = low.length > high.length ? low : high;
    const share = off.length / values.length;
    const shown = share > OFTEN ? off : values;
    return { check: id, off: share > OFTEN ? (off === low ? 'low' : 'high') : null, share, frame: shown[shown.length >> 1].i };
  });
}

/** What a film showed, as progress keeps it. */
export const lookOf = (view: View, verdicts: Verdict[], on: string): Look => ({
  on,
  view,
  good: verdicts.filter((v) => !v.off).map((v) => v.check),
  fix: verdicts.filter((v) => v.off).map((v) => `${v.check}-${v.off}`),
});

/** What to change, from an entry of a look's `fix`. */
export function faultOf(fix: string): Fault | undefined {
  const [id, side] = fix.split('-');
  return checkById(id)?.[side as Side];
}
