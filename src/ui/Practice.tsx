// The practice screen: sheet music, falling notes and keyboard driven by one practice
// session, with transport, mode, hands, tempo and loop controls.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { audio } from '../lib/audio/engine';
import { piano } from '../lib/audio/piano';
import { Scheduler } from '../lib/audio/scheduler';
import type { Recording } from '../lib/audio/tape';
import { input } from '../lib/input/hub';
import { computerKeys, fitBase } from '../lib/input/keyboard';
import { mic } from '../lib/input/mic';
import { measureAt, scoreOf } from '../lib/music/parse';
import type { Hand, Score, SongDef } from '../lib/music/score';
import { MIC_DELAY_MS, micAccepts, micExpected } from '../lib/practice/listening';
import {
  PracticeSession,
  SONG_GOAL,
  WINDOWS,
  clickUnit,
  type Goal,
  type Guide,
  type HandChoice,
  type Loop,
  type Mode,
  type RunResult,
  type SessionConfig,
  type Windows,
} from '../lib/practice/session';
import { markActivity, store, useProgress, useSettings, type LabelStyle, type Settings, type ViewChoice } from '../lib/store';
import { FallingNotes } from './FallingNotes';
import { FrameBus, FrameContext, useFrame } from './frame';
import { rangeFor } from './geometry';
import { BackIcon, CameraIcon, LoopIcon, MetronomeIcon, MoreIcon, PauseIcon, PlayIcon, RestartIcon, Stars } from './Icons';
import { InputButton, useKeysBase } from './InputPanel';
import { Keyboard } from './Keyboard';
import { ListenBack } from './ListenBack';
import { Mirror } from './Mirror';
import { PageView } from './PageView';
import { SheetView } from './SheetView';
import { TimingChart } from './TimingChart';

export interface PracticeProps {
  def: SongDef;
  title: ReactNode;
  subtitle?: ReactNode;
  onBack?: () => void;
  onResult?: (r: RunResult) => void;
  /** Lesson exercises: the results offer to carry on. */
  onContinue?: () => void;
  /** Starting settings, read once. */
  initial?: Partial<SessionConfig>;
  /** Called with the settings whenever the player changes them. */
  onConfig?: (config: SessionConfig) => void;
  /** Stars already earned on this piece. */
  stars?: number;
  /** The setup stars are counted against, read once. */
  goal?: Goal;
  /** A lesson step's guide, read once: the view, lit keys and key names it opens with. Changing them then changes only the step. */
  guide?: Guide;
  /** Timing windows for Play mode, read once. */
  windows?: Windows;
  /** A guide without falling notes shows the music as a page rather than a scrolling line. */
  page?: boolean;
  /** Seconds to look through the piece before it starts, as in a sight-reading test. */
  preview?: number;
  /** Sight-reading: the results say how far the player kept going. */
  sight?: boolean;
  /** Offers a new piece after a run. */
  onNew?: () => void;
  /** Extra buttons for the top bar. */
  actions?: ReactNode;
}

/** What the practice screen shows: the view, lit keys and key names. */
type Shown = Pick<Settings, 'view' | 'lightKeys' | 'labels'>;

/** What a guide shows: falling notes over the sheet, the sheet with the keys to play lit up, or the sheet alone without key names. */
function guideShows(guide: Guide, labels: LabelStyle, page: boolean): Shown {
  if (guide === 'notes') return { view: 'both', lightKeys: true, labels };
  const view = page ? 'page' : 'sheet';
  if (guide === 'lights') return { view, lightKeys: true, labels };
  return { view, lightKeys: false, labels: 'none' };
}

/** The guide a view amounts to. */
function guideOf({ view, lightKeys }: Shown): Guide {
  return view === 'both' || view === 'notes' ? 'notes' : lightKeys ? 'lights' : 'sheet';
}

/** Standard deviation of the timing offsets, in ms. */
function spreadOf(timing: { offsetMs: number }[]): number {
  const mean = timing.reduce((sum, t) => sum + t.offsetMs, 0) / timing.length;
  return Math.sqrt(timing.reduce((sum, t) => sum + (t.offsetMs - mean) ** 2, 0) / timing.length);
}

