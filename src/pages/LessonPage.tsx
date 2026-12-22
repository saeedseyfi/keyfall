// A lesson, one step at a time: things to read, keys to find on the piano, pieces to play
// and drills. The piano takes the player through it: a key goes on from what there is to read
// and answers the questions, and what went wrong comes again. What a lesson teaches is
// learned afterwards, by playing it for real.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { activityById } from '../content/activities';
import { SCORED, lessonById, type Lesson, type Step, type Unit } from '../content/course';
import { PLAYBACK_LEVELS, RHYTHM_LEVELS } from '../content/drills';
import { PATH } from '../content/path';
import { skillById } from '../content/skills';
import { onAnswer } from '../lib/input/answer';
import { input, type NoteEvent } from '../lib/input/hub';
import { mic } from '../lib/input/mic';
import { GOOD_TIMES, countFor, lastLook, lessonStatus, proofStatus, runOfDrill } from '../lib/journey';
import { wayOn } from '../lib/practice/coach';
import { DEFAULT_CONFIG, windowsFor } from '../lib/practice/session';
import { back, go } from '../lib/router';
import { dayKey, recordLesson, recordRun, useProgress, useSettings } from '../lib/store';
import { faultOf } from '../lib/video/checks';
import type { View } from '../lib/video/views';
import { Coach } from '../ui/Coach';
import { Do, Screen } from '../ui/Do';
import { Choices } from '../ui/drills/choice';
import { EarTest } from '../ui/drills/EarTest';
import { Improvise } from '../ui/drills/Improvise';
import { PlaybackTest } from '../ui/drills/PlaybackTest';
import { TapTest } from '../ui/drills/TapTest';
import { rangeFor } from '../ui/geometry';
import { GoOn, STAY, Ways, type Onward } from '../ui/GoOn';
import { CameraIcon, CheckIcon, CloseIcon } from '../ui/Icons';
import { Keyboard } from '../ui/Keyboard';
import { Listening } from '../ui/Listening';
import { MiniStaff, miniNotes } from '../ui/MiniStaff';
import { Times } from '../ui/Outcome';
import { VideoCheck } from '../ui/VideoCheck';
import { useAwake } from '../ui/wake';
import { NotThere } from './TestPage';

/** Keys shown for find steps: C3 to B5, so each target appears once per octave. */
const FIND_RANGE: [number, number] = [48, 83];

/** The score of a take that gets a step of a lesson done, short of a good run. */
const TRIED = 0.4;
/** Keys pictured are there to be tried out, so only one left alone for this long goes on, in ms. */
const TRYING_MS = 2000;
/** Slips after which the keys to find are shown. */
const SHOW_AFTER = 4;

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
  return (
    <LessonRunner
      key={id}
      lesson={found.lesson}
      unit={found.unit}
      onBack={leave}
      then={{ label: 'On to today’s practice', go: () => go('now') }}
      more={[{ label: 'Back to the path', go: leave }]}
    />
  );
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

interface RunnerProps {
  lesson: Lesson;
  unit: Unit;
  onBack: () => void;
  /** What comes after the lesson. */
  then: Onward;
  more?: Onward[];
}

