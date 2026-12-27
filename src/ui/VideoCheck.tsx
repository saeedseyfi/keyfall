// Films the player's hand, or how they sit, for a few seconds: where to stand the device, the
// camera finding them, a count and the film, then what it shows.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { audio } from '../lib/audio/engine';
import { click } from '../lib/audio/scheduler';
import { camera, type CameraState } from '../lib/input/camera';
import { mic } from '../lib/input/mic';
import { lastLook } from '../lib/journey';
import { named } from '../lib/names';
import { dayKey, markActivity, saveLook, store } from '../lib/store';
import { keepRecording, type Film } from '../lib/takes/library';
import { atKeys, lookOf, readPicture, type Problem } from '../lib/video/checks';
import { Eye, Filming, type Picture } from '../lib/video/film';
import { loadFinder, megabytes, type Finder } from '../lib/video/models';
import { VIEW_TITLE, type View } from '../lib/video/views';
import { Screen } from './Do';
import { FilmReport, Lines, frameOf } from './FilmReport';
import { GoOn } from './GoOn';
import { CameraIcon } from './Icons';
import { Placement } from './Placement';

/** Seconds of film. */
const LENGTH = 15;
/** Filming starts once the camera has seen the player well for this long, in ms. */
const STEADY = 1500;
/** Ticks before it does, a second apart. */
const COUNT = 3;

const HOW: Record<View, { place: string; play: string }> = {
  right: {
    place: 'Stand this device at the right end of the keyboard, against a few books or a cup, so that it looks along the keys at your hand.',
    play: 'Play C D E F G and back, slowly, with your right hand. Rest the left one in your lap.',
  },
  left: {
    place: 'Stand this device at the left end of the keyboard, against a few books or a cup, so that it looks along the keys at your hand.',
    play: 'Play C D E F G and back, slowly, with your left hand. Rest the right one in your lap.',
  },
  body: {
    place: 'Stand this device two metres to the side of you, about as high as your elbows: on a chair, a table or a shelf.',
    play: 'Play something you know well, or C D E F G and back with each hand.',
  },
};

function hintFor(view: View, problem: Problem | 'away'): string {
  const hand = `your ${view} hand`;
  switch (problem) {
    case 'none':
      return view === 'body' ? 'Sit at the piano, where the camera sees you.' : `Put ${hand} on the keys, where the camera sees it.`;
    case 'cut':
      return view === 'body' ? 'Move the device back until it sees you from your head to your hips.' : `Turn the device, or move it back, until all of ${hand} is in the picture.`;
    case 'far':
      return 'Move the device closer.';
    case 'turned':
      return view === 'body' ? 'Move the device round until it sees you from the side.' : `Lower the device to the height of the keys, so that it sees ${hand} from the side.`;
    case 'away':
      return 'Put your hands on the keys.';
  }
}

const CAMERA_TEXT: Partial<Record<CameraState, string>> = {
  denied: 'Camera access was blocked. Allow it in the browser’s site settings, then try again.',
  blocked: 'The page that embeds Keyfall doesn’t allow the camera. Open Keyfall at its own web address.',
  insecure: 'The camera needs Keyfall to be opened from a secure (https) address.',
  unsupported: 'This browser can’t use the camera. Current versions of Chrome, Edge, Firefox and Safari can.',
  error: 'The camera could not be started. Check that no other app is using it.',
};

interface Props {
  view: View;
  onBack: () => void;
  onDone: () => void;
  /** Offered where the check is part of the day's practice. */
  onSkip?: () => void;
}

