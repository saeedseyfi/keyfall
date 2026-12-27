// What notes are called on the screen. Every text of the app that can name a note goes through
// `named` where it is shown, and every key's name through `noteName`, so that both follow the
// player's choice of C D E or Do Re Mi. What the player or their teacher wrote stays as it is.
import { isOwnTitle } from '../content/own';
import { inSolfege } from '../content/solfege';
import { keyName, type Naming } from './music/theory';
import { store } from './store';

export const naming = (): Naming => store.settings.names;

/** One of the app's texts, by itself: a piece's title joined to other words couldn't be told from them. */
export const named = (text: string): string => (naming() === 'solfege' && !isOwnTitle(text) ? inSolfege(text) : text);

export const noteName = (midi: number, keyFifths = 0): string => keyName(midi, naming(), keyFifths);
