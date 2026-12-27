import { useEffect, useState } from 'react';
import { activityById } from '../content/activities';
import { named } from '../lib/names';
import { back, go } from '../lib/router';
import { dayKey } from '../lib/store';
import { recordingById, removeRecording, type Recorded } from '../lib/takes/library';
import { shortDate } from '../lib/teacher';
import { VIEW_TITLE } from '../lib/video/views';
import { PieceCoach } from '../ui/Coach';
import { Screen } from '../ui/Do';
import { FilmReport } from '../ui/FilmReport';
import { TakeReport } from '../ui/TakeReport';
import { NotThere } from './TestPage';

const leave = () => back('progress');

/** A take or a film from the library, with its report. */
export function TakePage({ id }: { id: string }) {
  const [take, setTake] = useState<Recorded | null | undefined>(undefined);
  const [practise, setPractise] = useState<{ bars?: [number, number] } | null>(null);
  const [sure, setSure] = useState(false);
  useEffect(() => {
    let on = true;
    void recordingById(id).then((t) => on && setTake(t));
    return () => {
      on = false;
    };
  }, [id]);
  if (take === undefined) return null;
  if (!take) return <NotThere what="This recording is no longer on this device." onBack={leave} />;
  const remove = sure ? (
    <>
      <button className="btn danger" onClick={() => void removeRecording(take.id).then(leave)}>
        Delete it
      </button>
      <button className="btn ghost" onClick={() => setSure(false)}>
        Keep it
      </button>
    </>
  ) : (
    <button className="btn ghost" onClick={() => setSure(true)}>
      Delete this recording
    </button>
  );
  const on = shortDate(dayKey(new Date(take.id)));
  if (take.kind === 'film') {
    return (
      <Screen title={VIEW_TITLE[take.view]} subtitle={on} onBack={leave}>
        <FilmReport film={take} actions={remove} />
      </Screen>
    );
  }
  if (practise) {
    return <PieceCoach id={take.activity} def={take.def} bars={practise.bars} onBack={() => setPractise(null)} onReady={() => go(`do-${take.activity}`)} />;
  }
  // A round of a teacher's piece is practised with the rounds.
  const alone = take.sort !== 'sight' && !!activityById(take.activity);
  return (
    <Screen title={named(take.title)} subtitle={take.part ? `${on} · ${take.part}` : on} onBack={leave}>
      <TakeReport take={take} once={take.sort === 'sight'} onPractise={alone ? (bars) => setPractise({ bars }) : undefined} actions={remove} />
    </Screen>
  );
}
