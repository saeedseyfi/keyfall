// A short piece on a staff without a cursor, such as a rhythm to read, with its notes
// marked as played or missed once it has been judged.
import { useEffect, useMemo, useRef } from 'react';
import { scoreOf } from '../lib/music/parse';
import type { Hand, SongDef } from '../lib/music/score';
import { layoutSheet } from '../lib/notation/layout';
import { renderItems } from './SheetView';

export function StaticSheet({ def, marks, label }: { def: SongDef; marks?: (boolean | null)[]; label: string }) {
  const { layout, handOf } = useMemo(() => {
    const score = scoreOf(def);
    const hands: Hand[] = score.hands.length ? score.hands : ['R'];
    return { layout: layoutSheet(score, { height: 0, sp: 9, showFingers: false, hands }), handOf: (id: number) => score.notes[id]?.hand ?? 'R' };
  }, [def]);
  const music = useMemo(() => renderItems(layout.items, layout.sp, () => false, handOf), [layout, handOf]);
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    svg.current?.querySelectorAll('[data-n]').forEach((el) => {
      const mark = marks?.[Number((el as SVGElement).dataset.n)];
      el.classList.toggle('hit', mark === true);
      el.classList.toggle('miss', mark === false);
    });
  }, [marks, music]);
  return (
    <div className="sheet static" role="img" aria-label={label} style={{ ['--sp' as string]: layout.sp }}>
      <svg ref={svg} className="sheet-music" viewBox={`0 0 ${layout.width} ${layout.height}`} width={layout.width} height={layout.height}>
        {music}
      </svg>
    </div>
  );
}
