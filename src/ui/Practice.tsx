// The practice screen: the music, falling notes where they help, and the keys to play, all
// driven by one practice session. The coach sets it up and says what a run's end shows; the
// player can change anything under More. Nothing in it needs a tap: it starts by itself or
// with a key, and stops when nobody plays along.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { audio } from '../lib/audio/engine';
import { piano } from '../lib/audio/piano';
import { Scheduler } from '../lib/audio/scheduler';
import { input } from '../lib/input/hub';
import { mic } from '../lib/input/mic';
import { measureAt, scoreOf } from '../lib/music/parse';
import type { Hand, SongDef } from '../lib/music/score';
import { MIC_DELAY_MS, micAccepts, micExpected } from '../lib/practice/listening';
import { review, type Review } from '../lib/practice/review';
import {
  PracticeSession,
  WINDOWS,
  rightShare,
  type Goal,
  type Guide,
  type HandChoice,
  type Loop,
  type Mode,
  type NoteTiming,
  type RunResult,
  type SessionConfig,
  type Windows,
} from '../lib/practice/session';
import { markActivity, store, useSettings } from '../lib/store';
import { counted } from '../lib/takes/report';
import { FallingNotes } from './FallingNotes';
import { FrameBus, FrameContext, useFrame } from './frame';
import { rangeFor } from './geometry';
import { useGoOn } from './GoOn';
import { BackIcon, LoopIcon, MetronomeIcon, MoreIcon, PauseIcon, PlayIcon, RestartIcon } from './Icons';
import { InputButton } from './InputPanel';
import { Keyboard } from './Keyboard';
import { Listening, useAutoListen, useListens, useMicState } from './Listening';
import { PageView } from './PageView';
import { Segmented } from './Segmented';
import { SheetView } from './SheetView';
import { oneLine, systemsFor } from './systems';
import { useSoundOn } from './sound';
import { useAwake } from './wake';

export interface PracticeProps {
  def: SongDef;
  title: ReactNode;
  subtitle?: ReactNode;
  onBack: () => void;
  /** What to practise and how. A new object sets the screen up again from the start. */
  setup: Partial<SessionConfig>;
  /** Once set up, the music to listen to or a run in time starts by itself, and otherwise with a key. */
  auto?: boolean;
  /** What to show besides the sheet, changed with the setup. */
  guide: Guide;
  /** The setup stars are counted against, read once. */
  goal?: Goal;
  /** Timing windows for Play mode, read once. */
  windows?: Windows;
  /** The task, above the music. */
  task?: ReactNode;
  onResult?: (r: RunResult) => void;
  /** After each time round a loop, with its accuracy. */
  onPass?: (accuracy: number) => void;
  /** What the end of a run shows; there is no result in Listen mode. */
  results: (r: RunResult | null) => ReactNode;
  /** Shown over the music, which waits for it to go. */
  card?: ReactNode;
  /** The player says the names or counts over their playing: keys that aren't asked for may be the voice's, and don't count through the microphone. */
  aloud?: boolean;
}

/** How each guide shows the music: falling notes over a line of music, that line with the keys to play lit up, or a page to read. */
type View = 'both' | 'sheet' | 'page';
const VIEW: Record<Guide, View> = { notes: 'both', lights: 'sheet', sheet: 'page' };
/** The least height, in pixels, that the sheet and the falling notes can share. */
const LOW = 220;

/** The end of a recording takes this long to come in, in ms, and the last note may still be on its way. */
const TAPE_MS = 280;
/** The longest the app waits for a piece's recordings before it plays by itself, in ms. */
const LOAD_MS = 3000;

/** Nobody is playing along once this many notes were due and nothing was heard for this long, in ms. */
const AWAY = { notes: 8, ms: 12_000 };

/** Elements where Space and the arrow keys already mean something. */
function ownsKeys(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  if (!el?.tagName) return false;
  return ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'A', 'SUMMARY'].includes(el.tagName) || el.isContentEditable;
}

