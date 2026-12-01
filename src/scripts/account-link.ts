/**
 * The header's account link (src/components/SiteHeader.astro): what the account page remembered
 * (src/lib/account.ts) applied again when it changes, in this tab or another, as the head script
 * applied it before the page drew (src/lib/account-head.mjs); and the link's name.
 */
import { rememberedLetter, rememberedPicture, signedInHere } from '../lib/account';

function show() {
  const signedIn = signedInHere();
  const picture = signedIn ? rememberedPicture() : null;
  // The picture, when there is one, instead of the letter.
  const letter = signedIn && !picture ? rememberedLetter() : null;
  const root = document.documentElement;
  root.toggleAttribute('data-signed-in', signedIn);
  root.toggleAttribute('data-account-picture', picture !== null);
  if (picture === null) root.style.removeProperty('--account-picture');
  else root.style.setProperty('--account-picture', `url("${picture}")`);
  root.toggleAttribute('data-account-letter', letter !== null);
  if (letter === null) root.style.removeProperty('--account-letter');
  else root.style.setProperty('--account-letter', JSON.stringify(letter));
  for (const link of document.querySelectorAll<HTMLElement>('[data-account-link]')) {
    link.setAttribute('aria-label', signedIn ? 'החשבון שלי (מחובר)' : 'התחברות');
    link.title = signedIn ? 'החשבון שלי' : 'התחברות';
  }
}

show();
document.addEventListener('account-change', show);
// Signed in or out in another tab.
window.addEventListener('storage', show);
