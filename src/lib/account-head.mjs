// @ts-check
import {
  BADGE_LETTER,
  PICTURE_DATA,
  PICTURE_KEY,
  SIGNED_IN_KEY,
  SUBSCRIBED_KEY,
} from './account-badge.mjs';
import { hashOf } from './csp-hash.mjs';

/**
 * Marks the page signed in before it draws, so the header's account badge (SiteHeader.astro)
 * doesn't flash the signed-out icon on every page: inline in <head> (BaseLayout.astro), like the
 * tradition's (nusach-head.mjs). Reads what the account page remembered (`SIGNED_IN_KEY` in
 * src/lib/account.ts: the badge's letter, or nothing); src/scripts/account-link.ts does the same
 * when that changes. A stored value that isn't one of the badge's letters (an older '1') shows the
 * icon; being a letter, it is safe inside the CSS string. A kept Google picture (PICTURE_KEY)
 * takes the letter's place; checked as PICTURE_DATA, it is safe inside the CSS url(). Also whether
 * the account gets the newsletter (src/lib/newsletter-status.ts), so the footer's sign-up button
 * doesn't show before its island loads and replaces it (NewsletterSignup.tsx).
 */
export const ACCOUNT_HEAD_SCRIPT = String.raw`try {
  const letter = localStorage.getItem('${SIGNED_IN_KEY}');
  if (letter !== null) {
    const root = document.documentElement;
    root.dataset.signedIn = '';
    const picture = localStorage.getItem('${PICTURE_KEY}');
    if (picture !== null && ${PICTURE_DATA}.test(picture)) {
      root.dataset.accountPicture = '';
      root.style.setProperty('--account-picture', 'url("' + picture + '")');
    } else if (${BADGE_LETTER}.test(letter)) {
      root.dataset.accountLetter = '';
      root.style.setProperty('--account-letter', '"' + letter + '"');
    }
    if (localStorage.getItem('${SUBSCRIBED_KEY}') !== null) root.dataset.newsletterSubscribed = '';
  }
} catch {}`;

export const ACCOUNT_HEAD_HASH = hashOf(ACCOUNT_HEAD_SCRIPT);
