// What a film showed: the first thing to change on a still from it, the other checks, and
// the film to watch with the lines that were measured.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { dayKey } from '../lib/store';
import type { Film } from '../lib/takes/library';
import { shortDate } from '../lib/teacher';
import { checkById, faultOf, linesOf, markOf, type CheckId, type Joint, type Verdict } from '../lib/video/checks';
import { VIEW_NAME, type Look, type View } from '../lib/video/views';
import { CheckIcon, CloseIcon, PauseIcon, PlayIcon } from './Icons';

/** Shapes a frame like its pictures; the stylesheet keeps it within the screen. */
export const frameOf = (aspect: number) => ({ '--aspect': aspect }) as CSSProperties;

const path = (line: Joint[]) => line.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(4)} ${p.y.toFixed(4)}`).join('');

/** The joints drawn over a picture, with what one check is about marked. */
export function Lines({ view, joints, aspect, mark }: { view: View; joints: Joint[]; aspect: number; mark?: CheckId }) {
  const lines = linesOf(view, joints).map(path).join('');
  const marked = mark && markOf(mark, joints);
  return (
    <svg className="film-lines" viewBox={`0 0 ${aspect} 1`} preserveAspectRatio="none" aria-hidden="true">
      <path className="edge" d={lines} />
      <path d={lines} />
      {marked && (
        <>
          {marked.ideal && <path className="ideal" d={path(marked.ideal)} />}
          <path className="edge" d={path(marked.part)} />
          <path className="part" d={path(marked.part)} />
        </>
      )}
    </svg>
  );
}

interface Props {
  film: Film;
  /** The film of the same view before this one. */
  before?: Look;
  actions?: ReactNode;
}

export function FilmReport({ film, before, actions }: Props) {
  const { verdicts, view } = film;
  const faults = verdicts.flatMap((v) => (v.off ? [{ ...v, ...faultOf(`${v.check}-${v.off}`)! }] : []));
  const first = faults[0];
  const mended = verdicts.filter((v) => !v.off && before?.fix.some((f) => f.startsWith(`${v.check}-`)));
  return (
    <div className="report film-report">
      <header className="report-head">
        <h2>{first ? first.title : 'It all looks right'}</h2>
        <p>{first ? first.fix : 'Remember how this feels, and play like this every time.'}</p>
      </header>
      {(first || !film.clip) && <Still film={film} of={first ?? verdicts[0]} />}
      <ul className="needs">
        {verdicts.map((v) => {
          const fault = faults.find((f) => f.check === v.check);
          return (
            <li key={v.check} className={fault ? 'unmet' : 'met'}>
              {fault ? <CloseIcon /> : <CheckIcon />}
              <span>{fault ? fault.title : checkById(v.check)!.good}</span>
            </li>
          );
        })}
      </ul>
      {before && mended.length > 0 && (
        <p>
          Put right since {shortDate(before.on)}: {mended.map((v) => checkById(v.check)!.good.toLowerCase()).join(', ')}.
        </p>
      )}
      {film.clip && <Clip film={film} clip={film.clip} />}
      <p className="muted">
        Keyfall measures the angles it sees from the side. Whether your {view === 'body' ? 'shoulders are loose and your arms heavy' : 'hand is relaxed and your thumb rests on its side'} is for your teacher to say.
      </p>
      {actions && <div className="row report-actions">{actions}</div>}
    </div>
  );
}

function useUrl(blob: Blob | undefined): string | undefined {
  const url = useMemo(() => blob && URL.createObjectURL(blob), [blob]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  return url;
}

/** The picture that shows a verdict best, with what to change marked. */
function Still({ film, of }: { film: Film; of: Verdict }) {
  const url = useUrl(film.stills[of.frame]);
  const joints = film.frames[of.frame]?.joints;
  if (!url || !joints) return null;
  return (
    <figure className="film-still">
      <div className="film-frame" style={frameOf(film.aspect)}>
        <img src={url} alt={of.off ? 'A picture from the film, with what to change marked' : 'A picture from the film'} />
        <Lines view={film.view} joints={joints} aspect={film.aspect} mark={of.off ? of.check : undefined} />
      </div>
      {of.off && (
        <figcaption className="muted">
          Off for {Math.round(of.share * film.seconds)} of {Math.round(film.seconds)} seconds
        </figcaption>
      )}
    </figure>
  );
}

/** The film with its lines, to watch and to send on. */
function Clip({ film, clip }: { film: Film; clip: Blob }) {
  const url = useUrl(clip);
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const step = () => {
      setAt(film.frames.findLastIndex((f) => f.at <= (video.current?.currentTime ?? 0)));
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, film]);
  const joints = playing ? film.frames[at]?.joints : null;
  const name = `keyfall-${VIEW_NAME[film.view].replace(' ', '-')}-${dayKey(new Date(film.id))}.${clip.type.includes('mp4') ? 'mp4' : 'webm'}`;
  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (playing) v.pause();
    else void v.play().catch(() => setPlaying(false));
  };
  const save = async () => {
    const file = new File([clip], name, { type: clip.type });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] }).catch(() => undefined);
      return;
    }
    const a = document.createElement('a');
    a.href = url!;
    a.download = name;
    a.click();
  };
  return (
    <section className="film-clip">
      <div className="film-frame" style={frameOf(film.aspect)} onClick={toggle}>
        <video ref={video} src={url} playsInline preload="auto" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
        {joints && <Lines view={film.view} joints={joints} aspect={film.aspect} />}
      </div>
      <div className="row">
        <button className="btn" onClick={toggle}>
          {playing ? <PauseIcon /> : <PlayIcon />} {playing ? 'Pause' : 'Watch the film'}
        </button>
        <button className="btn ghost" onClick={() => void save()}>
          Save or send
        </button>
      </div>
    </section>
  );
}