function Popover({ label, icon, children, active }: { label: string; icon: ReactNode; children: ReactNode; active?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div className="pop" ref={box}>
      <button className={`icon-btn ${active ? 'on' : ''}`} aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen(!open)}>
        {icon}
      </button>
      {open && (
        <div className="pop-panel" role="dialog" aria-label={label}>
          {children}
        </div>
      )}
    </div>
  );
}

function ProgressBar({ session, loop, onSeek }: { session: PracticeSession; loop: Loop | null; onSeek: (beat: number) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const len = session.score.length || 1;
  useFrame(() => {
    el.current?.style.setProperty('--at', Math.min(1, session.pos / len).toFixed(4));
  });
  const onDown = (e: React.PointerEvent) => {
    const r = el.current?.getBoundingClientRect();
    if (!r) return;
    const beat = Math.max(0, Math.min(len - 1e-6, ((e.clientX - r.left) / r.width) * len));
    const m = session.score.measures[measureAt(session.score, beat)];
    if (m) onSeek(m.start);
  };
  return (
    <div ref={el} className="progress" onPointerDown={onDown} aria-hidden="true">
      {loop && <b style={{ left: `${(loop.start / len) * 100}%`, width: `${((loop.end - loop.start) / len) * 100}%` }} />}
      <i />
    </div>
  );
}

export function Practice({ def, title, subtitle, onBack, setup, auto = false, guide, goal, windows, task, onResult, onPass, results, card, aloud = false }: PracticeProps) {
  useAwake();
  const settings = useSettings();
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const calls = useRef({ onResult, onPass, auto, aloud });
  calls.current = { onResult, onPass, auto, aloud };
  // Through the microphone, a run in time is recorded, to be looked at again when it ends.
  const taping = useRef<{ from: number; startMs: number; tempo: number } | null>(null);
  const firstSetup = useRef(setup);
  const goalRef = useRef(goal);
  const windowsRef = useRef(windows ?? WINDOWS);

  const score = useMemo(() => scoreOf(def), [def]);
  const session = useMemo(
    () => new PracticeSession(score, { ...firstSetup.current, latencyMs: store.settings.latencyMs, windows: windowsRef.current }, goalRef.current),
    [score],
  );
  const scheduler = useMemo(
    () =>
      new Scheduler(session, {
        metronome: () => settingsRef.current.clicks && session.config.mode === 'play',
        metronomeVolume: () => settingsRef.current.metronomeVolume,
      }),
    [session],
  );
  const bus = useMemo(() => new FrameBus(), []);

  const [config, setConfigState] = useState<SessionConfig>(session.config);
  // The guide can be changed for the moment; a new setup brings back its own.
  const [shown, setShown] = useState<Guide>(guide);
  const [playing, setPlaying] = useState(false);
  const [atStart, setAtStart] = useState(true);
  const [ended, setEnded] = useState<{ result: RunResult | null } | null>(null);
  const [expected, setExpected] = useState<{ keys: Map<number, Hand>; fingers: Map<number, number> }>({ keys: new Map(), fingers: new Map() });
  const [flash, setFlash] = useState<Map<number, 'good' | 'bad'>>(new Map());
  /** The beat being counted in, or in a rest while the music waits for the player. */
  const [beat, setBeat] = useState(0);
  /** To start by itself as soon as it can. */
  const [due, setDue] = useState(false);
  /** The last run was stopped, as nobody was heard. */
  const [away, setAway] = useState(false);
  const heard = useRef({ any: false, at: 0, missed: 0 });
  // From the start, so that a key can go on from the music to listen to as well.
  useAutoListen();
  const soundOn = useSoundOn();
  const listens = useListens();

  const [lo, hi] = useMemo(() => rangeFor(score.range[0], score.range[1]), [score]);
  const userHands: Hand[] = config.hands === 'both' || config.mode === 'listen' ? score.hands : [config.hands];

  // The session counts the most help shown during a run against its goal.
  useEffect(() => {
    session.setConfig({ guide: shown });
  }, [session, shown]);

  /** The piece's recordings are in, or have had their time: until then the app plays in a faint tone. */
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let here = true;
    setLoaded(false);
    void piano.load(score.notes.map((n) => n.midi), LOAD_MS).then(() => here && setLoaded(true));
    return () => {
      here = false;
    };
  }, [score]);

  const stopTape = useCallback(() => {
    if (taping.current) mic.tape.discard();
    taping.current = null;
    session.setConfig({ reviewed: false });
  }, [session]);
  /** Records the run or pass now starting, if it can be judged from a recording: not one the app plays along in, or that starts midway. */
  const startTape = useCallback(() => {
    stopTape();
    const { mode, hands, accompany, tempo, loop } = session.config;
    const alone = hands === 'both' || score.hands.length < 2 || !accompany;
    const reviewed = mic.state === 'on' && mode === 'play' && alone && Math.abs(session.pos - (loop?.start ?? 0)) < 1e-6;
    if (!reviewed) return;
    session.setConfig({ reviewed });
    mic.tape.start(true);
    taping.current = { from: session.pos, startMs: session.countInLeft * session.secondsPerBeat * 1000, tempo };
  }, [session, score, stopTape]);
  /** Looks at the recording of a run or pass that has just ended, once the last of it is in. */
  const lookAgain = useCallback(
    (to: number, live: NoteTiming[], then: (r: Review | null) => void) => {
      const tape = taping.current;
      const msPerBeat = session.secondsPerBeat * 1000;
      if (!tape || Math.abs(tape.tempo - session.config.tempo) > 1e-6) {
        stopTape();
        return then(null);
      }
      const isUser = session.isUser.slice();
      window.setTimeout(() => {
        // Stopped, or set up anew, in the meantime.
        if (taping.current !== tape) return;
        const recording = mic.tape.stop();
        taping.current = null;
        if (session.playing) startTape();
        const { from, startMs } = tape;
        then(recording && review(recording, { score, isUser: (id) => isUser[id], from, to, msPerBeat, windows: session.config.windows, live, startMs, aloud: calls.current.aloud }));
      }, TAPE_MS);
    },
    [session, score, startTape, stopTape],
  );

  const apply = useCallback(
    (patch: Partial<SessionConfig>, pause = false) => {
      if (pause) {
        session.pause();
        stopTape();
      }
      session.setConfig(patch);
      scheduler.reset();
      setConfigState({ ...session.config });
      setEnded(null);
    },
    [session, scheduler, stopTape],
  );

  const play = useCallback(() => {
    audio.ensure();
    setEnded(null);
    setDue(false);
    setAway(false);
    heard.current = { any: false, at: performance.now(), missed: 0 };
    session.play(performance.now());
    startTape();
    setPlaying(true);
  }, [session, startTape]);

  // A new setup from outside starts from its beginning. A loop that only changes its tempo keeps
  // going, after a new count-in: the player's hands are on the piano.
  useEffect(() => {
    const { loop } = session.config;
    const going = session.playing && !!loop && !!setup.loop && loop.start === setup.loop.start && loop.end === setup.loop.end;
    apply({ loop: null, ...setup }, true);
    session.restart();
    setShown(guide);
    setAway(false);
    if (going) play();
    else setDue(calls.current.auto && session.config.mode !== 'wait');
  }, [setup, guide, apply, play, session]);
  const covered = !!card;
  // Music to hear waits until its first note will be heard: opening the microphone can interrupt a phone's sound.
  const micState = useMicState();
  const ready = config.mode === 'listen' ? loaded && micState !== 'starting' : listens;
  useEffect(() => {
    if (due && !covered && soundOn && ready) play();
  }, [due, covered, soundOn, ready, play]);

  const toggle = useCallback(() => {
    if (!session.playing) return play();
    session.pause();
    stopTape();
    scheduler.reset();
    setPlaying(false);
  }, [session, scheduler, play, stopTape]);

  const seek = useCallback(
    (beat: number) => {
      session.seek(beat);
      stopTape();
      scheduler.reset();
      setEnded(null);
    },
    [session, scheduler, stopTape],
  );

  const restart = useCallback(() => {
    session.restart();
    stopTape();
    scheduler.reset();
    setEnded(null);
  }, [session, scheduler, stopTape]);

  /** Back at the start, where a key begins again. */
  const standBy = useCallback(() => {
    session.pause();
    restart();
    setPlaying(false);
    setAway(true);
  }, [session, restart]);

  const seekBar = useCallback(
    (delta: number) => {
      const i = measureAt(score, session.pos + 1e-6);
      const m = score.measures[Math.max(0, Math.min(score.measures.length - 1, i + delta))];
      if (m) seek(m.start);
    },
    [score, session, seek],
  );

  // Session events.
  useEffect(() => {
    const flashTimers = new Map<number, number>();
    const offJudge = session.onJudgement((j) => {
      if (j.kind === 'miss') {
        heard.current.missed++;
        return;
      }
      const kind = j.kind === 'wrong' ? 'bad' : 'good';
      setFlash((f) => new Map(f).set(j.midi, kind));
      window.clearTimeout(flashTimers.get(j.midi));
      flashTimers.set(
        j.midi,
        window.setTimeout(() => {
          setFlash((f) => {
            const next = new Map(f);
            next.delete(j.midi);
            return next;
          });
        }, 260),
      );
    });
    const offFinish = session.onFinish((r) =>
      lookAgain(score.length, r.timing, (again) => {
        const result = again ? session.result(again) : r;
        if (result.mode === 'play' && !result.hit && !heard.current.any) return standBy();
        setEnded({ result });
        calls.current.onResult?.(result);
      }),
    );
    const offPass = session.onPass((share, timing) => {
      const { any } = heard.current;
      heard.current.any = false;
      lookAgain(session.config.loop?.end ?? score.length, timing, (again) => {
        const right = again ? rightShare('play', again.stats) : share;
        if (session.config.mode === 'play' && !right && !any) return standBy();
        calls.current.onPass?.(right);
      });
    });
    return () => {
      offJudge();
      offFinish();
      offPass();
      flashTimers.forEach((t) => window.clearTimeout(t));
    };
  }, [session, score, lookAgain, standBy]);

  // What the player plays.
  useEffect(() => {
    return input.subscribe((e) => {
      if (e.on && (e.source === 'midi' || e.strong)) heard.current = { any: true, at: performance.now(), missed: 0 };
      if (!e.on || (e.source === 'mic' && !micAccepts(session, e.midi, e.sure ?? false, e.time, calls.current.aloud ? null : undefined))) return;
      const before = session.playing;
      session.noteOn(e.midi, e.time);
      if (!before && session.playing) {
        audio.ensure();
        setEnded(null);
      }
    });
  }, [session]);

  // Shortcuts for a computer keyboard.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (ownsKeys(e.target) || e.ctrlKey || e.metaKey || e.altKey || ended) return;
      if (e.code === 'Space' && !e.repeat) toggle();
      else if (e.code === 'ArrowLeft') seekBar(-1);
      else if (e.code === 'ArrowRight') seekBar(1);
      else if (e.code === 'Home') restart();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle, seekBar, restart, ended]);

  // The frame loop: moves the transport, feeds the audio, then draws the views.
  useEffect(() => {
    let raf = 0;
    let sig = '';
    let micSig = '';
    let wasPlaying = session.playing;
    let wasAtStart = true;
    let shownCount = 0;
    const tick = () => {
      const now = performance.now();
      session.update(now);
      scheduler.tick();
      if (session.playing) markActivity();
      if (session.playing && session.config.mode === 'play' && heard.current.missed >= AWAY.notes && now - heard.current.at > AWAY.ms) standBy();
      bus.run(now);

      const keys = new Map<number, Hand>();
      const fingers = new Map<number, number>();
      const step = session.litStep();
      if (step) {
        for (const id of step.ids) {
          if (session.stepHit.has(id)) continue;
          const n = score.notes[id];
          keys.set(n.midi, n.hand);
          if (n.finger) fingers.set(n.midi, n.finger);
        }
      } else if (session.playing && session.config.mode !== 'wait') {
        const listen = session.config.mode === 'listen';
        for (const n of session.notesAt(session.pos + 0.04)) {
          if (!listen && !session.isUser[n.id]) continue;
          keys.set(n.midi, n.hand);
          if (n.finger) fingers.set(n.midi, n.finger);
        }
      }
      const nextSig = [...keys].join() + '|' + [...fingers].join();
      if (nextSig !== sig) {
        sig = nextSig;
        setExpected({ keys, fingers });
      }

      if (mic.state === 'on') {
        const { keys: want, chord } = micExpected(session);
        const m = `${want.join()}|${chord.join()}`;
        if (m !== micSig) {
          micSig = m;
          mic.setExpected(want, chord);
        }
      }
      const inputDelayMs = mic.state === 'on' ? MIC_DELAY_MS : 0;
      if (session.config.inputDelayMs !== inputDelayMs) session.setConfig({ inputDelayMs });

      if (session.playing !== wasPlaying) {
        wasPlaying = session.playing;
        setPlaying(session.playing);
        if (!session.playing && session.finished && session.config.mode === 'listen') setEnded({ result: null });
      }
      const start = !session.playing && session.pos <= (session.config.loop?.start ?? 0) + 1e-6;
      if (start !== wasAtStart) {
        wasAtStart = start;
        setAtStart(start);
      }
      const count = session.countedBeat;
      if (count !== shownCount) {
        shownCount = count;
        setBeat(count);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      session.pause();
      stopTape();
      piano.cancelScheduled();
      mic.setExpected([]);
    };
  }, [session, scheduler, bus, score, stopTape, standBy]);

  // Size the sheet from the space available.
  const stage = useRef<HTMLDivElement>(null);
  const [stageH, setStageH] = useState(400);
  const [stageW, setStageW] = useState(0);
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setStageH(Math.floor(el.clientHeight / 4) * 4);
      setStageW(el.clientWidth);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const view = VIEW[shown];
  /** On a phone on its side there is no height for the falling notes under the sheet, so while they help they take its place. */
  const alone = view === 'both' && stageH < LOW;
  const slides = useMemo(() => view === 'page' && oneLine(systemsFor(score, stageW, stageH, settings.fingers), stageH), [view, score, stageW, stageH, settings.fingers]);
  const sheetH = view === 'sheet' || slides ? Math.max(120, Math.min(340, stageH - 2)) : Math.max(130, Math.min(230, Math.round(stageH * 0.42)));

  const bars = score.measures.filter((m) => m.number > 0);
  const loopBars = config.loop
    ? [measureAt(score, config.loop.start), measureAt(score, config.loop.end - 1e-6)].map((i) => score.measures[i].number)
    : null;
  const setLoopBars = (from: number, to: number) => {
    const a = bars.find((m) => m.number === from);
    const b = bars.find((m) => m.number === to);
    if (a && b) apply({ loop: { start: a.start, end: b.start + b.length } }, true);
  };
  const startLoop = () => {
    const m = score.measures[measureAt(score, session.pos + 1e-6)];
    const from = Math.max(1, m.number);
    setLoopBars(from, Math.min(bars[bars.length - 1].number, from + 1));
  };
  const setTempo = (tempo: number) => apply({ tempo: Math.max(0.3, Math.min(1.5, Math.round(tempo * 20) / 20)) });

  const waiting = atStart && !playing && !ended && !card && beat === 0;
  useGoOn(play, { on: waiting && !due && config.mode === 'play' && listens });
  const hint =
    config.mode === 'wait'
      ? shown !== 'sheet'
        ? 'Play the lit keys on your piano to begin.'
        : 'Play the first notes on your piano to begin.'
      : config.mode === 'play'
        ? `${away ? 'Keyfall heard nothing. When you’re ready, play' : 'Play'} any key: a bar of clicks, then play along.`
        : 'Press play to hear it.';

  return (
    <FrameContext.Provider value={bus}>
      <div className={`practice view-${view}`}>
        <header className="practice-top">
          <button className="icon-btn" onClick={onBack} aria-label="Back">
            <BackIcon />
          </button>
          <div className="practice-title">
            <h1>{title}</h1>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <InputButton />
        </header>
        {task}

        <div className="stage" ref={stage}>
          {view === 'page' && !slides && <PageView session={session} showFingers={settings.fingers} userHands={userHands} loop={config.loop} onSeek={seek} />}
          {(view !== 'page' || slides) && !alone && (
            <SheetView
              session={session}
              height={sheetH}
              showFingers={settings.fingers}
              userHands={userHands}
              loop={config.loop}
              onSeek={seek}
              onScrub={(active) => {
                if (active && session.playing) toggle();
              }}
            />
          )}
          {view === 'both' && <FallingNotes session={session} lo={lo} hi={hi} labels={settings.labels} />}
          {beat > 0 && (
            <div className={`count-in ${config.mode === 'wait' ? 'rest' : ''}`} aria-live="assertive">
              {beat}
              {config.mode === 'wait' && <small>Rest</small>}
            </div>
          )}
          {waiting && <div className="start-hint">{hint}</div>}
        </div>

        {shown !== 'sheet' && (
          <Keyboard
            lo={lo}
            hi={hi}
            expected={expected.keys}
            fingers={settings.fingers ? expected.fingers : undefined}
            flash={flash}
            labels={settings.labels}
            keyFifths={score.keyFifths}
          />
        )}

        <div className="controls">
          <ProgressBar session={session} loop={config.loop} onSeek={seek} />
          <div className="controls-row">
            <button className="icon-btn" onClick={restart} aria-label="Back to the start" title="Back to the start">
              <RestartIcon />
            </button>
            <button className="play-btn" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} title={playing ? 'Pause (Space)' : 'Play (Space)'}>
              {playing ? <PauseIcon /> : <PlayIcon />}
            </button>
            <div className="tempo-step" role="group" aria-label="Tempo">
              <button className="icon-btn" onClick={() => setTempo(config.tempo - 0.05)} aria-label="Slower">
                −
              </button>
              <span>
                <b>{counted(score, score.bpm * config.tempo)}</b>
                <small>{Math.round(config.tempo * 100)}%</small>
              </span>
              <button className="icon-btn" onClick={() => setTempo(config.tempo + 0.05)} aria-label="Faster">
                +
              </button>
            </div>
            <button
              className={`icon-btn ${settings.clicks ? 'on' : ''}`}
              onClick={() => store.setSettings({ clicks: !settings.clicks })}
              aria-pressed={settings.clicks}
              aria-label="Metronome"
              title="Metronome"
            >
              <MetronomeIcon />
            </button>
            <Popover label="Loop" icon={<LoopIcon />} active={!!config.loop}>
              <LoopEditor
                bars={bars.map((m) => m.number)}
                value={loopBars}
                onSet={setLoopBars}
                onStart={startLoop}
                onClear={() => apply({ loop: null }, true)}
              />
            </Popover>
            <Popover label="More" icon={<MoreIcon />}>
              <More config={config} apply={apply} guide={shown} setGuide={setShown} twoHands={score.hands.length > 1} />
            </Popover>
          </div>
        </div>

        {config.mode !== 'listen' && !ended && !card && (
          <div className="ask">
            <Listening>{null}</Listening>
          </div>
        )}

        {(ended || card) && (
          <div className="results" role="dialog" aria-modal="true" aria-label="How it went">
            <div className="results-card">{card || (ended && results(ended.result))}</div>
          </div>
        )}
      </div>
    </FrameContext.Provider>
  );
}

