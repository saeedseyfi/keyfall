import { dayKey, exportState } from '../lib/store';

function download(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Saves the player's progress and settings to a file, which Options loads back. */
export function saveCopy() {
  download(new File([exportState()], `keyfall-${dayKey()}.json`, { type: 'application/json' }));
}

/** Hands a recording to the device's share sheet, which saves or sends it, or downloads it where there is none. */
export async function saveOrSend(file: File) {
  if (!navigator.canShare?.({ files: [file] })) return download(file);
  await navigator.share({ files: [file] }).catch(() => undefined);
}
