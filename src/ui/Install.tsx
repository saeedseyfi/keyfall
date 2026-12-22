// Offers to install Keyfall as an app, and to restart into a new version once it has downloaded.
import type { ReactNode } from 'react';
import { pwa, usePwa, type InstallWay } from '../lib/pwa';
import { store, useProgress, useSettings } from '../lib/store';
import { saveCopy } from './copy';

const STEPS: Record<InstallWay, string> = {
  prompt: 'Open Keyfall in its own window from your home screen, dock or start menu. It works offline too.',
  'share-menu':
    'Tap Share, then Add to Home Screen. Keyfall then opens full screen, works offline and keeps your progress: Safari erases what a site has saved after seven days without a visit.',
  'add-to-dock': 'In Safari, choose File, then Add to Dock. Keyfall then opens in its own window and works offline.',
};

/** How to install it. An app installed from Safari has its own storage, so progress has to be brought along. */
function Way({ install, children }: { install: InstallWay; children?: ReactNode }) {
  const begun = Object.keys(useProgress().days).length > 0;
  const carry = install !== 'prompt' && begun;
  return (
    <>
      <p className="muted">{STEPS[install]}</p>
      {carry && <p className="muted">The app starts empty. Save a copy of your progress first, then load it in the app, under Options.</p>}
      {(install === 'prompt' || carry || children) && (
        <div className="row">
          {install === 'prompt' && (
            <button className="btn primary" onClick={() => void pwa.install()}>
              Install
            </button>
          )}
          {carry && (
            <button className="btn" onClick={saveCopy}>
              Save a copy
            </button>
          )}
          {children}
        </div>
      )}
    </>
  );
}

/** On Today, until the player installs Keyfall or says not now. */
export function InstallCard() {
  const { install } = usePwa();
  const { installCard } = useSettings();
  if (!install || !installCard) return null;
  return (
    <section className="card install-card">
      <h2>Install Keyfall</h2>
      <Way install={install}>
        <button className="btn ghost" onClick={() => store.setSettings({ installCard: false })}>
          Not now
        </button>
      </Way>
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
      <Way install={install} />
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
