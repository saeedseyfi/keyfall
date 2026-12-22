import { back } from '../lib/router';
import { VIEWS, type View } from '../lib/video/views';
import { VideoCheck } from '../ui/VideoCheck';
import { NotThere } from './TestPage';

const leave = () => back('progress');

/** A video check outside the day's practice. */
export function FilmPage({ id }: { id: string }) {
  if (!VIEWS.includes(id as View)) return <NotThere what="This check doesn’t exist." onBack={leave} />;
  return <VideoCheck view={id as View} onBack={leave} onDone={leave} />;
}
