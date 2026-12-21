import { describe, expect, it } from 'vitest';
import { SKILLS, SOURCES, skillById } from './skills';

describe('skills map', () => {
  it('has unique ids', () => {
    const ids = SKILLS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('needs only skills of the same stage or earlier', () => {
    for (const s of SKILLS) {
      for (const n of s.needs) {
        const need = skillById(n);
        expect(need, `${s.id} needs ${n}`).toBeDefined();
        expect(need!.stage, `${s.id} needs ${n}`).toBeLessThanOrEqual(s.stage);
      }
    }
  });

  it('has no circular needs', () => {
    const state = new Map<string, 'open' | 'done'>();
    const visit = (id: string, path: string[]) => {
      if (state.get(id) === 'done') return;
      expect(state.get(id), [...path, id].join(' > ')).not.toBe('open');
      state.set(id, 'open');
      for (const n of skillById(id)!.needs) visit(n, [...path, id]);
      state.set(id, 'done');
    };
    for (const s of SKILLS) visit(s.id, []);
  });

  it('cites known sources', () => {
    for (const s of SKILLS) for (const r of s.refs) expect(SOURCES[r], `${s.id} cites ${r}`).toBeDefined();
  });

  it('cites every source', () => {
    const cited = new Set(SKILLS.flatMap((s) => s.refs));
    expect(Object.keys(SOURCES).filter((k) => !cited.has(k))).toEqual([]);
  });
});
