// Offers to install Keyfall as an app, and to restart into a new version once it has downloaded.
import { pwa, usePwa, type InstallWay } from '../lib/pwa';
import { store, useSettings } from '../lib/store';

const STEPS: Record<InstallWay, string> = {
  prompt: 'Open Keyfall in its own window from your home screen, dock or start menu. It works offline too.',
  'share-menu': 'Tap Share, then Add to Home Screen. Keyfall then opens full screen and works offline.',
  'add-to-dock': 'In Safari, choose File, then Add to Dock. Keyfall then opens in its own window and works offline.',
};

/** On Home, until the player installs Keyfall or says not now. */
export function InstallCard() {
  const { install } = usePwa();
  const { installCard } = useSettings();
  if (!install || !installCard) return null;
  return (
    <section className="card install-card">
      <h2>Install Keyfall</h2>
      <p className="muted">{STEPS[install]}</p>
      <div className="row">
        {install === 'prompt' && (
          <button className="btn primary" onClick={() => void pwa.install()}>
            Install
          </button>
        )}
        <button className="btn ghost" onClick={() => store.setSettings({ installCard: false })}>
          Not now
        </button>
      </div>
    </section>
  );
}

/** On the Options page, wherever Keyfall can be installed. */
export function InstallPanel() {
  const { install } = usePwa();
  if (!install) return null;
  return (
    <section className="panel">
      <h2>Install as an app</h2>
      <p className="muted">{STEPS[install]}</p>
      {install === 'prompt' && (
        <button className="btn primary" onClick={() => void pwa.install()}>
          Install Keyfall
        </button>
      )}
    </section>
  );
}

/** Shown on the list pages once a new version has downloaded, never over a practice run. */
export function UpdateNotice() {
  const { updateReady } = usePwa();
  if (!updateReady) return null;
  return (
    <div className="update-notice" role="status">
      <span>A new version of Keyfall is ready.</span>
      <div className="row">
        <button className="btn primary small" onClick={() => pwa.update()}>
          Update
        </button>
        <button className="btn ghost small" onClick={() => pwa.later()}>
          Later
        </button>
      </div>
    </div>
  );
}
