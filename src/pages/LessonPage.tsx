// A lesson, one step at a time: things to read, keys to find on the piano, pieces to play
// and drills. What it teaches is proven afterwards, by playing it for real.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { activityById } from '../content/activities';
import { SCORED, lessonById, type Lesson, type Step, type Unit } from '../content/course';
import { PLAYBACK_LEVELS, RHYTHM_LEVELS } from '../content/drills';
import { PATH } from '../content/path';
import { skillById } from '../content/skills';
import { onAnswer } from '../lib/input/answer';
import { input, type NoteEvent } from '../lib/input/hub';
import { mic } from '../lib/input/mic';
import { countFor, lastLook, lessonStatus, runOfDrill } from '../lib/journey';
import { DEFAULT_CONFIG, windowsFor } from '../lib/practice/session';
import { back } from '../lib/router';
import { dayKey, recordLesson, recordRun, useProgress, useSettings } from '../lib/store';
import { faultOf } from '../lib/video/checks';
import type { View } from '../lib/video/views';
import { Coach } from '../ui/Coach';
import { Do, Screen } from '../ui/Do';
import { EarTest } from '../ui/drills/EarTest';
import { Improvise } from '../ui/drills/Improvise';
import { PlaybackTest } from '../ui/drills/PlaybackTest';
import { TapTest } from '../ui/drills/TapTest';
import { rangeFor } from '../ui/geometry';
import { CameraIcon, CheckIcon, CloseIcon } from '../ui/Icons';
import { Keyboard } from '../ui/Keyboard';
import { Listening } from '../ui/Listening';
import { MiniStaff, miniNotes } from '../ui/MiniStaff';
import { Days } from '../ui/Outcome';
import { VideoCheck } from '../ui/VideoCheck';
import { useAwake } from '../ui/wake';
import { NotThere } from './TestPage';

/** Keys shown for find steps: C3 to B5, so each target appears once per octave. */
const FIND_RANGE: [number, number] = [48, 83];

/** The score of a take that gets a step of a lesson done, short of a good run. */
const TRIED = 0.4;

const leave = () => back('path');

export function LessonPage({ id }: { id: string }) {
  const found = lessonById(id);
  const progress = useProgress();
  // A lesson under way stays open, whatever it changes.
  const [status] = useState(() => found && lessonStatus(progress, found.lesson));
  if (!found || !status) return <NotThere what="This lesson doesn’t exist." onBack={leave} />;
  if (status.state === 'locked') {
    const needs = status.needs;
    const first =
      needs && 'proof' in needs
        ? `First get “${needs.proof.title}” right once, playing it for real.`
        : needs && 'lesson' in needs
          ? `It comes after “${needs.lesson.title}”.`
          : needs && 'unit' in needs
            ? `It opens once you have passed the test of the unit “${needs.unit.unit.title}”.`
            : '';
    return <NotThere what={`This lesson isn’t open yet. ${first}`} onBack={leave} />;
  }
  return <LessonRunner key={id} lesson={found.lesson} unit={found.unit} onBack={leave} onDone={leave} />;
}

/** The activity a drill in a lesson is, so that a good set there counts like any other. */
function activityOf(step: Step): string | null {
  switch (step.kind) {
    case 'ear':
      return `ear-${step.drill}`;
    case 'tap':
      return `${step.echo ? 'echo' : 'tap'}-${step.level}`;
    case 'playback':
      return `playback-${step.level}`;
    case 'sight':
      return `sight-${step.level}`;
    default:
      return null;
  }
}

