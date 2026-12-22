import { dayKey, exportState } from '../lib/store';

/** Saves the player's progress and settings to a file, which Options loads back. */
export function saveCopy() {
  const url = URL.createObjectURL(new Blob([exportState()], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `keyfall-${dayKey()}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
