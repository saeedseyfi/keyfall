import { describe, expect, it } from 'vitest';
import { BODY_CHECKS, HAND_CHECKS, atKeys, checkById, faultOf, judge, linesOf, lookOf, markOf, readBody, readHand, type Frame, type Joint, type Values } from './checks';

const DEG = Math.PI / 180;
const at = (x: number, y: number, seen = 1): Joint => ({ x, y, seen });
const from = (p: Joint, degrees: number, length: number, dir = 1): Joint => at(p.x + dir * Math.cos(degrees * DEG) * length, p.y - Math.sin(degrees * DEG) * length);
const ASPECT = 16 / 9;

interface Hand {
  /** Degrees from the wrist up to the knuckles. */
  back?: number;
  /** How far the fingers turn down at the knuckles, then at each of their two joints. */
  knuckle?: number;
  bend?: number;
  /** One finger held up instead. */
  up?: boolean;
  dir?: 1 | -1;
  scale?: number;
  start?: Joint;
}

/** A hand seen from its side, its fingers nearly behind one another. */
function hand({ back = 10, knuckle = 35, bend = 35, up = false, dir = 1, scale = 1, start = at(dir > 0 ? 0.5 : 1.2, 0.5) }: Hand = {}): Joint[] {
  const thumb = [1, 2, 3, 4].map((i) => from(start, -30, 0.05 * i * scale, dir));
  const fingers = [0, 1, 2, 3].flatMap((f) => {
    const mcp = from(start, back - 4 * f, (0.2 - 0.01 * f) * scale, dir);
    const slope = back - (up && f === 1 ? -40 : knuckle);
    const curl = up && f === 1 ? 0 : bend;
    const pip = from(mcp, slope, 0.08 * scale, dir);
    const dip = from(pip, slope - curl, 0.05 * scale, dir);
    return [mcp, pip, dip, from(dip, slope - 2 * curl, 0.04 * scale, dir)];
  });
  return [start, ...thumb, ...fingers];
}

interface Body {
  /** Degrees from the elbow up to the wrist. */
  fore?: number;
  /** Degrees the upper arm swings forward of hanging straight down. */
  upper?: number;
  lean?: number;
  head?: number;
  dir?: 1 | -1;
  /** Distance between the shoulders in the picture: small from the side. */
  wide?: number;
  scale?: number;
  seen?: number;
}

/** A player seen from the side. */
function body({ fore = 0, upper = 15, lean = 5, head = 15, dir = 1, wide = 0.02, scale = 1, seen = 1 }: Body = {}): Joint[] {
  const j = Array.from({ length: 33 }, () => at(0.8, 0.5, 0));
  const hip = at(0.8, 0.8);
  const shoulder = from(hip, 90 - lean, 0.35 * scale, dir);
  const ear = from(shoulder, 90 - head, 0.15 * scale, dir);
  const elbow = from(shoulder, -90 + upper, 0.2 * scale, dir);
  const wrist = from(elbow, fore, 0.17 * scale, dir);
  j[0] = at(ear.x + dir * 0.06, ear.y + 0.01);
  // The side turned to the camera, then the one behind it.
  const near = dir > 0 ? 1 : 0;
  for (const [i, p] of [[7, ear], [11, shoulder], [13, elbow], [15, wrist], [23, hip]] as const) {
    j[i + near] = { ...p, seen };
    j[i + 1 - near] = { ...p, x: p.x + (i === 11 ? wide : 0), seen: 0.2 };
  }
  return j;
}

const values = (r: Values | string) => {
  if (typeof r === 'string') throw new Error(r);
  return r;
};

describe('a hand from its side', () => {
  it('reads its angles, whichever way it points', () => {
    for (const dir of [1, -1] as const) {
      const v = values(readHand(hand({ dir }), ASPECT));
      expect(v.wrist).toBeCloseTo(4, 0);
      expect(v.fingers).toBeCloseTo(70, 0);
      expect(v.knuckles).toBeGreaterThan(20);
      expect(v.knuckles).toBeLessThan(40);
      expect(v.stray).toBeLessThan(0);
    }
  });

  it('is in range when it is round, and out of it when it is not', () => {
    const off = (h: Hand) => {
      const v = values(readHand(hand(h), ASPECT));
      return HAND_CHECKS.filter((c) => v[c.id]! < c.range[0] || v[c.id]! > c.range[1]).map((c) => c.id);
    };
    expect(off({})).toEqual([]);
    expect(off({ back: 45, knuckle: 60 })).toEqual(['wrist']);
    expect(off({ back: -20, knuckle: 10 })).toEqual(['wrist']);
    expect(off({ knuckle: -20, bend: 60 })).toContain('knuckles');
    expect(off({ bend: 5 })).toEqual(['fingers']);
    expect(off({ up: true })).toEqual(['stray']);
  });

  it('says why a picture can’t be read', () => {
    expect(readHand(null, ASPECT)).toBe('none');
    expect(readHand(hand({ scale: 0.4 }), ASPECT)).toBe('far');
    expect(readHand(hand({ start: at(1.5, 0.5) }), ASPECT)).toBe('cut');
    // From above, the knuckles lie side by side across the picture.
    const above = hand();
    [5, 9, 13, 17].forEach((k, i) => (above[k] = at(0.7, 0.4 + 0.075 * i)));
    expect(readHand(above, ASPECT)).toBe('turned');
  });
});