export function LessonRunner({ lesson, unit, onBack, onDone }: { lesson: Lesson; unit: Unit; onBack: () => void; onDone: () => void }) {
  useAwake();
  const earlier = useProgress().lessons[lesson.id]?.stars ?? 0;
  const [at, setAt] = useState(0);
  const [stepDone, setStepDone] = useState(false);
  const [finished, setFinished] = useState<number | null>(null);
  const [filming, setFilming] = useState<View | null>(null);
  const stars = useRef(new Map<number, number>());
  const steps = lesson.steps;
  const step = steps[at];
  const last = at + 1 >= steps.length;

  const next = () => {
    if (!last) {
      setAt(at + 1);
      setStepDone(false);
      return;
    }
    const earned = steps.map((s, i) => (SCORED.has(s.kind) ? (stars.current.get(i) ?? 0) : null)).filter((v): v is number => v !== null);
    const total = earned.length ? Math.min(...earned) : 3;
    recordLesson(lesson.id, total);
    setFinished(total);
  };

  if (finished !== null) {
    // A lesson finished before stays complete.
    const complete = finished > 0 || earlier > 0;
    const undone = steps.findIndex((s, i) => SCORED.has(s.kind) && !stars.current.get(i));
    const again = () => {
      setAt(Math.max(0, undone));
      setStepDone(false);
      setFinished(null);
    };
    const opened = PATH.flatMap((u) => u.proofs).filter((p) => p.after === lesson.id);
    return (
      <Screen
        title={lesson.title}
        subtitle={unit.title}
        onBack={onBack}
        foot={
          <button className="btn primary big wide" onClick={complete ? onDone : again}>
            {complete ? 'Carry on' : 'Go back to what’s left'}
          </button>
        }
      >
        <div className="between">
          <h2>{complete ? 'Lesson done' : 'Not done yet'}</h2>
          {!complete && <p>“{steps[Math.max(0, undone)].title}” still needs a run that is mostly right.</p>}
          {complete && (opened.length > 0 || lesson.teaches.length > 0) && (
            <>
              <p>{opened.length ? 'Now make it yours. Get these right on three different days:' : 'You covered:'}</p>
              <ul className="done-list">
                {(opened.length ? opened.map((p) => p.title) : lesson.teaches.map((s) => skillById(s)!.title)).map((t) => (
                  <li key={t}>
                    {opened.length ? <Days days={0} /> : <CheckIcon />} <span>{t}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </Screen>
    );
  }

  const earn = (s: number) => {
    stars.current.set(at, Math.max(stars.current.get(at) ?? 0, s));
    setStepDone(true);
  };
  const activity = activityOf(step);
  const drill = {
    count: step.kind === 'ear' || step.kind === 'tap' || step.kind === 'playback' ? (step.count ?? countFor(step.kind)) : undefined,
    onDone: (s: number, share: number) => {
      earn(s);
      if (activity && (step.kind === 'ear' || step.kind === 'tap' || step.kind === 'playback')) recordRun(activity, runOfDrill(step.kind, share));
    },
  };
  const where = `${lesson.title} · ${at + 1} of ${steps.length}`;
  const onward = last ? 'Finish the lesson' : 'Next';

  // Sight-reading, and pieces the lesson has played for real, are recorded and read.
  const real = step.kind === 'sight' ? activity : step.kind === 'play' && step.real ? step.song.id : null;
  if (real) {
    return (
      <Do
        key={at}
        activity={activityById(real)!}
        subtitle={where}
        onBack={onBack}
        onRun={(run) => earn(run.good ? 3 : run.score >= TRIED ? 1 : 0)}
        actions={() => (
          <button className="btn primary" onClick={next}>
            {onward}
          </button>
        )}
      />
    );
  }

  if (filming) return <VideoCheck view={filming} onBack={() => setFilming(null)} onDone={() => setFilming(null)} />;

  if (step.kind === 'play') {
    const config = { mode: DEFAULT_CONFIG.mode, hands: DEFAULT_CONFIG.hands, tempo: DEFAULT_CONFIG.tempo, accompany: false, ...step.config };
    const guide = step.guide ?? 'notes';
    return (
      <Coach
        key={at}
        def={step.song}
        title={lesson.title}
        subtitle={`${unit.title} · ${at + 1} of ${steps.length}`}
        stages={[{ id: 'step', title: step.title, tip: step.body, config, guide }]}
        at={0}
        onStage={() => undefined}
        goal={{ mode: config.mode, hands: config.hands, tempo: config.tempo, guide }}
        windows={windowsFor(unit.stage)}
        onBack={onBack}
        onResult={(r) => earn(r.complete ? r.stars : 0)}
        onReady={next}
        readyLabel={onward}
      />
    );
  }

  return (
    <div className="lesson">
      <header className="lesson-top">
        <button className="icon-btn" onClick={onBack} aria-label="Close lesson">
          <CloseIcon />
        </button>
        <div className="lesson-progress" role="progressbar" aria-label="Lesson progress" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={at}>
          <i style={{ width: `${(at / steps.length) * 100}%` }} />
        </div>
        <span className="muted step-count">
          {at + 1} of {steps.length}
        </span>
      </header>
      <main className="lesson-body">
        <p className="lesson-crumb muted">
          {unit.title} · {lesson.title}
        </p>
        {step.kind === 'read' && <ReadStep step={step} onFilm={setFilming} />}
        {step.kind === 'find' && <FindStep key={at} step={step} onDone={() => setStepDone(true)} />}
        {step.kind === 'quiz' && <QuizStep key={at} step={step} onDone={() => setStepDone(true)} />}
        {step.kind === 'ear' && (
          <StepText step={step}>
            <EarTest key={at} drill={step.drill} {...drill} />
          </StepText>
        )}
        {step.kind === 'tap' && (
          <StepText step={step}>
            <Listening>
              <TapTest key={at} level={RHYTHM_LEVELS[step.level]} echo={step.echo ?? false} windows={windowsFor(unit.stage)} {...drill} />
            </Listening>
          </StepText>
        )}
        {step.kind === 'playback' && (
          <StepText step={step}>
            <Listening>
              <PlaybackTest key={at} spec={PLAYBACK_LEVELS[step.level].spec} {...drill} />
            </Listening>
          </StepText>
        )}
        {step.kind === 'improvise' && (
          <StepText step={step}>
            <Listening>
              <Improvise key={at} keyName={step.key} bars={step.bars ?? 4} answer={step.answer} onDone={earn} />
            </Listening>
          </StepText>
        )}
      </main>
      <footer className="lesson-foot">
        {SCORED.has(step.kind) && !stepDone && (
          <button className="btn ghost" onClick={next}>
            Skip for now
          </button>
        )}
        <button className="btn primary wide" disabled={step.kind !== 'read' && !stepDone} onClick={next}>
          {last ? 'Finish the lesson' : 'Continue'}
        </button>
      </footer>
    </div>
  );
}

function StepText({ step, children }: { step: { title: string; body: string }; children: ReactNode }) {
  return (
    <div className="step">
      <h1>{step.title}</h1>
      <p>{step.body}</p>
      {children}
    </div>
  );
}

function ReadStep({ step, onFilm }: { step: Extract<Step, { kind: 'read' }>; onFilm: (view: View) => void }) {
  const settings = useSettings();
  const look = lastLook(useProgress().looks, step.look ?? 'body');
  const keys = step.keys ?? [];
  const [lo, hi] = keys.length ? rangeFor(Math.min(...keys), Math.max(...keys)) : [48, 72];
  const expected = new Map(keys.map((k) => [k, 'R' as const]));
  return (
    <div className="step">
      <h1>{step.title}</h1>
      {step.body.map((t, i) => (
        <p key={i}>{t}</p>
      ))}
      {step.staff && (
        <div className="figure">
          <MiniStaff clef={step.staff.clef} notes={miniNotes(step.staff.notes)} keyFifths={step.staff.keyFifths} height={130} label="Notes on a staff" />
        </div>
      )}
      {keys.length > 0 && (
        <Keyboard lo={lo} hi={hi} expected={expected} labels={settings.labels === 'solfege' ? 'solfege' : 'letters'} className="lesson-keys" />
      )}
      {step.look && look?.on === dayKey() && <p>Filmed today. {look.fix.length ? `To change: ${faultOf(look.fix[0])?.title.toLowerCase()}.` : 'It all looks right.'}</p>}
      {step.look && (
        <button className="btn" onClick={() => onFilm(step.look!)}>
          <CameraIcon /> {look?.on === dayKey() ? 'Film it again' : 'Film and check'}
        </button>
      )}
    </div>
  );
}

function FindStep({ step, onDone }: { step: Extract<Step, { kind: 'find' }>; onDone: () => void }) {
  return (
    <div className="step">
      <h1>{step.title}</h1>
      <p>{step.body}</p>
      <Listening>
        <Find step={step} onDone={onDone} />
      </Listening>
    </div>
  );
}

/** Keys to find on the player's own piano; the picture shows those found. */
function Find({ step, onDone }: { step: Extract<Step, { kind: 'find' }>; onDone: () => void }) {
  const [found, setFound] = useState<number[]>([]);
  const [flash, setFlash] = useState<Map<number, 'good' | 'bad'>>(new Map());
  const [reveal, setReveal] = useState(false);
  const [misses, setMisses] = useState(0);
  const [done, setDone] = useState(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    let timer = 0;
    let got: number[] = [];
    let complete = false;
    // Listening for several keys at once would find one of them in many others.
    const listen = () => mic.setExpected(step.chord ? step.targets : step.ordered ? step.targets.slice(got.length, got.length + 1) : []);
    listen();
    const show = (midi: number, kind: 'good' | 'bad') => {
      setFlash(new Map([[midi, kind]]));
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setFlash(new Map()), 300);
    };
    const update = (next: number[]) => {
      got = next;
      setFound(next);
      listen();
    };
    const finish = () => {
      complete = true;
      setDone(true);
      onDoneRef.current();
    };
    const miss = (midi: number) => {
      show(midi, 'bad');
      setMisses((m) => m + 1);
    };
    const inRange = (midi: number) => midi >= FIND_RANGE[0] && midi <= FIND_RANGE[1];
    // A chord counts when its notes sound together, or within a moment of each other.
    const struck = new Map<number, number>();
    const chord = (e: NoteEvent) => {
      if (!e.on || complete || !inRange(e.midi)) return;
      if (!step.targets.includes(e.midi)) {
        if (e.source === 'midi' || e.sure) miss(e.midi);
        return;
      }
      struck.set(e.midi, e.time);
      const sounding = step.targets.filter((t) => input.isHeld(t) || e.time - (struck.get(t) ?? -Infinity) < 1500);
      update(sounding);
      if (sounding.length === step.targets.length) finish();
    };
    const wanted = (midi: number) => (step.ordered ? midi === step.targets[got.length] : step.targets.includes(midi));
    const single = (e: NoteEvent, right: boolean) => {
      // The last key found, still ringing, is no mistake.
      if (complete || !inRange(e.midi) || (got.includes(e.midi) && !(step.ordered && right))) return;
      if (!right) {
        miss(e.midi);
        if (step.ordered) update([]);
        return;
      }
      show(e.midi, 'good');
      update([...got, e.midi]);
      if (got.length === step.targets.length) finish();
    };
    const off = step.chord ? input.subscribe(chord) : onAnswer(wanted, single);
    return () => {
      off();
      window.clearTimeout(timer);
      mic.setExpected([]);
    };
  }, [step]);

  const expected = new Map<number, 'R' | 'L'>(found.map((k) => [k, 'R']));
  if (reveal && !done) {
    const hint = step.ordered ? [step.targets[found.length]] : step.targets;
    for (const k of hint) if (!expected.has(k)) expected.set(k, 'L');
  }
  const left = step.chord ? null : step.targets.length - found.length;

  return (
    <>
      <p className={`feedback ${done ? 'good' : ''}`} aria-live="polite">
        {done ? (
          <>
            <CheckIcon /> Well done.
          </>
        ) : step.ordered && found.length === 0 && misses > 0 ? (
          'Start again from the first key.'
        ) : left !== null && found.length > 0 ? (
          `${left} to go.`
        ) : (
          '\u00a0'
        )}
      </p>
      <Keyboard lo={FIND_RANGE[0]} hi={FIND_RANGE[1]} expected={expected} flash={flash} labels="none" className="lesson-keys" />
      {!done && !reveal && (
        <button className="btn ghost" onClick={() => setReveal(true)}>
          Show me where
        </button>
      )}
      {!done && reveal && (
        <button className="btn ghost" onClick={() => onDoneRef.current()}>
          I’ve found them
        </button>
      )}
    </>
  );
}

function QuizStep({ step, onDone }: { step: Extract<Step, { kind: 'quiz' }>; onDone: () => void }) {
  const [right, setRight] = useState(false);
  const [wrong, setWrong] = useState<number[]>([]);
  return (
    <div className="step">
      <h1>{step.title}</h1>
      <p>{step.question}</p>
      {step.staff && (
        <div className="figure">
          <MiniStaff clef={step.staff.clef} notes={miniNotes(step.staff.notes)} keyFifths={step.staff.keyFifths} height={130} label="The notes in the question" />
        </div>
      )}
      <div className="options">
        {step.options.map((o, k) => (
          <button
            key={k}
            className={`btn option ${wrong.includes(k) ? 'wrong' : ''} ${right && k === step.answer ? 'right' : ''}`}
            disabled={right || wrong.includes(k)}
            onClick={() => {
              if (k === step.answer) {
                setRight(true);
                onDone();
              } else {
                setWrong([...wrong, k]);
              }
            }}
          >
            {o}
          </button>
        ))}
      </div>
      <p className={`feedback ${right ? 'good' : ''}`} aria-live="polite">
        {right ? step.explain : wrong.length ? 'Not quite. Try another answer.' : '\u00a0'}
      </p>
    </div>
  );
}
