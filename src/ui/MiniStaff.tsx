// A single staff of whole notes, for reading lessons and the note trainer.
import { keyAlterations, parsePitch, type Spelling } from '../lib/music/theory';
import { ENGRAVING, GLYPHS, type GlyphName } from '../lib/notation/glyphs';
import { keySignaturePositions, staffPos, type Clef } from '../lib/notation/layout';

export interface MiniNote {
  spelling: Spelling;
  cls?: string;
}

interface Props {
  clef: Clef;
  /** Columns left to right; an array is a chord. */
  notes: (MiniNote | MiniNote[])[];
  keyFifths?: number;
  /** Height in pixels. */
  height?: number;
  label: string;
  className?: string;
}

/** Turns pitch names such as 'F#4' into staff notes. */
export function miniNotes(pitches: (string | string[])[]): (MiniNote | MiniNote[])[] {
  const one = (p: string): MiniNote => {
    const spelling = parsePitch(p);
    if (!spelling) throw new Error(`Bad pitch ${p}`);
    return { spelling };
  };
  return pitches.map((p) => (Array.isArray(p) ? p.map(one) : one(p)));
}

const ACCIDENTAL: Record<number, GlyphName> = {
  [-2]: 'accidentalDoubleFlat',
  [-1]: 'accidentalFlat',
  0: 'accidentalNatural',
  1: 'accidentalSharp',
  2: 'accidentalDoubleSharp',
};

const glyph = (name: GlyphName, x: number, y: number, sp: number, cls?: string, key?: string | number) => (
  <path key={key} d={GLYPHS[name].d} className={cls} transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${sp})`} />
);

export function MiniStaff({ clef, notes, keyFifths = 0, height = 150, label, className }: Props) {
  // Room for three ledger lines above and below the staff.
  const sp = height / 12;
  const bottom = 8 * sp;
  const posY = (p: number) => bottom - (p * sp) / 2;
  const keyAlt = keyAlterations(keyFifths);

  const parts: React.ReactNode[] = [];
  const clefX = 0.6 * sp;
  parts.push(glyph(clef === 'treble' ? 'gClef' : 'fClef', clefX, posY(clef === 'treble' ? 2 : 6), sp, 'clef', 'clef'));
  let x = clefX + (GLYPHS.gClef.w + 0.7) * sp;
  const keySym: GlyphName = keyFifths >= 0 ? 'accidentalSharp' : 'accidentalFlat';
  keySignaturePositions(keyFifths, clef).forEach((p, i) => {
    parts.push(glyph(keySym, x, posY(p), sp, 'clef', `k${i}`));
    x += 1.05 * sp;
  });
  x += 1.6 * sp;

  const headW = GLYPHS.noteheadWhole.w * sp;
  const ledgerW = ENGRAVING.legerLineThickness * sp;
  const ext = ENGRAVING.legerLineExtension * sp;
  notes.forEach((col, ci) => {
    const chord = Array.isArray(col) ? col : [col];
    const accidentals = chord.filter((n) => n.spelling.alter !== keyAlt[n.spelling.step]);
    const accW = accidentals.length ? 1.4 * sp : 0;
    const hx = x + accW;
    for (const [ni, n] of chord.entries()) {
      const p = staffPos(n, clef);
      for (let q = -2; q >= p; q -= 2) {
        parts.push(<line key={`l${ci}-${ni}-${q}`} className="ledger" x1={hx - ext} x2={hx + headW + ext} y1={posY(q)} y2={posY(q)} strokeWidth={ledgerW} />);
      }
      for (let q = 10; q <= p; q += 2) {
        parts.push(<line key={`l${ci}-${ni}-${q}`} className="ledger" x1={hx - ext} x2={hx + headW + ext} y1={posY(q)} y2={posY(q)} strokeWidth={ledgerW} />);
      }
      if (n.spelling.alter !== keyAlt[n.spelling.step]) {
        parts.push(glyph(ACCIDENTAL[n.spelling.alter], hx - 1.3 * sp, posY(p), sp, n.cls, `a${ci}-${ni}`));
      }
      parts.push(glyph('noteheadWhole', hx, posY(p), sp, `head ${n.cls ?? ''}`, `n${ci}-${ni}`));
    }
    x = hx + headW + 2.4 * sp;
  });
  const width = Math.max(x + 0.6 * sp, 10 * sp);

  const lineW = ENGRAVING.staffLineThickness * sp;
  return (
    <svg className={`mini-staff ${className ?? ''}`} width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      {[0, 1, 2, 3, 4].map((i) => (
        <line key={i} className="staff" x1={0} x2={width} y1={posY(8 - 2 * i)} y2={posY(8 - 2 * i)} strokeWidth={lineW} />
      ))}
      {parts}
    </svg>
  );
}
