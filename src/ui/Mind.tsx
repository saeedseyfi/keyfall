// What the last films asked to change, to keep in mind while playing.
import { lastLook } from '../lib/journey';
import { useProgress } from '../lib/store';
import { faultOf } from '../lib/video/checks';
import { VIEWS } from '../lib/video/views';
import { CameraIcon } from './Icons';

export function Mind() {
  const { looks } = useProgress();
  const open = VIEWS.flatMap((v) => lastLook(looks, v) ?? []).filter((l) => l.fix.length);
  const latest = open.sort((a, b) => b.on.localeCompare(a.on))[0];
  const fault = latest && faultOf(latest.fix[0]);
  if (!fault) return null;
  return (
    <aside className="mind">
      <CameraIcon />
      <p>
        <b>Keep in mind: {fault.title.charAt(0).toLowerCase() + fault.title.slice(1)}.</b> {fault.fix}
      </p>
    </aside>
  );
}
