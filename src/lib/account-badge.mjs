// @ts-check
// Shared by the head script (account-head.mjs, which the config loads in Node) and the browser's
// code (account.ts, account-letter.ts), which must not import that file's node:crypto.

/** Where the account page remembers it (src/lib/account.ts). */
export const SIGNED_IN_KEY = 'signed-in';

/** Where a signed-in browser remembers that its account gets the newsletter (newsletter-status.ts). */
export const SUBSCRIBED_KEY = 'newsletter-subscribed';

/**
 * The letters the badge shows (src/lib/account-letter.ts): Hebrew, Latin capitals and Arabic, the
 * scripts the site's fonts draw; Arabic without the tatweel (U+0640), a stretching stroke.
 */
export const BADGE_LETTER = /^[\u05D0-\u05EAA-Z\u0621-\u063A\u0641-\u064A]$/u;
