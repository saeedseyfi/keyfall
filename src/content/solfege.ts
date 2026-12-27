// The app's texts name notes by letter. This says a text with Do Re Mi instead, for players
// who learn with those names; lib/names.ts decides which one to show.
import { SYLLABLES } from '../lib/music/theory';

/** What the texts about the letters themselves say in Do Re Mi. */
export const RETOLD: Record<string, string> = {
  'The musical alphabet': 'The names of the notes',
  'The musical alphabet on the white keys.': 'The names of the white keys.',
  'Music uses seven letters, A B C D E F G. After G it starts again at A.': 'Music uses seven names, Do Re Mi Fa Sol La Si. After Si it starts again at Do.',
  'Going up the keyboard the letters run forwards; going down they run backwards: G F E D C B A.':
    'Going up the keyboard the names run forwards; going down they run backwards: Si La Sol Fa Mi Re Do.',
  // An answer that isn't right: the letters stop at G, while every one of the names is a note.
  H: 'Do',
  'The letters only run from A to G, then start again at A.': 'After Sol come La and Si, then the names start again at Do.',
  'Says the letters A to G up and down from any letter.': 'Says the names Do to Si up and down from any of them.',
};

const NOTE = /(^|[^\p{L}\p{N}])([A-G])(s?)(?![\p{L}\p{N}])/gu;
/** Where a sentence or a title begins, so that a capital A can be the article. */
const START = /(?:^|[.!?:·“(]\s*)$/;
/** What follows an A that begins a sentence and is the note all the same. */
const NOTE_AFTER = /^(?: (?:major|minor|harmonic)\b| (?:and |to )?[A-G](?![\p{L}\p{N}])|[^ ]|$)/u;

/**
 * A capital A that begins a sentence is taken for the article unless what follows says it is
 * the note. solfege.test.ts lists the texts that begin with the note, for new ones to be checked.
 */
export function inSolfege(text: string): string {
  const retold = RETOLD[text];
  if (retold) return retold;
  return text
    .replace(/\bletter(s?)\b/g, 'name$1')
    .replace(NOTE, (all: string, before: string, note: string, plural: string, at: number, whole: string) => {
      const lead = whole.slice(0, at) + before;
      const rest = whole.slice(at + all.length);
      const isNote = !(note === 'A' && (plural || (START.test(lead) && !NOTE_AFTER.test(rest)))) && !lead.endsWith('Preparatory ');
      return isNote ? `${before}${SYLLABLES[note]}${plural}` : all;
    })
    .replace(/\b([Aa])n (?=(?:La|Mi|Fa)(?!\p{L}))/gu, '$1 ');
}
