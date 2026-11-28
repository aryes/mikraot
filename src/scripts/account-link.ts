/**
 * The header's account link (src/components/SiteHeader.astro): while this browser is signed in, a
 * badge with the account's letter (or a person icon when it has none), as remembered by the
 * account page (src/lib/account.ts), without asking the server on every page.
 */
import { rememberedLetter, signedInHere } from '../lib/account';

function show() {
  const signedIn = signedInHere();
  const letter = signedIn ? rememberedLetter() : null;
  for (const link of document.querySelectorAll<HTMLElement>('[data-account-link]')) {
    link.toggleAttribute('data-signed-in', signedIn);
    link.setAttribute('aria-label', signedIn ? 'החשבון שלי (מחובר)' : 'התחברות');
    link.title = signedIn ? 'החשבון שלי' : 'התחברות';
    const shown = link.querySelector('[data-account-letter]');
    if (shown) shown.textContent = letter ?? '';
    link.querySelector('[data-account-icon]')?.classList.toggle('hidden', letter !== null);
  }
}

show();
document.addEventListener('account-change', show);
// Signed in or out in another tab.
window.addEventListener('storage', show);