function LoopEditor({
  bars,
  value,
  onSet,
  onStart,
  onClear,
}: {
  bars: number[];
  value: number[] | null;
  onSet: (a: number, b: number) => void;
  onStart: () => void;
  onClear: () => void;
}) {
  if (!value) {
    return (
      <div className="pop-body">
        <p>Repeat a few bars until they feel easy.</p>
        <button className="btn" onClick={onStart}>
          Loop from this bar
        </button>
      </div>
    );
  }
  const [a, b] = value;
  const first = bars[0];
  const last = bars[bars.length - 1];
  return (
    <div className="pop-body">
      <p>
        Looping bars {a} to {b}
      </p>
      <div className="stepper">
        <span>From</span>
        <button className="icon-btn small" onClick={() => onSet(Math.max(first, a - 1), b)} aria-label="Start one bar earlier">
          −
        </button>
        <b>{a}</b>
        <button className="icon-btn small" onClick={() => onSet(Math.min(b, a + 1), b)} aria-label="Start one bar later">
          +
        </button>
      </div>
      <div className="stepper">
        <span>To</span>
        <button className="icon-btn small" onClick={() => onSet(a, Math.max(a, b - 1))} aria-label="End one bar earlier">
          −
        </button>
        <b>{b}</b>
        <button className="icon-btn small" onClick={() => onSet(a, Math.min(last, b + 1))} aria-label="End one bar later">
          +
        </button>
      </div>
      <button className="btn ghost" onClick={onClear}>
        Stop looping
      </button>
    </div>
  );
}

