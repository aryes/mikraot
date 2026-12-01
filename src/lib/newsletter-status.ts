/**
 * Whether the signed-in learner is on the newsletter list, kept in this browser while signed in,
 * so the footer can show it on every page without asking (NewsletterSignup.tsx; Arye,
 * 2026-12-01). Asked once a sign-in (the account page, AccountPanel.tsx) and again where the
 * subscription changes on the site: the pages after confirming and after unsubscribing. A change
 * made on another device shows here after the next sign-in. Forgotten on sign-out.
 */
import { SUBSCRIBED_KEY as KEY } from './account-badge.mjs';
import { signedInHere } from './account';
import { UNSUBSCRIBE_PATH } from './urls';

/** Sent on this page when the remembered answer changes (other tabs get `storage`). */
export const NEWSLETTER_CHANGE = 'newsletter-change';

/** Subscribed: the link that unsubscribes the account's address. */
export interface Subscribed {
  unsubscribe: string;
}

const asSubscribed = (data: unknown): Subscribed | null => {
  const unsubscribe = data && typeof data === 'object' ? Reflect.get(data, 'unsubscribe') : null;
  return typeof unsubscribe === 'string' && unsubscribe.startsWith(`${UNSUBSCRIBE_PATH}?`)
    ? { unsubscribe }
    : null;
};

/** The remembered answer: subscribed (with its link) or null. */
export function rememberedSubscription(): Subscribed | null {
  try {
    if (!signedInHere()) return null;
    return asSubscribed(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return null;
  }
}

function keep(subscribed: Subscribed | null): void {
  try {
    if (subscribed) localStorage.setItem(KEY, JSON.stringify(subscribed));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage blocked: the footer offers the sign-up, as to anyone.
  }
  // The head script's mark (src/lib/account-head.mjs) follows, for the pages' CSS.
  document.documentElement.toggleAttribute('data-newsletter-subscribed', subscribed !== null);
  document.dispatchEvent(new CustomEvent(NEWSLETTER_CHANGE));
}

export const forgetSubscription = () => keep(null);

/** Asks the server (src/pages/api/newsletter-status.ts), if signed in here; keeps what it says. */
export async function refreshSubscription(): Promise<void> {
  if (!signedInHere()) return forgetSubscription();
  const res = await fetch('/api/newsletter-status/', { credentials: 'same-origin' });
  if (res.status === 401) return forgetSubscription();
  // Can't tell (offline, rate limit): what was remembered stays.
  if (!res.ok) return;
  const data: unknown = await res.json();
  const subscribed = data && typeof data === 'object' && Reflect.get(data, 'subscribed') === true;
  keep(subscribed ? asSubscribed(data) : null);
}
