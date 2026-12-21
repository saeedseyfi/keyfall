import { useEffect, useRef, useState } from 'react';
import { LESSONS, SCORED, lessonById, type Lesson, type Step, type Unit } from '../content/course';
import { PLAYBACK_LEVELS, RHYTHM_LEVELS, SIGHT_LEVELS } from '../content/drills';
import { input } from '../lib/input/hub';
import { DEFAULT_CONFIG, windowsFor } from '../lib/practice/session';
import { back } from '../lib/router';
import { recordLesson, useProgress, useSettings } from '../lib/store';
import { rangeFor } from '../ui/geometry';
import { EarTest } from '../ui/drills/EarTest';
import { Improvise } from '../ui/drills/Improvise';
import { PlaybackTest } from '../ui/drills/PlaybackTest';
import { TapTest } from '../ui/drills/TapTest';
import { CheckIcon, CloseIcon, Stars } from '../ui/Icons';
import { Keyboard } from '../ui/Keyboard';
import { MiniStaff, miniNotes } from '../ui/MiniStaff';
import { Mirror } from '../ui/Mirror';
import { Practice } from '../ui/Practice';
import { SightReading } from '../ui/SightReading';

/** Keys shown for find steps: C3 to B5, so each target appears once per octave. */
const FIND_RANGE: [number, number] = [48, 83];

export function LessonPage({ id }: { id: string }) {
  const found = lessonById(id);
  if (!found) {
    return (
      <div className="page">
        <h1>Lesson not found</h1>
        <p>
          <a href="#courses">See the course</a>
        </p>
      </div>
    );
  }
  return <LessonRunner key={id} lesson={found.lesson} unit={found.unit} index={found.index} />;
}

function LessonRunner({ lesson, unit, index }: { lesson: Lesson; unit: Unit; index: number }) {
  const earlier = useProgress().lessons[lesson.id]?.stars ?? 0;
  const [at, setAt] = useState(0);
  const [stepDone, setStepDone] = useState(false);
  const [finished, setFinished] = useState<number | null>(null);
  const stars = useRef(new Map<number, number>());
  const steps = lesson.steps;
  const step = steps[at];

  const next = () => {
    if (at + 1 < steps.length) {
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
    const following = LESSONS[index + 1];
    // A lesson finished with a star before stays complete.
    const complete = finished > 0 || earlier > 0;
    const again = () => {
      stars.current.clear();
      setAt(0);
      setStepDone(false);
      setFinished(null);
    };
    return (
      <div className="lesson">
        <div className="lesson-done">
          <Stars value={finished} />
          <h1>{complete ? 'Lesson complete' : 'Not complete yet'}</h1>
          <p className="muted">{complete ? lesson.title : 'Earn at least one star on every piece and drill in the lesson to complete it.'}</p>
          <div className="row">
            {complete ? (
              following && (
                <a className="btn primary" href={`#lesson-${following.id}`}>
                  Next: {following.title}
                </a>
              )
            ) : (
              <button className="btn primary" onClick={again}>
                Try the lesson again
              </button>
            )}
            <a className="btn" href="#courses">
              Back to the course
            </a>
          </div>
        </div>
      </div>
    );
  }

  const earn = (s: number) => {
    stars.current.set(at, Math.max(stars.current.get(at) ?? 0, s));
    setStepDone(true);
  };
  const skip = (
    <button className="btn ghost small" onClick={next}>
      {at + 1 < steps.length ? 'Next step' : 'Finish'}
    </button>
  );

  if (step.kind === 'sight') {
    return (
      <SightReading
        key={at}
        level={SIGHT_LEVELS[step.level]}
        title={step.title}
        subtitle={`${lesson.title} · step ${at + 1} of ${steps.length}`}
        onBack={() => back('courses')}
        onResult={(r) => earn(r.complete ? r.stars : 0)}
        onContinue={next}
        actions={skip}
      />
    );
  }

  if (step.kind === 'play') {
    return (
      <Practice
        key={at}
        def={step.song}
        title={step.title}
        subtitle={`${lesson.title} · step ${at + 1} of ${steps.length}`}
        initial={step.config}
        goal={{
          mode: step.config?.mode ?? DEFAULT_CONFIG.mode,
          hands: step.config?.hands ?? DEFAULT_CONFIG.hands,
          tempo: step.config?.tempo ?? DEFAULT_CONFIG.tempo,
          guide: step.guide,
        }}
        guide={step.guide}
        windows={windowsFor(unit.stage)}
        stars={earlier}
        onBack={() => back('courses')}
        onResult={(r) => earn(r.complete ? r.stars : 0)}
        onContinue={next}
        actions={skip}
      />
    );
  }

  return (
    <div className="lesson">
      <header className="lesson-top">
        <button className="icon-btn" onClick={() => back('courses')} aria-label="Close lesson">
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
        {step.kind === 'read' && <ReadStep step={step} />}
        {step.kind === 'find' && <FindStep key={at} step={step} onDone={() => setStepDone(true)} />}
        {step.kind === 'quiz' && <QuizStep key={at} step={step} onDone={() => setStepDone(true)} />}
        {(step.kind === 'ear' || step.kind === 'tap' || step.kind === 'playback' || step.kind === 'improvise') && (
          <div className="step">
            <h1>{step.title}</h1>
            <p>{step.body}</p>
            {step.kind === 'ear' && <EarTest key={at} drill={step.drill} count={step.count} onDone={earn} />}
            {step.kind === 'tap' && (
              <TapTest key={at} level={RHYTHM_LEVELS[step.level]} echo={step.echo ?? false} count={step.count} windows={windowsFor(unit.stage)} onDone={earn} />
            )}
            {step.kind === 'playback' && <PlaybackTest key={at} spec={PLAYBACK_LEVELS[step.level].spec} count={step.count} onDone={earn} />}
            {step.kind === 'improvise' && <Improvise key={at} keyName={step.key} bars={step.bars ?? 4} answer={step.answer} onDone={earn} />}
          </div>
        )}
      </main>
      <footer className="lesson-foot">
        <button className="btn primary wide" disabled={step.kind !== 'read' && !stepDone} onClick={next}>
          {at + 1 < steps.length ? 'Continue' : 'Finish'}
        </button>
      </footer>
    </div>
  );
}

function ReadStep({ step }: { step: Extract<Step, { kind: 'read' }> }) {
  const settings = useSettings();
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
      {step.mirror && <MirrorStep />}
    </div>
  );
}

