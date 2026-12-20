import { useState } from 'react';
import { LEVEL_NAMES, SONGS } from '../content/songs';
import type { SongDef } from '../lib/music/score';
import { useProgress } from '../lib/store';
import { Stars } from '../ui/Icons';
import { Segmented } from '../ui/Practice';
import { SongThumb } from '../ui/SongThumb';

export function SongCard({ def }: { def: SongDef }) {
  const progress = useProgress();
  const stars = progress.songs[def.id]?.stars ?? 0;
  return (
    <a className="song-card" href={`#play-${def.id}`}>
      <SongThumb def={def} />
      <span className="song-text">
        <span className="song-title">{def.title}</span>
        <span className="song-meta">{def.composer}</span>
      </span>
      <Stars value={stars} />
    </a>
  );
}

export function Songs() {
  const [level, setLevel] = useState(0);
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const levels = [1, 2, 3, 4].filter((l) => !level || l === level);
  const match = (s: SongDef) => !q || `${s.title} ${s.composer}`.toLowerCase().includes(q);
  const shown = levels.map((l) => ({ level: l, songs: SONGS.filter((s) => s.level === l && match(s)) })).filter((g) => g.songs.length);

  return (
    <div className="page">
      <header className="page-head">
        <h1>Songs</h1>
      </header>
      <div className="filters">
        <Segmented<number>
          label="Level"
          value={level}
          onChange={setLevel}
          options={[
            { value: 0, label: 'All' },
            { value: 1, label: '1', title: LEVEL_NAMES[1] },
            { value: 2, label: '2', title: LEVEL_NAMES[2] },
            { value: 3, label: '3', title: LEVEL_NAMES[3] },
            { value: 4, label: '4', title: LEVEL_NAMES[4] },
          ]}
        />
        <input className="search" type="search" placeholder="Search by title or composer" aria-label="Search songs" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {shown.length === 0 && <p className="muted">No songs match “{query}”.</p>}
      {shown.map((g) => (
        <section key={g.level} className="song-group">
          <h2>
            Level {g.level} <span className="muted">{LEVEL_NAMES[g.level]}</span>
          </h2>
          <ul className="song-grid">
            {g.songs.map((s) => (
              <li key={s.id}>
                <SongCard def={s} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
