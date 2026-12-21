// A mirror from the camera, with the things to check in it one at a time.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { camera } from '../lib/input/camera';
import { CloseIcon } from './Icons';

export const POSTURE_CHECKS = [
  'Sit centred at middle C, on the front half of the bench, with your feet flat on the floor.',
  'Forearms level with the keys, elbows a little in front of your body.',
  'Shoulders down and loose, so the arms hang from them.',
  'Wrists level with the backs of your hands: not dropped below the keys, not raised.',
  'Fingers curved as if around a ball, playing on their tips, with firm knuckles.',
  'The thumb rests on its side, on the corner of its tip.',
];

const MESSAGES = {
  off: 'Turn the camera on to watch yourself play. The picture stays on this device.',
  starting: 'Asking for the camera… The picture stays on this device.',
  on: '',
  denied: 'Camera access was blocked. Allow it in the browser’s site settings, then open the mirror again.',
  blocked: 'The page that embeds Keyfall doesn’t allow the camera. Open Keyfall at its own web address to use the mirror.',
  insecure: 'The camera needs Keyfall to be opened from a secure (https) address.',
  unsupported: 'This browser can’t use a camera.',
  error: 'The camera could not be started. Check that one is connected and that no other app is using it.',
};

/** Floats over the practice screen, or sits in the page when `inline`. */
export function Mirror({ onClose, inline = false }: { onClose?: () => void; inline?: boolean }) {
  const state = useSyncExternalStore(
    (fn) => camera.subscribe(fn),
    () => camera.state,
  );
  const video = useRef<HTMLVideoElement>(null);
  const [check, setCheck] = useState(0);

  useEffect(() => {
    void camera.start();
    return () => camera.stop();
  }, []);
  useEffect(() => {
    const v = video.current;
    if (!v || state !== 'on' || !camera.stream) return;
    v.srcObject = camera.stream;
    void v.play().catch(() => {});
  }, [state]);

  return (
    <aside className={`mirror ${inline ? 'inline' : ''}`} aria-label="Mirror">
      {onClose && (
        <div className="mirror-top">
          <b>Mirror</b>
          <button className="icon-btn" onClick={onClose} aria-label="Close the mirror" title="Close the mirror">
            <CloseIcon />
          </button>
        </div>
      )}
      {state === 'on' ? <video ref={video} muted playsInline /> : <p className="muted">{MESSAGES[state]}</p>}
      <p className="mirror-check">
        <b>
          Check {check + 1} of {POSTURE_CHECKS.length}:
        </b>{' '}
        {POSTURE_CHECKS[check]}
      </p>
      <button className="btn" onClick={() => setCheck((check + 1) % POSTURE_CHECKS.length)}>
        Next check
      </button>
    </aside>
  );
}