export function LessonRunner({ lesson, unit, onBack, then, more }: RunnerProps) {
  useAwake();
  const progress = useProgress();
  const earlier = progress.lessons[lesson.id]?.stars ?? 0;
  const [at, setAt] = useState(0);
  const [stepDone, setStepDone] = useState(false);
  /** How the last set of a drill went, and the sets that went wrong. */
  const [drilled, setDrilled] = useState<{ good: boolean; failed: number } | null>(null);
  const [round, setRound] = useState(0);
  const [finished, setFinished] = useState<number | null>(null);
  const [filming, setFilming] = useState<View | null>(null);
  const stars = useRef(new Map<number, number>());
  const steps = lesson.steps;
  const step = steps[at];
  const last = at + 1 >= steps.length;

  const show = (i: number) => {
    setAt(i);
    setStepDone(false);
    setDrilled(null);
    setRound(0);
  };
  const next = () => {
    if (!last) return show(at + 1);
    const earned = steps.map((s, i) => (SCORED.has(s.kind) ? (stars.current.get(i) ?? 0) : null)).filter((v): v is number => v !== null);
    const total = earned.length ? Math.min(...earned) : 3;
    recordLesson(lesson.id, total, dayKey());
    setFinished(total);
  };

  if (finished !== null) {
    // A lesson finished before stays complete.
    const complete = finished > 0 || earlier > 0;
    const undone = steps.findIndex((s, i) => SCORED.has(s.kind) && !stars.current.get(i));
    const again = () => {
      show(Math.max(0, undone));
      setFinished(null);
    };
    const opened = PATH.flatMap((u) => u.proofs).filter((p) => p.after === lesson.id);
    return (
      <Screen
        title={lesson.title}
        subtitle={unit.title}
        onBack={onBack}
        foot={<Ways way={complete ? 'next' : 'again'} after={STAY.result} next={then} again={complete ? undefined : { label: 'Back to what’s left', go: again }} more={more} />}
      >
        <div className="between">
          <h2>{complete ? 'Lesson done' : 'Not done yet'}</h2>
          {!complete && <p>“{steps[Math.max(0, undone)].title}” still needs a run that is mostly right.</p>}
          {complete && (opened.length > 0 || lesson.teaches.length > 0) && (
            <>
              <p>{opened.length ? `Now make it yours: right ${GOOD_TIMES} times, with something else in between.` : 'You covered:'}</p>
              <ul className="done-list">
                {opened.map((p) => (
                  <li key={p.id}>
                    <Times status={proofStatus(progress, p)} /> <span>{p.title}</span>
                  </li>
                ))}
                {!opened.length &&
                  lesson.teaches.map((id) => (
                    <li key={id}>
                      <CheckIcon /> <span>{skillById(id)!.title}</span>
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
  /** Each set of a drill is a new one. */
  const set = `${at}-${round}`;
  const drill = {
    count: step.kind === 'ear' || step.kind === 'tap' || step.kind === 'playback' ? (step.count ?? countFor(step.kind)) : undefined,
    onDone: (s: number, share = 1) => {
      earn(s);
      const run = step.kind === 'ear' || step.kind === 'tap' || step.kind === 'playback' ? runOfDrill(step.kind, share) : null;
      if (activity && run) recordRun(activity, run);
      const good = run?.good ?? s > 0;
      setDrilled((d) => ({ good, failed: (d?.failed ?? 0) + (good ? 0 : 1) }));
    },
  };
  const where = `${lesson.title} · ${at + 1} of ${steps.length}`;
  const onward: Onward = { label: last ? 'Finish the lesson' : 'Next', go: next };

  // Sight-reading, and pieces the lesson has played for real, are recorded and read.
  const real = step.kind === 'sight' ? activity : step.kind === 'play' && step.real ? step.song.id : null;
  if (real) {
    return <Do key={at} activity={activityById(real)!} subtitle={where} onBack={onBack} onRun={(run) => earn(run.good ? 3 : run.score >= TRIED ? 1 : 0)} next={onward} />;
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
        readyLabel={onward.label}
        rest={onward}
      />
    );
  }

  const reads = step.kind === 'read';
  const drills = SCORED.has(step.kind);
  const again = () => {
    setRound((n) => n + 1);
    setStepDone(false);
  };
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
            <EarTest key={set} drill={step.drill} {...drill} />
          </StepText>
        )}
        {step.kind === 'tap' && (
          <StepText step={step}>
            <Listening>
              <TapTest key={set} level={RHYTHM_LEVELS[step.level]} echo={step.echo ?? false} windows={windowsFor(unit.stage)} auto={round > 0} {...drill} />
            </Listening>
          </StepText>
        )}
        {step.kind === 'playback' && (
          <StepText step={step}>
            <Listening>
              <PlaybackTest key={set} spec={PLAYBACK_LEVELS[step.level].spec} {...drill} />
            </Listening>
          </StepText>
        )}
        {step.kind === 'improvise' && (
          <StepText step={step}>
            <Listening>
              <Improvise key={set} keyName={step.key} bars={step.bars ?? 4} answer={step.answer} auto={round > 0} onDone={drill.onDone} />
            </Listening>
          </StepText>
        )}
      </main>
      <footer className="lesson-foot">
        {(reads || (stepDone && !drills)) && (
          <GoOn
            key={at}
            onGo={next}
            after={reads ? undefined : step.kind === 'quiz' ? STAY.result : STAY.short}
            quiet={reads && step.keys ? TRYING_MS : undefined}
            beside={
              at > 0 && (
                <button className="btn ghost" onClick={() => show(at - 1)}>
                  Back
                </button>
              )
            }
          >
            {onward.label}
          </GoOn>
        )}
        {drills && stepDone && drilled && <Ways way={wayOn(drilled)} after={STAY.result} next={onward} again={{ label: 'Another go', go: again }} />}
        {!reads && !stepDone && (
          <button className="btn ghost" onClick={next}>
            Skip for now
          </button>
        )}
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
  const [asked, setAsked] = useState(false);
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
  const reveal = asked || misses >= SHOW_AFTER;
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
        <button className="btn ghost" onClick={() => setAsked(true)}>
          Show me where
        </button>
      )}
    </>
  );
}

function QuizStep({ step, onDone }: { step: Extract<Step, { kind: 'quiz' }>; onDone: () => void }) {
  const [right, setRight] = useState(false);
  const [wrong, setWrong] = useState<number[]>([]);
  // The key that went on to the question doesn't answer it.
  const [opened] = useState(() => performance.now() + 700);
  return (
    <div className="step">
      <h1>{step.title}</h1>
      <p>{step.question}</p>
      {step.staff && (
        <div className="figure">
          <MiniStaff clef={step.staff.clef} notes={miniNotes(step.staff.notes)} keyFifths={step.staff.keyFifths} height={130} label="The notes in the question" />
        </div>
      )}
      <Choices
        options={step.options}
        right={right ? step.answer : null}
        wrong={wrong}
        open={!right}
        since={() => opened}
        onChoose={(k) => {
          if (k !== step.answer) return setWrong([...wrong, k]);
          setRight(true);
          onDone();
        }}
      />
      <p className={`feedback ${right ? 'good' : ''}`} aria-live="polite">
        {right ? step.explain : wrong.length ? 'Not quite. Try another answer.' : '\u00a0'}
      </p>
    </div>
  );
}