describe('a player from the side', () => {
  it('reads the angles, whichever way they face', () => {
    for (const dir of [1, -1] as const) {
      const v = values(readBody(body({ dir, fore: 12, lean: 8, head: 20 }), ASPECT));
      expect(v.seat).toBeCloseTo(12, 5);
      expect(v.back).toBeCloseTo(8, 5);
      expect(v.head).toBeCloseTo(20, 5);
      // The upper arm leans back from the elbow by 15 degrees, and the forearm rises by 12.
      expect(v.reach).toBeCloseTo(105 - 12, 5);
    }
  });

  it('is in range when they sit well, and out of it when not', () => {
    const off = (b: Body) => {
      const v = values(readBody(body(b), ASPECT));
      return BODY_CHECKS.filter((c) => v[c.id]! < c.range[0] || v[c.id]! > c.range[1]).map((c) => `${c.id}-${v[c.id]! < c.range[0] ? 'low' : 'high'}`);
    };
    expect(off({})).toEqual([]);
    expect(off({ fore: 35 })).toContain('seat-high');
    expect(off({ fore: -35 })).toContain('seat-low');
    expect(off({ upper: 65, fore: 5 })).toContain('reach-high');
    expect(off({ upper: -10, fore: 20 })).toContain('reach-low');
    expect(off({ lean: 35 })).toEqual(['back-high']);
    expect(off({ lean: -15 })).toEqual(['back-low']);
    expect(off({ head: 50 })).toEqual(['head-high']);
  });

  it('turns down pictures that show too little, or not from the side', () => {
    expect(readBody(null, ASPECT)).toBe('none');
    expect(readBody(body({ seen: 0.3 }), ASPECT)).toBe('cut');
    expect(readBody(body({ scale: 0.4 }), ASPECT)).toBe('far');
    expect(readBody(body({ wide: 0.25 }), ASPECT)).toBe('turned');
  });

  it('knows someone at the keys from someone standing by', () => {
    expect(atKeys('body', values(readBody(body(), ASPECT)))).toBe(true);
    expect(atKeys('body', { seat: -80, reach: 172, back: 2, head: 10 })).toBe(false);
  });
});

describe('a film', () => {
  const film = (n: number, joints: (i: number) => Joint[] | null): Frame[] => Array.from({ length: n }, (_, i) => ({ at: i / 10, joints: joints(i) }));

  it('names what was off for much of it, with a picture that shows it', () => {
    const v = judge('right', film(100, (i) => hand(i < 50 ? { bend: 5 } : {})), ASPECT);
    if (typeof v === 'string') throw new Error(v);
    expect(v.map((x) => x.check)).toEqual(['wrist', 'knuckles', 'fingers', 'stray']);
    const fingers = v[2];
    expect(fingers).toMatchObject({ off: 'low', share: 0.5 });
    expect(fingers.frame).toBeLessThan(50);
    expect(v.filter((x) => x.off).length).toBe(1);
  });

  it('is kept as what was right and what to change', () => {
    const v = judge('left', film(60, () => hand({ dir: -1, bend: 5 })), ASPECT);
    if (typeof v === 'string') throw new Error(v);
    const look = lookOf('left', v, '2026-12-22');
    expect(look).toEqual({ on: '2026-12-22', view: 'left', good: ['wrist', 'knuckles', 'stray'], fix: ['fingers-low'] });
    expect(faultOf(look.fix[0])?.title).toBe('Your fingers lie flat');
    expect(faultOf('gone-low')).toBeUndefined();
  });

  it('lets a moment pass', () => {
    const v = judge('body', film(100, (i) => body(i < 20 ? { lean: 40 } : {})), ASPECT);
    expect(typeof v !== 'string' && v.every((x) => x.off === null)).toBe(true);
  });

  it('isn’t judged when most of it can’t be read, and says why', () => {
    expect(judge('right', film(100, (i) => (i < 30 ? hand() : null)), ASPECT)).toBe('none');
    expect(judge('right', film(100, (i) => (i < 30 ? null : hand({ scale: 0.4 }))), ASPECT)).toBe('far');
    expect(judge('body', [], ASPECT)).toBe('none');
  });
});

describe('what is drawn on a picture', () => {
  it('has lines for every view and a mark for every check', () => {
    expect(linesOf('right', hand())).toHaveLength(6);
    expect(linesOf('body', body()).flat().every((p) => p.seen === 1)).toBe(true);
    for (const c of HAND_CHECKS) expect(markOf(c.id, hand()).part.length, c.id).toBeGreaterThan(1);
    for (const c of BODY_CHECKS) expect(markOf(c.id, body()).part.length, c.id).toBeGreaterThan(1);
    const { part, ideal } = markOf('seat', body({ fore: 30, dir: -1 }));
    expect(ideal![0]).toEqual(part[0]);
    expect(ideal![1].y).toBe(part[0].y);
    expect(ideal![1].x).toBeLessThan(part[0].x);
  });

  it('explains each side of a range that can be left', () => {
    for (const c of [...HAND_CHECKS, ...BODY_CHECKS]) {
      expect(!!c.low, c.id).toBe(c.id !== 'stray' && c.id !== 'head');
      expect(!!c.high, c.id).toBe(c.id !== 'knuckles');
      expect(checkById(c.id)).toBe(c);
    }
  });
});