/**
 * Opacity of the falling notes under the sheet, by stars earned on the piece: the more
 * of it the player has learned, the more they read from the sheet.
 */
const NOTE_FADE = [1, 0.7, 0.45, 0.25];

/** Drops a saved loop that no longer fits the piece. */
function fitLoop(config: Partial<SessionConfig> | undefined, length: number): Partial<SessionConfig> | undefined {
  const loop = config?.loop;
  if (!loop || (loop.start >= 0 && loop.start < loop.end && loop.end <= length + 1e-6)) return config;
  return { ...config, loop: null };
}

/** Elements where Space and the arrow keys already mean something. */
function ownsKeys(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  if (!el?.tagName) return false;
  return ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'A', 'SUMMARY'].includes(el.tagName) || el.isContentEditable;
}

interface Option<T> {
  value: T;
  label: ReactNode;
  title?: string;
  className?: string;
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T;
  options: Option<T>[];
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div className={`seg ${className ?? ''}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} className={o.className} aria-pressed={o.value === value} title={o.title} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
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

export function Practice({
  def,
  title,
  subtitle,
  onBack,
  onResult,
  onContinue,
  initial,
  onConfig,
  stars = 0,
  goal,
  guide,
  windows,
  page = false,
  preview,
  sight = false,
  onNew,
  actions,
}: PracticeProps) {
  const settings = useSettings();
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;
  const onConfigRef = useRef(onConfig);
  onConfigRef.current = onConfig;
  const initialRef = useRef(initial);
  const goalRef = useRef(goal ?? SONG_GOAL);
  const windowsRef = useRef(windows ?? WINDOWS);

  // A lesson step keeps its view to itself; elsewhere the view is a setting.
  const [own, setOwn] = useState<Shown | null>(() => (guide ? guideShows(guide, store.settings.labels, page) : null));
  const shown: Shown = own ?? { view: settings.view, lightKeys: settings.lightKeys, labels: settings.labels };
  const show = (patch: Partial<Shown>) => (own ? setOwn({ ...own, ...patch }) : store.setSettings(patch));
  const shownGuide = guideOf(shown);
  const guideRef = useRef(shownGuide);
  guideRef.current = shownGuide;

  const score = useMemo(() => scoreOf(def), [def]);
  const session = useMemo(
    () =>
      new PracticeSession(
        score,
        { ...fitLoop(initialRef.current, score.length), latencyMs: store.settings.latencyMs, windows: windowsRef.current, guide: guideRef.current },
        goalRef.current,
      ),
    [score],
  );
  const scheduler = useMemo(
    () =>
      new Scheduler(session, {
        metronome: () => settingsRef.current.metronome,
        metronomeVolume: () => settingsRef.current.metronomeVolume,
      }),
    [session],
  );
  const bus = useMemo(() => new FrameBus(), []);

  const [config, setConfigState] = useState<SessionConfig>(session.config);
  const [playing, setPlaying] = useState(false);
  const [atStart, setAtStart] = useState(true);
  const [result, setResult] = useState<RunResult | null>(null);
  // The microphone records each run from its start, for listening back.
  const [recording, setRecording] = useState<Recording | null>(null);
  const taping = useRef(false);
  const dropTape = useCallback(() => {
    mic.tape.discard();
    taping.current = false;
    setRecording(null);
  }, []);
  const focus = useProgress().focus[def.id];
  const [mirror, setMirror] = useState(false);
  const [expected, setExpected] = useState<{ keys: Map<number, Hand>; fingers: Map<number, number> }>({ keys: new Map(), fingers: new Map() });
  const [flash, setFlash] = useState<Map<number, 'good' | 'bad'>>(new Map());
  const [toast, setToast] = useState<string | null>(null);
  const [countIn, setCountIn] = useState(0);
  const [previewLeft, setPreviewLeft] = useState(preview ?? 0);

  const [lo, hi] = useMemo(() => rangeFor(score.range[0], score.range[1]), [score]);
  const userHands: Hand[] = config.hands === 'both' || config.mode === 'listen' ? score.hands : [config.hands];

  // The session counts the most help shown during a run against its goal.
  useEffect(() => {
    session.setConfig({ guide: shownGuide });
  }, [session, shownGuide]);

  useEffect(() => {
    setConfigState(session.config);
    setResult(null);
    computerKeys.base = fitBase(score.range[0], score.range[1]);
    piano.prepare(score.notes.map((n) => n.midi));
  }, [session, score]);

  const apply = useCallback(
    (patch: Partial<SessionConfig>, pause = false) => {
      if (pause) session.pause();
      session.setConfig(patch);
      scheduler.reset();
      setConfigState({ ...session.config });
      setResult(null);
      dropTape();
      onConfigRef.current?.(session.config);
    },
    [session, scheduler, dropTape],
  );

  const toggle = useCallback(() => {
    setPreviewLeft(0);
    if (session.playing) {
      session.pause();
      scheduler.reset();
    } else {
      audio.ensure();
      setResult(null);
      session.play(performance.now());
    }
    setPlaying(session.playing);
  }, [session, scheduler]);

  const seek = useCallback(
    (beat: number) => {
      session.seek(beat);
      scheduler.reset();
      setResult(null);
      dropTape();
    },
    [session, scheduler, dropTape],
  );

  const restart = useCallback(() => {
    session.restart();
    scheduler.reset();
    setResult(null);
    dropTape();
  }, [session, scheduler, dropTape]);

  const seekBar = useCallback(
    (delta: number) => {
      const i = measureAt(score, session.pos + 1e-6);
      const m = score.measures[Math.max(0, Math.min(score.measures.length - 1, i + delta))];
      if (m) seek(m.start);
    },
    [score, session, seek],
  );

  // The look through a sight-reading piece counts down, then the piece starts if sound can play.
  const previewing = previewLeft > 0;
  useEffect(() => {
    if (!previewing) return;
    const timer = window.setInterval(() => {
      setPreviewLeft((left) => {
        if (left > 1) return left - 1;
        if (audio.ctx?.state === 'running' && !session.playing) {
          session.play(performance.now());
          setPlaying(true);
        }
        return 0;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [previewing, session]);

  // Session events.
  useEffect(() => {
    const flashTimers = new Map<number, number>();
    const offJudge = session.onJudgement((j) => {
      if (j.kind === 'miss') return;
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
    const offFinish = session.onFinish((r) => {
      setRecording(taping.current ? mic.tape.stop() : null);
      taping.current = false;
      setResult(r);
      onResultRef.current?.(r);
    });
    let toastTimer = 0;
    const offPass = session.onPass((pass, acc) => {
      setToast(`Loop ${pass}: ${Math.round(acc * 100)}%`);
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => setToast(null), 1800);
    });
    return () => {
      offJudge();
      offFinish();
      offPass();
      flashTimers.forEach((t) => window.clearTimeout(t));
      window.clearTimeout(toastTimer);
    };
  }, [session]);

  // Player input.
  useEffect(() => {
    return input.subscribe((e) => {
      if (!e.on) {
        session.noteOff(e.midi, e.time);
        return;
      }
      if (e.source === 'mic' && !micAccepts(session, e.midi, e.sure ?? false, e.time)) return;
      const before = session.playing;
      session.noteOn(e.midi, e.time, e.source, e.velocity);
      if (!before && session.playing) {
        audio.ensure();
        setResult(null);
      }
    });
  }, [session]);

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (ownsKeys(e.target) || e.ctrlKey || e.metaKey || e.altKey || result) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) toggle();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        seekBar(-1);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        seekBar(1);
      } else if (e.code === 'Home') {
        e.preventDefault();
        restart();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle, seekBar, restart, result]);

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
      bus.run(now);

      const keys = new Map<number, Hand>();
      const fingers = new Map<number, number>();
      const step = session.currentStep();
      if (step) {
        for (const id of step.ids) {
          if (session.stepHit.has(id)) continue;
          const n = score.notes[id];
          keys.set(n.midi, n.hand);
          if (n.finger) fingers.set(n.midi, n.finger);
        }
      } else if (session.playing) {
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
        const want = micExpected(session);
        const m = want.join();
        if (m !== micSig) {
          micSig = m;
          mic.setExpected(want);
        }
      }
      const inputDelayMs = mic.state === 'on' ? MIC_DELAY_MS : 0;
      if (session.config.inputDelayMs !== inputDelayMs) session.setConfig({ inputDelayMs });

      if (session.playing !== wasPlaying) {
        wasPlaying = session.playing;
        setPlaying(session.playing);
        if (!session.playing) mic.tape.pause();
        else if (taping.current) mic.tape.resume();
        else if (session.config.mode !== 'listen') {
          mic.tape.start();
          taping.current = true;
        }
      }
      const start = !session.playing && session.pos < 1e-6;
      if (start !== wasAtStart) {
        wasAtStart = start;
        setAtStart(start);
      }
      const unit = clickUnit(score.time);
      const count = session.countingIn ? Math.floor((session.countInTotal - session.countInLeft) / unit + 1e-6) + 1 : 0;
      if (count !== shownCount) {
        shownCount = count;
        setCountIn(count);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      session.pause();
      piano.cancelScheduled();
      mic.setExpected([]);
      mic.tape.discard();
      taping.current = false;
    };
  }, [session, scheduler, bus, score]);

  // Size the sheet from the space available.
  const stage = useRef<HTMLDivElement>(null);
  const [stageH, setStageH] = useState(400);
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setStageH(Math.round(el.clientHeight / 10) * 10));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const view: ViewChoice = shown.view;
  const falling = view === 'both' || view === 'notes';
  const sheetH = view === 'sheet' ? Math.max(150, Math.min(340, stageH - 8)) : Math.max(130, Math.min(230, Math.round(stageH * 0.42)));

  const keysBase = useKeysBase();
  const fineHint = settings.keyHints && typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches;
  const bars = score.measures.filter((m) => m.number > 0);
  const loopBars = config.loop
    ? [measureAt(score, config.loop.start), measureAt(score, config.loop.end - 1e-6)].map((i) => score.measures[i].number)
    : null;

  const setLoopBars = (from: number, to: number) => {
    const a = bars.find((m) => m.number === from);
    const b = bars.find((m) => m.number === to);
    if (!a || !b) return;
    apply({ loop: { start: a.start, end: b.start + b.length } }, true);
  };
  const startLoop = () => {
    const m = score.measures[measureAt(score, session.pos + 1e-6)];
    const from = Math.max(1, m.number);
    setLoopBars(from, Math.min(bars[bars.length - 1].number, from + 1));
  };

  const hint =
    config.mode === 'wait'
      ? shown.lightKeys
        ? 'Play the highlighted keys to begin. The music waits for each note.'
        : 'Play the first notes to begin. The music waits for each note.'
      : config.mode === 'play'
        ? config.countIn
          ? 'Press play. After a bar of clicks the music keeps time, so play each note as it reaches the keys.'
          : 'Press play. The music keeps time, so play each note as it reaches the keys.'
        : 'Press play to hear the piece.';

  return (
    <FrameContext.Provider value={bus}>
      <div className={`practice view-${view}`}>
        <header className="practice-top">
          {onBack && (
            <button className="icon-btn" onClick={onBack} aria-label="Back">
              <BackIcon />
            </button>
          )}
          <div className="practice-title">
            <h1>{title}</h1>
            {subtitle && <p>{subtitle}</p>}
            {focus && (
              <p className="focus-line">
                <b>Working on:</b> {focus}
              </p>
            )}
          </div>
          {actions}
          <InputButton />
        </header>

        <div className="stage" ref={stage}>
          {view === 'page' && <PageView session={session} showFingers={settings.fingers} userHands={userHands} onSeek={seek} />}
          {(view === 'both' || view === 'sheet') && (
            <SheetView
              session={session}
              height={sheetH}
              showFingers={settings.fingers}
              userHands={userHands}
              loop={config.loop}
              onSeek={seek}
              onScrub={(active) => {
                if (active && session.playing) {
                  session.pause();
                  scheduler.reset();
                  setPlaying(false);
                }
              }}
            />
          )}
          {falling && (
            <FallingNotes
              session={session}
              lo={lo}
              hi={hi}
              labels={shown.labels}
              fade={view === 'both' && settings.fadeNotes ? NOTE_FADE[Math.max(0, Math.min(3, stars))] : 1}
            />
          )}
          {countIn > 0 && (
            <div className="count-in" aria-live="assertive">
              {countIn}
            </div>
          )}
          {toast && (
            <div className="toast" role="status">
              {toast}
            </div>
          )}
          {previewing && (
            <div className="look-through" role="status">
              <span>
                Look through the piece: <b>{previewLeft}</b> s
              </span>
              <button className="btn primary small" onClick={toggle}>
                Start now
              </button>
            </div>
          )}
          {atStart && !playing && !result && countIn === 0 && !previewing && <div className="start-hint">{hint}</div>}
        </div>

        <Keyboard
          lo={lo}
          hi={hi}
          expected={shown.lightKeys ? expected.keys : undefined}
          fingers={settings.fingers && shown.lightKeys ? expected.fingers : undefined}
          flash={flash}
          labels={shown.labels}
          keyFifths={score.keyFifths}
          hintBase={fineHint ? keysBase : null}
        />

        <div className="controls">
          <ProgressBar session={session} loop={config.loop} onSeek={seek} />
          <div className="controls-row">
            <div className="transport">
              <button className="play-btn" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} title={playing ? 'Pause (Space)' : 'Play (Space)'}>
                {playing ? <PauseIcon /> : <PlayIcon />}
              </button>
              <button className="icon-btn" onClick={restart} aria-label="Back to the start" title="Back to the start">
                <RestartIcon />
              </button>
            </div>
            <Segmented<Mode>
              label="Mode"
              value={config.mode}
              onChange={(mode) => apply({ mode }, true)}
              options={[
                { value: 'wait', label: 'Wait', title: 'The music waits for you' },
                { value: 'play', label: 'Play', title: 'Play in time' },
                { value: 'listen', label: 'Listen', title: 'Listen and watch' },
              ]}
            />
            {score.hands.length > 1 && (
              <Segmented<HandChoice>
                label="Hands"
                value={config.hands}
                onChange={(hands) => apply({ hands }, true)}
                options={[
                  { value: 'L', label: 'L', title: 'Left hand only', className: 'hand-L' },
                  { value: 'both', label: 'Both', title: 'Both hands' },
                  { value: 'R', label: 'R', title: 'Right hand only', className: 'hand-R' },
                ]}
              />
            )}
            <label className="tempo" htmlFor="tempo">
              <span>
                Tempo <b>{Math.round(config.tempo * 100)}%</b>
              </span>
              <input
                id="tempo"
                type="range"
                min={25}
                max={150}
                step={5}
                value={Math.round(config.tempo * 100)}
                onChange={(e) => apply({ tempo: Number(e.target.value) / 100 })}
              />
            </label>
            <div className="tools">
              <button
                className={`icon-btn ${settings.metronome ? 'on' : ''}`}
                onClick={() => store.setSettings({ metronome: !settings.metronome })}
                aria-pressed={settings.metronome}
                aria-label="Metronome"
                title="Metronome"
              >
                <MetronomeIcon />
              </button>
              <button
                className={`icon-btn ${mirror ? 'on' : ''}`}
                onClick={() => setMirror(!mirror)}
                aria-pressed={mirror}
                aria-label="Mirror: check posture and hand shape with the camera"
                title="Mirror"
              >
                <CameraIcon />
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
              <Popover label="More options" icon={<MoreIcon />}>
                <MoreOptions config={config} apply={apply} settings={settings} shown={shown} show={show} hasHands={score.hands.length > 1} />
              </Popover>
            </div>
          </div>
        </div>

        {mirror && <Mirror onClose={() => setMirror(false)} />}

        {result && (
          <Results
            result={result}
            score={score}
            goal={goalRef.current}
            onAgain={() => {
              restart();
              audio.ensure();
              session.play(performance.now());
              setPlaying(true);
            }}
            onContinue={onContinue}
            onNew={onNew}
            onBack={onBack}
            sight={sight}
            listen={<ListenBack take={result.take} recording={recording} id={def.id} />}
          />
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

function MoreOptions({
  config,
  apply,
  settings,
  shown,
  show,
  hasHands,
}: {
  config: SessionConfig;
  apply: (p: Partial<SessionConfig>) => void;
  settings: Settings;
  shown: Shown;
  show: (patch: Partial<Shown>) => void;
  hasHands: boolean;
}) {
  return (
    <div className="pop-body">
      <span className="pop-label">Show</span>
      <Segmented<ViewChoice>
        label="Show"
        value={shown.view}
        onChange={(v) => show({ view: v })}
        options={[
          { value: 'both', label: 'Both' },
          { value: 'sheet', label: 'Sheet' },
          { value: 'page', label: 'Page' },
          { value: 'notes', label: 'Notes' },
        ]}
      />
      <span className="pop-label">Note names</span>
      <Segmented<LabelStyle>
        label="Note names"
        value={shown.labels}
        onChange={(v) => show({ labels: v })}
        options={[
          { value: 'letters', label: 'C D E' },
          { value: 'solfege', label: 'Do Re Mi' },
          { value: 'none', label: 'Off' },
        ]}
      />
      <label className="check">
        <input type="checkbox" checked={shown.lightKeys} onChange={(e) => show({ lightKeys: e.target.checked })} />
        Light up the keys to play
      </label>
      <label className="check">
        <input type="checkbox" checked={settings.fingers} onChange={(e) => store.setSettings({ fingers: e.target.checked })} />
        Fingering
      </label>
      {shown.view === 'both' && (
        <label className="check">
          <input type="checkbox" checked={settings.fadeNotes} onChange={(e) => store.setSettings({ fadeNotes: e.target.checked })} />
          Fade the falling notes as you earn stars
        </label>
      )}
      <label className="check">
        <input type="checkbox" checked={config.countIn} onChange={(e) => apply({ countIn: e.target.checked })} />
        Count in before Play mode
      </label>
      {hasHands && (
        <label className="check">
          <input type="checkbox" checked={config.accompany} onChange={(e) => apply({ accompany: e.target.checked })} />
          Play the other hand for me
        </label>
      )}
    </div>
  );
}

/** How to earn the stars a run's setup held back. */
function capTip(result: RunResult, goal: Goal): string | null {
  switch (result.capped) {
    case 'input':
      return 'Notes played on the computer keys or the screen earn one star. Play on a piano, through MIDI or the microphone, for more.';
    case 'guide':
      return goal.guide === 'sheet'
        ? 'Play it from the sheet alone, without the falling notes or the lit keys, for all three stars.'
        : 'Play it from the sheet, without the falling notes, for all three stars.';
    case 'mode':
      return 'Wait mode earns one star. Play it in time for all three.';
    case 'tempo':
      return goal.tempo >= 1 ? 'Play it at full tempo for all three stars.' : `Play it at ${Math.round(goal.tempo * 100)}% tempo or faster for all three stars.`;
    case 'hands':
      return goal.hands === 'both' ? 'Play it with both hands for all three stars.' : `Play it with the ${goal.hands === 'R' ? 'right' : 'left'} hand for all three stars.`;
    default:
      return null;
  }
}

function Results({
  result,
  score,
  goal,
  onAgain,
  onContinue,
  onNew,
  onBack,
  sight,
  listen,
}: {
  result: RunResult;
  score: Score;
  goal: Goal;
  onAgain: () => void;
  onContinue?: () => void;
  onNew?: () => void;
  onBack?: () => void;
  sight: boolean;
  listen: ReactNode;
}) {
  const pct = Math.round(result.accuracy * 100);
  const heading = !result.complete
    ? 'Section done'
    : result.stars === 3
      ? 'Beautifully played'
      : result.stars === 2
        ? 'Well played'
        : result.stars === 1
          ? 'Nice work'
          : 'Keep going';
  // How steady the notes were, around their average.
  const spread = result.timing.length >= 4 ? `, give or take ${Math.round(spreadOf(result.timing))} ms` : '';
  const timing =
    result.mode === 'play' && result.hit > 0
      ? Math.abs(result.meanOffsetMs) < 25
        ? `Your timing was on the beat${spread}.`
        : result.meanOffsetMs > 0
          ? `You played about ${Math.round(result.meanOffsetMs)} ms late on average${spread}.`
          : `You played about ${Math.round(-result.meanOffsetMs)} ms early on average${spread}.`
      : null;
  // Sight-reading is about keeping going: the bars where the player played any of their notes.
  let kept: string | null = null;
  if (sight && result.mode === 'play') {
    const mine = score.notes.filter((n) => result.hands === 'both' || n.hand === result.hands);
    const bars = new Set(mine.map((n) => measureAt(score, n.start)));
    const played = new Set(result.timing.map((t) => measureAt(score, score.notes[t.id].start)));
    kept = `You kept going through ${[...bars].filter((b) => played.has(b)).length} of ${bars.size} bars.`;
  }
  // Touch from a MIDI keyboard: how many of each marking came through.
  const t = result.touch;
  const touchParts = t
    ? (
        [
          ['dynamics', t.dynamics],
          ['accents', t.accents],
          ['staccato', t.staccato],
          ['legato', t.legato],
        ] as const
      )
        .filter(([, tally]) => tally)
        .map(([name, tally]) => `${name} ${tally!.right} of ${tally!.total}`)
    : [];
  const touch = touchParts.length ? `Touch: ${touchParts.join(', ')}.` : result.touchMarks && !t ? 'Play on a MIDI keyboard to have your dynamics and touch checked.' : null;
  const tip =
    capTip(result, goal) ??
    (result.stars < 2
      ? result.mode === 'play'
        ? 'Try Wait mode or a slower tempo, and loop the bars that trip you up.'
        : 'Slow the tempo down and loop the bars that trip you up.'
      : result.mode === 'wait'
        ? 'Ready for Play mode, where the music keeps going without you.'
        : result.tempo < 1
          ? 'Try it a little faster next time.'
          : null);
  return (
    <div className="results" role="dialog" aria-modal="true" aria-labelledby="results-title">
      <div className="results-card">
        <Stars value={result.complete ? result.stars : 0} />
        <h2 id="results-title">{heading}</h2>
        <p className="big">{pct}%</p>
        <dl className="tally">
          <div>
            <dt>Right</dt>
            <dd>{result.hit}</dd>
          </div>
          {result.mode === 'play' && (
            <div>
              <dt>Missed</dt>
              <dd>{result.missed}</dd>
            </div>
          )}
          <div>
            <dt>Wrong keys</dt>
            <dd>{result.wrong}</dd>
          </div>
          <div>
            <dt>Tempo</dt>
            <dd>{Math.round(result.tempo * 100)}%</dd>
          </div>
        </dl>
        {kept && <p>{kept}</p>}
        {timing && <p>{timing}</p>}
        {touch && <p>{touch}</p>}
        {result.mode === 'play' && result.timing.length > 1 && <TimingChart timing={result.timing} score={score} windows={result.windows} />}
        {tip && <p className="muted">{tip}</p>}
        {listen}
        <div className="row">
          <button className="btn" onClick={onAgain} autoFocus>
            Play again
          </button>
          {onNew && (
            <button className="btn" onClick={onNew}>
              New piece
            </button>
          )}
          {onContinue ? (
            <button className="btn primary" onClick={onContinue}>
              Continue
            </button>
          ) : (
            onBack && (
              <button className="btn primary" onClick={onBack}>
                Done
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
}
