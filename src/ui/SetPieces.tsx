// The pieces the player's teacher set, on Today and on the teacher's page.
import type { ReactNode } from 'react';
import { isLearned, setStatus } from '../lib/journey';
import type { Progress } from '../lib/store';
import { Times } from './Outcome';
import { Row, stateText } from './Row';

export function SetPieces({ progress, beside }: { progress: Progress; /** What stands at the end of a piece's line. */ beside?: (id: string, title: string) => ReactNode }) {
  return (
    <ul className="path-list">
      {progress.teacher.pieces.map(({ id, title }) => {
        const status = setStatus(progress, id);
        return (
          <li key={id} className={beside && 'with-more'}>
            <Row href={`#play-${id}`} title={title} note={stateText(status)} mark={isLearned(status) ? 'done' : 'open'} aside={<Times status={status} />} />
            {beside?.(id, title)}
          </li>
        );
      })}
    </ul>
  );
}
