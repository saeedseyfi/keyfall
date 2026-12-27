// What a take showed: the one thing to work on, what a good run needs and how this one did,
// the slips on the music, and the recording to listen back to.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { scoreOf } from '../lib/music/parse';
import { named } from '../lib/names';
import { barsText } from '../lib/practice/coach';
import { useSettings } from '../lib/store';
import { fileOf } from '../lib/takes/file';
import type { Take } from '../lib/takes/library';
import { adviceFor, beatAt, needsOf } from '../lib/takes/report';
import { saveOrSend } from './copy';
import { CheckIcon, CloseIcon, PauseIcon, PlayIcon } from './Icons';
import { TakeSheet } from './TakeSheet';

interface Props {
  take: Take;
  /** Under the verdict: what the run counts for. */
  outcome?: ReactNode;
  /** Music played only once, so not to be practised. */
  once?: boolean;
  /** Opens the piece for practice, at the bars given, where nothing else on the screen does. */
  onPractise?: (bars?: [number, number]) => void;
  actions?: ReactNode;
}

export function TakeReport({ take, outcome, once = false, onPractise, actions }: Props) {
  const settings = useSettings();
  const score = useMemo(() => scoreOf(take.def), [take.def]);
  const needs = needsOf(score, take.reading, take.bpm, take.sort);
  const advice = adviceFor(score, take.reading, take.bpm, take.sort, once);

  // The recording, with a cursor on the music.
  const url = useMemo(() => (take.audio ? URL.createObjectURL(take.audio) : null), [take.audio]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  const player = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const slips = take.reading.notes.filter((n) => n.verdict === 'missed' || n.verdict === 'wrong').length;
  const uneven = take.reading.rhythm?.off.length ?? 0;
  const marked = [slips && `${slips} ${slips === 1 ? 'slip' : 'slips'}`, uneven && `${uneven} ${uneven === 1 ? 'note' : 'notes'} early or late`].filter(Boolean).join(' and ');

  /** What the advice is for: slips come first where they are to be mended before going on. */
  const first = !once && (!take.run.good || !!advice?.mend);

  return (
    <div className="report">
      <header className="report-head">
        <h2>{take.run.good ? 'A good run' : 'Not there yet'}</h2>
        {outcome}
      </header>
      {advice && (
        <section className="advice">
          <h3>{first ? 'Work on this first' : once || slips || uneven ? 'To work on' : 'Next'}</h3>
          <p>{named(advice.text)}</p>
          {onPractise && (advice.bars || !take.run.good) && (
            <button className="btn small" onClick={() => onPractise(advice.bars)}>
              Practise {advice.bars ? barsText(advice.bars) : 'it'}
            </button>
          )}
        </section>
      )}
      <ul className="needs">
        {needs.map((n) => (
          <li key={n.text} className={n.met ? 'met' : 'unmet'}>
            {n.met ? <CheckIcon /> : <CloseIcon />}
            <span>
              <b>{n.text}</b> <span className="muted">({n.need})</span>
              <span className="sr-only">{n.met ? ', met' : ', not met'}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="report-sheet">
        <TakeSheet
          score={score}
          showFingers={settings.fingers}
          reading={take.reading}
          beat={playing ? () => beatAt(take.reading, score, player.current?.currentTime ?? 0) : undefined}
          label={marked ? `The music, with ${marked} marked` : 'The music, with no slips'}
        />
        {slips > 0 && <p className="muted">Circled notes didn’t sound right. A name beside one is the key you played instead.</p>}
        {uneven > 0 && <p className="muted">An arrow points left over a note that came early, and right over one that came late.</p>}
        {url && (
          <div className="listen">
            <button
              className="btn"
              onClick={() => {
                const p = player.current;
                if (!p) return;
                if (playing) p.pause();
                else void p.play().catch(() => setPlaying(false));
              }}
            >
              {playing ? <PauseIcon /> : <PlayIcon />} {playing ? 'Pause' : 'Listen back'}
            </button>
            <button className="btn ghost" onClick={() => void saveOrSend(fileOf(take)!)}>
              Save or send
            </button>
            <audio ref={player} src={url} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
          </div>
        )}
      </div>
      {actions && <div className="row report-actions">{actions}</div>}
    </div>
  );
}
