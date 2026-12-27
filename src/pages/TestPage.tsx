// A unit's test: a few things drawn from the unit, or from its whole stage at the stage's
// end, played once each and marked as ABRSM marks a grade. What it shows to need work is
// practised straight after, and then the test can be sat again.
import { useMemo, useState } from 'react';
import { activityById } from '../content/activities';
import { PATH, pathOf, type UnitPath } from '../content/path';
import { MARKS, endsStage, gradeOf, marksFor, sitTest, testOf, toMend, unitStatus, type Check, type CheckItem } from '../lib/journey';
import { named } from '../lib/names';
import { back, go } from '../lib/router';
import { dayKey, saveCheck, store, useProgress } from '../lib/store';
import { Do, Screen } from '../ui/Do';
import { GoOn, STAY, Ways, type Onward } from '../ui/GoOn';
import { Prove } from '../ui/Prove';

const PART = { piece: 'Pieces', technique: 'Technique', reading: 'Reading', ear: 'Ear and rhythm' };

export function TestPage({ id }: { id: string }) {
  const u = pathOf(id);
  const progress = useProgress();
  const leave = () => back('path');
  if (!u) return <NotThere what="This test doesn’t exist." onBack={leave} />;
  if (unitStatus(progress, u).state === 'locked') return <NotThere what={`This test opens with the unit “${u.unit.title}”.`} onBack={leave} />;
  return <TestRunner u={u} onBack={leave} then={{ label: 'On to today’s practice', go: () => go('now') }} more={[{ label: 'Back to the path', go: leave }]} />;
}

export function NotThere({ what, onBack }: { what: string; onBack: () => void }) {
  return (
    <Screen title="Keyfall" onBack={onBack}>
      <p>{what}</p>
      <button className="btn primary" onClick={onBack}>
        Back
      </button>
    </Screen>
  );
}

interface RunnerProps {
  u: UnitPath;
  onBack: () => void;
  /** What comes after the test. */
  then: Onward;
  more?: Onward[];
}

export function TestRunner({ u, onBack, then, more }: RunnerProps) {
  /** Which sitting this is: each draws its parts anew. */
  const [sitting, setSitting] = useState(0);
  const items = useMemo(() => testOf(store.progress, u, Math.floor(Math.random() * 2 ** 31)), [u, sitting]);
  const ready = useMemo(() => ['ready', 'passed'].includes(unitStatus(store.progress, u).state), [u, sitting]);
  const [at, setAt] = useState(-1);
  const [marks, setMarks] = useState<number[]>([]);
  const [check, setCheck] = useState<Check | null>(null);
  /** What to get right before the test is sat again, while the player is at it. */
  const [mending, setMending] = useState<string[] | null>(null);
  const mend = toMend(useProgress(), u);
  const n = PATH.indexOf(u) + 1;
  const name = `Unit ${n} test`;

  if (mending) {
    const over = () => {
      if (toMend(store.progress, u).length) return then.go();
      setMending(null);
      setCheck(null);
      setMarks([]);
      setAt(-1);
      setSitting(sitting + 1);
    };
    return <Prove items={mending} title="What the test showed" onBack={onBack} onDone={over} then="Carry on" />;
  }
  const practise: Onward = { label: 'Practise what it showed', go: () => setMending(mend) };

  if (at < 0) {
    const [title, text] = mend.length
      ? ['First, what the last test showed', 'Get each of these right, then sit the test again.']
      : [
          endsStage(u) ? 'A test on the whole stage' : 'A test on this unit',
          `Each part is played once, as in an exam. ${MARKS.pass} of ${MARKS.total} marks pass, ${MARKS.merit} earn a merit and ${MARKS.distinction} a distinction.`,
        ];
    return (
      <Screen
        title={name}
        subtitle={named(u.unit.title)}
        onBack={onBack}
        foot={mend.length ? <GoOn onGo={practise.go}>{practise.label}</GoOn> : <GoOn onGo={() => setAt(0)}>Start the test</GoOn>}
      >
        <div className="between">
          <h2>{title}</h2>
          <p>{text}</p>
          {mend.length ? (
            <ul className="done-list">
              {mend.map((id) => (
                <li key={id}>{named(activityById(id)?.title ?? id)}</li>
              ))}
            </ul>
          ) : (
            <>
              {!ready && <p>You are sitting it early, so it takes a distinction to open the next unit.</p>}
              <Marks items={items} marks={[]} />
            </>
          )}
        </div>
      </Screen>
    );
  }
  if (check) {
    const total = marks.reduce((a, b) => a + b, 0);
    const passed = !!check.passed;
    const following = PATH[n];
    const works = !passed && ready && mend.length > 0;
    return (
      <Screen title={name} subtitle={named(u.unit.title)} onBack={onBack} foot={<Ways way={works ? 'practise' : 'next'} after={STAY.report} practise={works ? practise : undefined} next={then} more={more} />}>
        <div className="between">
          <h2>{passed ? (gradeOf(total) ?? 'Passed before') : ready ? 'Not passed yet' : 'Not enough to skip ahead'}</h2>
          <p className="big">
            {total} <small>of {MARKS.total}</small>
          </p>
          <p>
            {passed
              ? following
                ? `The next unit is open: ${named(following.unit.title)}.`
                : 'That was the last unit. You have come to the end of the path.'
              : ready
                ? 'Get what lost the most marks right, then sit the test again.'
                : 'Work through the unit first. Its practice leads back here.'}
          </p>
          <Marks items={items} marks={marks} />
        </div>
      </Screen>
    );
  }
  const item = items[at];
  const last = at + 1 >= items.length;
  const forward = () => {
    if (!last) return setAt(at + 1);
    const sat = sitTest(store.progress, u, items, marks, dayKey());
    saveCheck(u.unit.id, sat);
    setCheck(sat);
  };
  return (
    <Do
      key={`${sitting}-${at}`}
      activity={activityById(item.activity)!}
      subtitle={`${name} · ${at + 1} of ${items.length}`}
      once
      onBack={onBack}
      onRun={(run) => setMarks((m) => [...m.slice(0, at), marksFor(item, run.score)])}
      outcome={(run) => (
        <p className="outcome">
          <b>{marksFor(item, run.score)}</b> of {item.max} marks
        </p>
      )}
      next={{ label: last ? 'See your marks' : `Next: ${named(activityById(items[at + 1].activity)!.title)}`, go: forward }}
    />
  );
}

/** The parts of a test with the marks they can earn, or have. */
function Marks({ items, marks }: { items: CheckItem[]; marks: number[] }) {
  return (
    <table className="marks-table">
      <tbody>
        {items.map((item, i) => (
          <tr key={i}>
            <th scope="row">
              {named(activityById(item.activity)!.title)} <small className="muted">{PART[item.part]}</small>
            </th>
            <td>
              {marks[i] !== undefined && <b>{marks[i]} of </b>}
              {item.max}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
