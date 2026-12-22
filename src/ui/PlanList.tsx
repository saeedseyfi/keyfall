// The blocks of today's practice, ticked off as they are done.
import type { Block } from '../lib/journey';
import { CheckIcon } from './Icons';
import { blockText, minutesText } from './plan';

export function PlanList({ blocks }: { blocks: Block[] }) {
  const next = blocks.find((b) => !b.done);
  return (
    <ol className="path-list">
      {blocks.map((b) => (
        <li key={b.id}>
          <PlanRow block={b} now={b === next} />
        </li>
      ))}
    </ol>
  );
}

function PlanRow({ block, now }: { block: Block; now: boolean }) {
  const { what, title } = blockText(block);
  const body = (
    <>
      <span className="lesson-mark" aria-hidden="true">
        {block.done && !block.skipped && <CheckIcon />}
      </span>
      <span className="lesson-text">
        <span className="muted">{what}</span>
        <span className="lesson-title">{title}</span>
      </span>
      <span className="muted">{block.skipped ? 'Not today' : block.done ? 'Done' : minutesText(block.minutes)}</span>
    </>
  );
  return block.done ? (
    <span className={`lesson-row ${block.skipped ? 'skipped' : 'done'}`}>{body}</span>
  ) : (
    <a className={`lesson-row ${now ? 'next' : ''}`} href={`#now-${block.id}`}>
      {body}
    </a>
  );
}
