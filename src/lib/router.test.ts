import { describe, expect, it } from 'vitest';
import { isFull, parseHash } from './router';

describe('routes', () => {
  it('read a page, and its id where it has one', () => {
    expect(parseHash('')).toEqual({ page: 'today' });
    expect(parseHash('#path')).toEqual({ page: 'path' });
    expect(parseHash('#lesson-find-c')).toEqual({ page: 'lesson', id: 'find-c' });
    expect(parseHash('#do-tech-pentascale-c-R')).toEqual({ page: 'do', id: 'tech-pentascale-c-R' });
    expect(parseHash('#now')).toEqual({ page: 'now', id: '' });
    expect(parseHash('#now-prove-white-keys')).toEqual({ page: 'now', id: 'prove-white-keys' });
    expect(parseHash('#take-2026-12-21T10:00:00.000Z')).toEqual({ page: 'take', id: '2026-12-21T10:00:00.000Z' });
  });

  it('send links to pages that are gone where their work is done now', () => {
    expect(parseHash('#songs')).toEqual({ page: 'path' });
    expect(parseHash('#courses')).toEqual({ page: 'path' });
    expect(parseHash('#teacher')).toEqual({ page: 'progress', teacher: true });
    for (const old of ['#home', '#trainer', '#free-play', '#nonsense']) expect(parseHash(old)).toEqual({ page: 'today' });
  });

  it('give practice the whole screen', () => {
    expect(isFull(parseHash('#now'))).toBe(true);
    expect(isFull(parseHash('#path'))).toBe(false);
  });
});
