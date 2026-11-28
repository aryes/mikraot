/**
 * The letter on the header's account badge (src/scripts/account-link.ts): the first letter of the
 * account's name, or of its email when it has none (an email-link sign-in). Vowel marks and
 * accents are dropped (שָׂרָה → ש, Élodie → E) and Latin letters capitalised. Only letters of the
 * scripts the site's fonts draw (Hebrew, Latin, Arabic): anything else (a digit, an emoji, another
 * alphabet) gives null, and the badge shows a person icon instead.
 */
import { BADGE_LETTER } from './account-badge.mjs';

/** The first letter of `text` the badge can show, or null. */
export function badgeLetter(text: string): string | null {
  // Marks and invisible format characters (a direction mark pasted with a name) go; then the
  // first code point is enough, since a letter shown is a single one.
  const code = text
    .normalize('NFD')
    .replace(/[\p{M}\p{Cf}]/gu, '')
    .trim()
    .codePointAt(0);
  const first = code === undefined ? '' : String.fromCodePoint(code);
  const letter = first.toUpperCase();
  return BADGE_LETTER.test(letter) ? letter : null;
}

/** The badge's letter for an account: its name's, or its email's when it has no name. */
export function accountLetter(account: { email: string; name: string }): string | null {
  return account.name.trim() ? badgeLetter(account.name) : badgeLetter(account.email);
}
