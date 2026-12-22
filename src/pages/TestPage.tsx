// A unit's test: a few things drawn from the unit, or from its whole stage at the stage's
// end, played once each and marked as ABRSM marks a grade.
import { useMemo, useState } from 'react';
import { activityById } from '../content/activities';
import { PATH, pathOf, type UnitPath } from '../content/path';
import { MARKS, endsStage, gradeOf, marksFor, satToday, sitTest, testOf, unitStatus, type Check, type CheckItem } from '../lib/journey';
import { back } from '../lib/router';
import { dayKey, saveCheck, store, useProgress } from '../lib/store';
import { Do, Screen } from '../ui/Do';

const PART = { piece: 'Pieces', technique: 'Technique', reading: 'Reading', ear: 'Ear and rhythm' };

export function TestPage({ id }: { id: string }) {
  const u = pathOf(id);
  const progress = useProgress();
  // As it was on opening the page: once the test is over, its marks are to be seen.
  const [sat] = useState(() => !!u && satToday(store.progress, u, dayKey()));
  const leave = () => back('path');
  if (!u) return <NotThere what="This test doesn’t exist." onBack={leave} />;
  if (unitStatus(progress, u).state === 'locked') return <NotThere what={`This test opens with the unit “${u.unit.title}”.`} onBack={leave} />;
  if (sat) return <NotThere what="You have sat this test today. Practise what it showed, then sit it again on another day." onBack={leave} />;
  return <TestRunner u={u} onBack={leave} onDone={leave} />;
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

export function TestRunner({ u, onBack, onDone }: { u: UnitPath; onBack: () => void; onDone: () => void }) {
  const items = useMemo(() => testOf(store.progress, u, Math.floor(Math.random() * 2 ** 31)), [u]);
  const [ready] = useState(() => unitStatus(store.progress, u).state === 'ready' || unitStatus(store.progress, u).state === 'passed');
  const [at, setAt] = useState(-1);
  const [marks, setMarks] = useState<number[]>([]);
  const [check, setCheck] = useState<Check | null>(null);
  const n = PATH.indexOf(u) + 1;
  const name = `Unit ${n} test`;

  if (at < 0) {
    return (
      <Screen
        title={name}
        subtitle={u.unit.title}
        onBack={onBack}
        foot={
          <button className="btn primary big wide" onClick={() => setAt(0)}>
            Start the test
          </button>
        }
      >
        <div className="between">
          <h2>{endsStage(u) ? 'A test on the whole stage' : 'A test on this unit'}</h2>
          <p>
            Each part is played once, as in an exam. {MARKS.pass} of {MARKS.total} marks pass, {MARKS.merit} earn a merit and {MARKS.distinction} a distinction.
          </p>
          {!ready && <p>You are sitting it early, so it takes a distinction to open the next unit.</p>}
          <Marks items={items} marks={[]} />
        </div>
      </Screen>
    );
  }
  if (check) {
    const total = marks.reduce((a, b) => a + b, 0);
    const passed = !!check.passed;
    const following = PATH[n];
    const weakest = [...items.map((item, i) => ({ item, share: marks[i] / item.max }))].sort((a, b) => a.share - b.share)[0];
    return (
      <Screen
        title={name}
        subtitle={u.unit.title}
        onBack={onDone}
        foot={
          <button className="btn primary big wide" onClick={onDone}>
            Carry on
          </button>
        }
      >
        <div className="between">
          <h2>{passed ? (gradeOf(total) ?? 'Passed before') : ready ? 'Not passed yet' : 'Not enough to skip ahead'}</h2>
          <p className="big">
            {total} <small>of {MARKS.total}</small>
          </p>
          <p>
            {passed
              ? following
                ? `The next unit is open: ${following.unit.title}.`
                : 'That was the last unit. You have come to the end of the path.'
              : `Work on “${activityById(weakest.item.activity)!.title}” first, then sit the test again on another day.`}
          </p>
          <Marks items={items} marks={marks} />
        </div>
      </Screen>
    );
  }
  const item = items[at];
  const last = at + 1 >= items.length;
  return (
    <Do
      key={at}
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
      actions={() => (
        <button
          className="btn primary"
          onClick={() => {
            if (!last) return setAt(at + 1);
            const sat = sitTest(store.progress, u, marks.reduce((a, b) => a + b, 0), dayKey());
            saveCheck(u.unit.id, sat);
            setCheck(sat);
          }}
        >
          {last ? 'See your marks' : 'Next part'}
        </button>
      )}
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
              {activityById(item.activity)!.title} <small className="muted">{PART[item.part]}</small>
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