export function VideoCheck({ view, onBack, onDone, onSkip }: Props) {
  const [phase, setPhase] = useState<'place' | 'film' | 'done'>('place');
  const [result, setResult] = useState<Film | Problem>('none');
  const [before] = useState(() => lastLook(store.progress.looks, view));
  useEffect(() => () => camera.stop(), []);

  const open = () => {
    // Sound needs a tap to be allowed, and the ticks come without one.
    audio.ensure();
    void camera.start();
    setPhase('film');
  };
  const finish = useCallback(
    (film: Film | Problem) => {
      camera.stop();
      if (typeof film !== 'string') {
        void keepRecording(film);
        saveLook(lookOf(view, film.verdicts, dayKey()));
      }
      setResult(film);
      setPhase('done');
    },
    [view],
  );

  const page = (children: ReactNode, foot?: ReactNode) => (
    <Screen title={VIEW_TITLE[view]} subtitle="Film and check" onBack={onBack} foot={foot}>
      {children}
    </Screen>
  );

  if (phase === 'film') return page(<Studio view={view} onFilm={finish} onSkip={onSkip} />);
  if (phase === 'done' && typeof result !== 'string') {
    const again = (
      <button className="btn" onClick={open}>
        Film it again
      </button>
    );
    // It waits, as the device has to go back to the music stand.
    return page(
      <FilmReport film={result} before={before} />,
      <GoOn onGo={onDone} beside={again}>
        Carry on
      </GoOn>,
    );
  }
  if (phase === 'done') {
    return page(
      <div className="between">
        <h2>Keyfall couldn’t see you well enough</h2>
        <p>{hintFor(view, result as Problem)}</p>
        <p className="muted">Light from the front or the side helps, and so does a sleeve that ends above the wrist.</p>
      </div>,
      <GoOn
        onGo={open}
        beside={
          <button className="btn ghost" onClick={onSkip ?? onBack}>
            Leave it for today
          </button>
        }
      >
        Film it again
      </GoOn>,
    );
  }
  const { place, play } = HOW[view];
  return page(
    <div className="between place">
      <Placement view={view} />
      <ol>
        <li>{place}</li>
        <li>{named(play)}</li>
        <li>Filming starts by itself once the camera sees you, and lasts {LENGTH} seconds.</li>
      </ol>
      <p className="muted">The film stays on this device. The first check loads about {megabytes(view)} MB.</p>
    </div>,
    <>
      <button className="btn primary big" onClick={open}>
        <CameraIcon /> Open the camera
      </button>
      {onSkip && (
        <button className="btn ghost" onClick={onSkip}>
          Not today
        </button>
      )}
    </>,
  );
}

function useCamera(): CameraState {
  return useSyncExternalStore(
    (fn) => camera.subscribe(fn),
    () => camera.state,
  );
}

type Stage = 'find' | 'count' | 'film';

