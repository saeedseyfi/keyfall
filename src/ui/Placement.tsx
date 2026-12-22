// Where to stand the device for a film, seen from above.
import type { View } from '../lib/video/views';

const WHITE = 21;
/** White keys with a black one after them, by their place from C. */
const BLACK = new Set([0, 1, 3, 4, 5]);

function Keys({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  const key = w / WHITE;
  return (
    <g>
      <rect className="case" x={x - 8} y={y - 14} width={w + 16} height={h + 18} rx={4} />
      <rect className="white" x={x} y={y} width={w} height={h} />
      {Array.from({ length: WHITE - 1 }, (_, i) => (
        <path key={i} className="gap" d={`M${x + key * (i + 1)} ${y}v${h}`} />
      ))}
      {Array.from({ length: WHITE - 1 }, (_, i) => i)
        .filter((i) => BLACK.has(i % 7))
        .map((i) => (
          <rect key={i} className="black" x={x + key * (i + 1) - key * 0.3} y={y} width={key * 0.6} height={h * 0.62} />
        ))}
    </g>
  );
}

/** A device standing at x, y, looking left (-1) or right (1), and what it sees. */
function Device({ x, y, dir, reach, spread }: { x: number; y: number; dir: 1 | -1; reach: number; spread: number }) {
  return (
    <g>
      <path className="sees" d={`M${x} ${y}L${x + dir * reach} ${y - spread}V${y + spread}Z`} />
      <rect className="device" x={x - 3} y={y - 15} width={6} height={30} rx={2} />
    </g>
  );
}

const LABEL: Record<View, string> = {
  right: 'From above: the device stands at the right end of the keyboard and looks along the keys at the right hand',
  left: 'From above: the device stands at the left end of the keyboard and looks along the keys at the left hand',
  body: 'From above: the device stands two metres to the side of the player',
};

export function Placement({ view }: { view: View }) {
  if (view === 'body') {
    return (
      <svg className="placement" viewBox="0 0 320 170" role="img" aria-label={LABEL.body}>
        <Keys x={24} y={24} w={150} h={34} />
        <Device x={292} y={104} dir={-1} reach={228} spread={62} />
        <rect className="bench" x={70} y={112} width={58} height={34} rx={5} />
        <path className="arm" d="M80 104L78 78L88 56M118 104L120 78L110 56" />
        <ellipse className="player" cx={99} cy={110} rx={27} ry={12} />
        <circle className="head" cx={99} cy={104} r={11} />
        <path className="measure" d="M136 158H288M136 153v10M288 153v10" />
        <text x={212} y={150}>
          2 m
        </text>
      </svg>
    );
  }
  const right = view === 'right';
  return (
    <svg className="placement" viewBox="0 0 320 150" role="img" aria-label={LABEL[view]}>
      <Keys x={44} y={26} w={232} h={54} />
      <Device x={right ? 296 : 24} y={66} dir={right ? -1 : 1} reach={176} spread={38} />
      <g className="hand" transform={right ? undefined : 'matrix(-1 0 0 1 320 0)'}>
        <path className="arm wide" d="M176 150L172 104" />
        <path className="arm" d="M160 96L154 74M167 92L165 66M174 92L175 64M181 93L184 67M188 97L193 74" />
        <ellipse className="player" cx={174} cy={98} rx={17} ry={14} />
      </g>
    </svg>
  );
}