function More({
  config,
  apply,
  guide,
  setGuide,
  twoHands,
}: {
  config: SessionConfig;
  apply: (p: Partial<SessionConfig>, pause?: boolean) => void;
  guide: Guide;
  setGuide: (g: Guide) => void;
  twoHands: boolean;
}) {
  return (
    <div className="pop-body">
      <span className="pop-label">The music</span>
      <Segmented<Mode>
        label="The music"
        value={config.mode}
        onChange={(mode) => apply({ mode }, true)}
        options={[
          { value: 'wait', label: 'Waits for me' },
          { value: 'play', label: 'Keeps time' },
          { value: 'listen', label: 'Plays itself' },
        ]}
      />
      {twoHands && (
        <>
          <span className="pop-label">Hands</span>
          <Segmented<HandChoice>
            label="Hands"
            value={config.hands}
            onChange={(hands) => apply({ hands }, true)}
            options={[
              { value: 'L', label: 'Left', className: 'hand-L' },
              { value: 'both', label: 'Both' },
              { value: 'R', label: 'Right', className: 'hand-R' },
            ]}
          />
        </>
      )}
      <span className="pop-label">Help</span>
      <Segmented<Guide>
        label="Help"
        value={guide}
        onChange={setGuide}
        options={[
          { value: 'notes', label: 'Falling notes' },
          { value: 'lights', label: 'Lit keys' },
          { value: 'sheet', label: 'Sheet only' },
        ]}
      />
      {twoHands && config.hands !== 'both' && (
        <label className="check">
          <input type="checkbox" checked={config.accompany} onChange={(e) => apply({ accompany: e.target.checked })} />
          Play the other hand for me
        </label>
      )}
    </div>
  );
}

/** A run in numbers, for the card at its end. */
export function RunSummary({ result, heading }: { result: RunResult; heading: string }) {
  const spots = result.slips.filter(([bar]) => bar > 0);
  return (
    <>
      <h2>{heading}</h2>
      <p className="big">{Math.round(result.accuracy * 100)}%</p>
      <p className="muted">
        {result.mode === 'wait' ? `${result.hit} right, ${result.wrong} wrong` : `${result.hit} in time, ${result.missed} missed, ${result.wrong} wrong`}
        {spots.length > 0 && spots.length <= 6 ? ` · slips in ${spots.length === 1 ? 'bar' : 'bars'} ${spots.map(([bar]) => bar).join(', ')}` : ''}
      </p>
    </>
  );
}
