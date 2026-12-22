// A short piece on a staff without a cursor, such as a rhythm to read, with its notes
// marked as played or missed once it has been judged.
import { useEffect, useMemo } from 'react';
import { scoreOf } from '../lib/music/parse';
import type { SongDef } from '../lib/music/score';
import { renderItems } from './SheetView';
import { systemsFor, useSize } from './systems';

/** Height it may take, in pixels: enough for two lines that can be read from a music stand, where the screen has it. */
const room = () => Math.min(250, window.innerHeight * (window.innerWidth > window.innerHeight ? 0.5 : 0.28));

export function StaticSheet({ def, marks, label }: { def: SongDef; marks?: (boolean | null)[]; label: string }) {
  const score = useMemo(() => scoreOf(def), [def]);
  const [wrap, { width }] = useSize<HTMLDivElement>();
  const systems = useMemo(() => systemsFor(score, width, room(), false), [score, width]);
  const music = useMemo(() => systems.map((s) => renderItems(s.items, s.layout.sp, () => false, (id) => score.notes[id].hand)), [systems, score]);
  useEffect(() => {
    wrap.current?.querySelectorAll('[data-n]').forEach((el) => {
      const mark = marks?.[Number((el as SVGElement).dataset.n)];
      el.classList.toggle('hit', mark === true);
      el.classList.toggle('miss', mark === false);
    });
  }, [marks, music, wrap]);
  return (
    <div ref={wrap} className="sheet static" role="img" aria-label={label} style={{ ['--sp' as string]: systems[0]?.layout.sp ?? 8 }}>
      {systems.map((s, i) => (
        <svg key={s.from} className="sheet-music" width={width} height={s.layout.height} viewBox={`0 0 ${width} ${s.layout.height}`}>
          {music[i]}
        </svg>
      ))}
    </div>
  );
}
