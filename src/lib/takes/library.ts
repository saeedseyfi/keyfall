// The player's recordings, kept on the device in IndexedDB: takes and films, each with what
// it showed. Everything still works where storage is blocked; recordings then last until the
// page closes.
import { useEffect, useState } from 'react';
import type { SongDef } from '../music/score';
import type { Run } from '../journey';
import type { Frame, Verdict } from '../video/checks';
import type { View } from '../video/views';
import type { Reading } from './judge';
import type { Sort } from './report';

export interface Take {
  /** The moment it was made, which is unique. */
  id: string;
  kind: 'take';
  /** The activity played. */
  activity: string;
  title: string;
  /** Which part of it, or how it was played, where it wasn't the whole. */
  part?: string;
  sort: Sort;
  /** What was played, as sight-reading pieces are made up on the spot. */
  def: SongDef;
  /** The tempo asked for. */
  bpm: number;
  reading: Reading;
  run: Run;
  /** The sound, a WAV file; older takes lose it to save room. */
  audio?: Blob;
}

export interface Film {
  id: string;
  kind: 'film';
  view: View;
  /** Its pictures' width over their height. */
  aspect: number;
  seconds: number;
  frames: Frame[];
  verdicts: Verdict[];
  /** The pictures the verdicts name, by frame. */
  stills: Record<number, Blob>;
  /** The film itself; older ones lose it to save room. */
  clip?: Blob;
}

export type Recorded = Take | Film;

/** Sound and video are kept for this many of the latest recordings of the same thing, and this many in all. */
const KEEP_EACH = 3;
const KEEP_ALL = 40;

const NAME = 'keyfall';
const STORE = 'recordings';

let opening: Promise<IDBDatabase | null> | null = null;
/** Stands in for the database where there is none. */
const memory = new Map<string, Recorded>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((fn) => fn());

function database(): Promise<IDBDatabase | null> {
  opening ??= new Promise((resolve) => {
    try {
      const req = indexedDB.open(NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return opening;
}

/** Runs one request and waits until it is stored, or resolves to null when the database can't be used. */
async function ask<T>(mode: IDBTransactionMode, make: (store: IDBObjectStore) => IDBRequest<T>, retry = true): Promise<T | null> {
  const db = await database();
  if (!db) return null;
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = make(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    // Safari can drop the connection while the app is in the background: try once more on a new one.
    opening = null;
    return retry ? ask(mode, make, false) : null;
  }
}

/** Every recording, newest first. */
export async function recordings(): Promise<Recorded[]> {
  const all = (await ask<Recorded[]>('readonly', (s) => s.getAll())) ?? [];
  const known = new Set(all.map((r) => r.id));
  return [...all, ...[...memory.values()].filter((r) => !known.has(r.id))].sort((a, b) => b.id.localeCompare(a.id));
}

export async function recordingById(id: string): Promise<Recorded | null> {
  return memory.get(id) ?? (await ask<Recorded | undefined>('readonly', (s) => s.get(id))) ?? null;
}

export async function keepRecording(r: Recorded): Promise<void> {
  if ((await ask('readwrite', (s) => s.put(r))) === null) memory.set(r.id, r);
  await thin();
  changed();
}

export async function removeRecording(id: string): Promise<void> {
  memory.delete(id);
  await ask('readwrite', (s) => s.delete(id));
  changed();
}

export async function clearRecordings(): Promise<void> {
  memory.clear();
  await ask('readwrite', (s) => s.clear());
  changed();
}

/** Drops the sound and video of older recordings; what they showed stays. */
async function thin() {
  const each = new Map<string, number>();
  let all = 0;
  for (const r of await recordings()) {
    if (!(r.kind === 'film' ? r.clip : r.audio)) continue;
    const of = r.kind === 'film' ? r.view : r.activity;
    const n = (each.get(of) ?? 0) + 1;
    each.set(of, n);
    all++;
    if (n <= KEEP_EACH && all <= KEEP_ALL) continue;
    const rest: Recorded = r.kind === 'film' ? { ...r, clip: undefined } : { ...r, audio: undefined };
    if ((await ask('readwrite', (s) => s.put(rest))) === null && memory.has(r.id)) memory.set(r.id, rest);
  }
}

/** The recordings, kept up to date; null until they are read. */
export function useRecordings(): Recorded[] | null {
  const [list, setList] = useState<Recorded[] | null>(null);
  useEffect(() => {
    let on = true;
    const load = () => void recordings().then((r) => on && setList(r));
    load();
    listeners.add(load);
    return () => {
      on = false;
      listeners.delete(load);
    };
  }, []);
  return list;
}