function FindStep({ step, onDone }: { step: Extract<Step, { kind: 'find' }>; onDone: () => void }) {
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
    const show = (midi: number, kind: 'good' | 'bad') => {
      setFlash(new Map([[midi, kind]]));
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setFlash(new Map()), 300);
    };
    const update = (next: number[]) => {
      got = next;
      setFound(next);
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
    // A chord counts when its notes are held together, or tapped within a moment of
    // each other (a mouse presses one key at a time).
    const tapped = new Map<number, number>();
    const off = input.subscribe((e) => {
      if (!e.on || complete || e.midi < FIND_RANGE[0] || e.midi > FIND_RANGE[1]) return;
      if (step.chord) {
        if (!step.targets.includes(e.midi)) {
          miss(e.midi);
          return;
        }
        tapped.set(e.midi, e.time);
        const sounding = step.targets.filter((t) => input.isHeld(t) || e.time - (tapped.get(t) ?? -Infinity) < 1500);
        update(sounding);
        if (sounding.length === step.targets.length) finish();
        return;
      }
      if (step.ordered) {
        if (e.midi !== step.targets[got.length]) {
          miss(e.midi);
          update([]);
          return;
        }
      } else if (!step.targets.includes(e.midi)) {
        miss(e.midi);
        return;
      } else if (got.includes(e.midi)) {
        return;
      }
      show(e.midi, 'good');
      update([...got, e.midi]);
      if (got.length === step.targets.length) finish();
    });
    return () => {
      off();
      window.clearTimeout(timer);
    };
  }, [step]);

  const expected = new Map<number, 'R' | 'L'>(found.map((k) => [k, 'R']));
  if (reveal && !done) {
    const hint = step.ordered ? [step.targets[found.length]] : step.targets;
    for (const k of hint) if (!expected.has(k)) expected.set(k, 'L');
  }
  const left = step.chord ? null : step.targets.length - found.length;

  return (
    <div className="step">
      <h1>{step.title}</h1>
      <p>{step.body}</p>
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
      {!done && misses >= 2 && !reveal && (
        <button className="btn ghost" onClick={() => setReveal(true)}>
          Show me
        </button>
      )}
    </div>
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

/** The camera mirror, opened on request so the camera isn't asked for on every read. */
function MirrorStep() {
  const [open, setOpen] = useState(false);
  return open ? (
    <Mirror inline />
  ) : (
    <button className="btn" onClick={() => setOpen(true)}>
      Open the mirror
    </button>
  );
}