/** The camera's picture with what Keyfall finds in it, one thing to put right at a time, and the filming. */
function Studio({ view, onFilm, onSkip }: { view: View; onFilm: (film: Film | Problem) => void; onSkip?: () => void }) {
  const state = useCamera();
  const video = useRef<HTMLVideoElement>(null);
  const [finder, setFinder] = useState<Finder | null>(null);
  const [loaded, setLoaded] = useState(0);
  const [failed, setFailed] = useState(false);
  const [picture, setPicture] = useState<Picture | null>(null);
  const [aspect, setAspect] = useState(4 / 3);
  const [stage, setStageState] = useState<Stage>('find');
  const stageNow = useRef<Stage>('find');
  const [left, setLeft] = useState(COUNT);
  const filming = useRef<Filming | null>(null);
  const timers = useRef<number[]>([]);
  const onFilmRef = useRef(onFilm);
  onFilmRef.current = onFilm;
  const setStage = (s: Stage) => {
    stageNow.current = s;
    setStageState(s);
  };

  useEffect(() => {
    let on = true;
    let own: Finder | null = null;
    loadFinder(view, (share) => on && setLoaded(share)).then(
      (f) => {
        if (!on) return f.close();
        own = f;
        setFinder(f);
      },
      () => on && setFailed(true),
    );
    return () => {
      on = false;
      own?.close();
      timers.current.forEach((t) => window.clearTimeout(t));
      filming.current?.cancel();
    };
  }, [view]);

  useEffect(() => {
    const v = video.current;
    if (!v || state !== 'on') return;
    v.srcObject = camera.stream;
    void v.play().catch(() => undefined);
  }, [state]);

  const begin = useCallback(() => {
    if (stageNow.current !== 'find') return;
    const later = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, ms));
    const ctx = audio.ensure();
    const { metronomeVolume } = store.settings;
    const tick = (at: number, accent: boolean) => click(ctx.currentTime + at, accent, metronomeVolume);
    setStage('count');
    for (let i = 0; i < COUNT; i++) {
      tick(0.05 + i, false);
      later(i * 1000, () => setLeft(COUNT - i));
    }
    later(COUNT * 1000, () => {
      if (!camera.stream) return;
      filming.current = new Filming(camera.stream, mic.track);
      setStage('film');
      for (let i = 0; i < LENGTH; i++) {
        later(i * 1000, () => {
          setLeft(LENGTH - i);
          markActivity();
        });
      }
      later(LENGTH * 1000, () => {
        const done = filming.current!;
        filming.current = null;
        tick(0, true);
        tick(0.2, true);
        void done.end(view).then((film) => onFilmRef.current(film));
      });
    });
  }, [view]);

  // Looks at the picture again as soon as it has read the last one.
  useEffect(() => {
    const v = video.current;
    if (!finder || !v || state !== 'on') return;
    const eye = new Eye(v, finder);
    let timer = 0;
    let since: number | null = null;
    const step = () => {
      let p: Picture | null = null;
      try {
        p = eye.look();
      } catch {
        return setFailed(true);
      }
      if (p) {
        setPicture(p);
        setAspect(p.aspect);
        filming.current?.add(p, eye.still());
        const read = readPicture(view, p.joints, p.aspect);
        since = typeof read !== 'string' && atKeys(view, read) ? (since ?? p.taken) : null;
        if (since !== null && p.taken - since > STEADY) begin();
      }
      timer = window.setTimeout(step, 15);
    };
    timer = window.setTimeout(step, 0);
    return () => window.clearTimeout(timer);
  }, [finder, state, view, begin]);

  const refused = CAMERA_TEXT[state];
  if (refused || failed) {
    return (
      <div className="listening">
        <CameraIcon />
        <h2>{failed ? 'The check couldn’t start' : 'No picture from the camera'}</h2>
        <p>{failed ? 'Its first use needs a connection to the internet. Check yours, then close this page and open it again.' : refused}</p>
        {!failed && (state === 'denied' || state === 'error') && (
          <button className="btn primary" onClick={() => void camera.start()}>
            Try again
          </button>
        )}
        {onSkip && (
          <button className="btn ghost" onClick={onSkip}>
            Not today
          </button>
        )}
      </div>
    );
  }

  const read = picture && readPicture(view, picture.joints, picture.aspect);
  const hint = !finder
    ? 'Getting ready…'
    : !read
      ? 'Waiting for the picture…'
      : typeof read === 'string'
        ? hintFor(view, read)
        : atKeys(view, read)
          ? 'Good. Stay like this.'
          : hintFor(view, 'away');
  return (
    <div className="studio">
      <div className="film-frame" style={frameOf(aspect)}>
        <div className={camera.facing === 'user' ? 'mirrored' : undefined}>
          <video ref={video} playsInline muted onLoadedMetadata={(e) => setAspect(e.currentTarget.videoWidth / e.currentTarget.videoHeight)} />
          {picture?.joints && <Lines view={view} joints={picture.joints} aspect={picture.aspect} />}
        </div>
        {stage === 'film' && <span className="film-on">Filming</span>}
      </div>
      <div className="studio-text" aria-live="polite">
        {stage === 'find' && <p className="studio-hint">{hint}</p>}
        {stage === 'find' && !finder && (
          <div className="meter-track" role="progressbar" aria-label="Loading" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(loaded * 100)}>
            <i style={{ width: `${loaded * 100}%` }} />
          </div>
        )}
        {stage !== 'find' && (
          <p className="studio-hint">
            <b>{left}</b> {stage === 'count' ? 'Get ready to play' : 'Play'}
          </p>
        )}
        {stage === 'find' && (
          <div className="row">
            <button className="btn" onClick={() => void camera.start(camera.facing === 'user' ? 'environment' : 'user')}>
              Other camera
            </button>
            {finder && (
              <button className="btn ghost" onClick={begin}>
                Film now
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
