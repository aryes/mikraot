/**
 * The browser's side of signing in (src/server/auth.ts): plain requests to Better Auth's API.
 * Not Better Auth's own client: the site needs five requests, and its client brings a store and
 * React bindings the page would load for nothing.
 */

// Remembered in this browser while signed in (SIGNED_IN_KEY), so pages can show it without asking
// the server: the letter on the header's badge (src/lib/account-letter.ts), or nothing when it has
// none; not the address or the name. Updated each time the account page asks who is signed in.
import { PICTURE_DATA, PICTURE_KEY, SIGNED_IN_KEY } from './account-badge.mjs';
import { accountLetter, badgeLetter } from './account-letter';
import { ACCOUNT_URL } from './urls';

const API = '/api/auth';

export interface Account {
  email: string;
  name: string;
}

const asAccount = (data: unknown): Account | null => {
  const user = data && typeof data === 'object' ? Reflect.get(data, 'user') : undefined;
  if (!user || typeof user !== 'object') return null;
  const [email, name] = [Reflect.get(user, 'email'), Reflect.get(user, 'name')];
  return typeof email === 'string' ? { email, name: typeof name === 'string' ? name : '' } : null;
};

export function remember(account: Account | null): void {
  try {
    if (account) localStorage.setItem(SIGNED_IN_KEY, accountLetter(account) ?? '');
    else {
      localStorage.removeItem(SIGNED_IN_KEY);
      localStorage.removeItem(PICTURE_KEY);
    }
  } catch {
    // Storage blocked: the header just doesn't show it.
  }
  document.dispatchEvent(new CustomEvent('account-change'));
}

/** The letter for the header's badge, remembered while signed in, or null. */
export function rememberedLetter(): string | null {
  try {
    return badgeLetter(localStorage.getItem(SIGNED_IN_KEY) ?? '');
  } catch {
    return null;
  }
}

/**
 * The account's Google picture for the header's badge, as a data: address, kept while signed in
 * (src/server/account-picture.ts; Arye, 2026-12-01), or null to show the letter.
 */
export function rememberPicture(picture: string | null): void {
  try {
    if (picture && PICTURE_DATA.test(picture)) localStorage.setItem(PICTURE_KEY, picture);
    else localStorage.removeItem(PICTURE_KEY);
  } catch {
    // Storage blocked or full: the badge shows the letter.
  }
  document.dispatchEvent(new CustomEvent('account-change'));
}

/** The kept picture, while signed in, or null. */
export function rememberedPicture(): string | null {
  try {
    const picture = localStorage.getItem(PICTURE_KEY);
    return signedInHere() && picture && PICTURE_DATA.test(picture) ? picture : null;
  } catch {
    return null;
  }
}

/** A small picture as a data: address (at most 30 kB: one string is quick enough). */
async function asDataAddress(blob: Blob): Promise<string> {
  let binary = '';
  for (const byte of new Uint8Array(await blob.arrayBuffer())) binary += String.fromCharCode(byte);
  return `data:${blob.type};base64,${btoa(binary)}`;
}

/**
 * Asks for the account's picture (src/pages/api/account-picture.ts, which fetches it from Google)
 * and keeps it: from the account page, whenever it opens signed in (each sign-in lands there).
 * None (an email-link account): the letter.
 */
export async function refreshPicture(): Promise<void> {
  const res = await fetch('/api/account-picture/', { credentials: 'same-origin' });
  if (res.status === 204 || res.status === 401) return rememberPicture(null);
  // Can't tell (offline, rate limit): what was kept stays.
  if (!res.ok) return;
  const picture = await asDataAddress(await res.blob());
  // Signed out meanwhile: nothing of the account is kept.
  if (signedInHere()) rememberPicture(picture);
}

export function signedInHere(): boolean {
  try {
    return localStorage.getItem(SIGNED_IN_KEY) !== null;
  } catch {
    return false;
  }
}

/** Who is signed in on this browser, if anyone. Throws if the server can't be reached. */
export async function currentAccount(): Promise<Account | null> {
  const res = await fetch(`${API}/get-session`, { credentials: 'same-origin' });
  if (!res.ok) throw new Error(`get-session: ${res.status}`);
  return asAccount(await res.json());
}

export type LinkRequest =
  | { ok: true; /** Only where no email is sent (local runs and tests). */ link?: string }
  | { ok: false; status: number };

/** Asks for a sign-in link to be emailed. */
export async function requestLink(email: string, turnstileToken: string): Promise<LinkRequest> {
  const res = await fetch(`${API}/sign-in/magic-link`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, turnstile_token: turnstileToken }),
  });
  if (!res.ok) return { ok: false, status: res.status };
  const data: unknown = await res.json();
  const link = data && typeof data === 'object' ? Reflect.get(data, 'link') : undefined;
  return typeof link === 'string' ? { ok: true, link } : { ok: true };
}

/**
 * Where Google sends the learner back (src/server/auth.ts): the account page, marked so it knows
 * the sign-in is new. A failure comes back to the page with Better Auth's `?error=`.
 */
export const GOOGLE_RETURN = `${ACCOUNT_URL}?signin=google`;

/** Google's sign-in page, for this site's app: the browser goes there next. */
export async function googleSignInUrl(): Promise<string> {
  const res = await fetch(`${API}/sign-in/social`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      provider: 'google',
      callbackURL: GOOGLE_RETURN,
      errorCallbackURL: ACCOUNT_URL,
    }),
  });
  if (!res.ok) throw new Error(`sign-in/social: ${res.status}`);
  const data: unknown = await res.json();
  const url = data && typeof data === 'object' ? Reflect.get(data, 'url') : undefined;
  if (typeof url !== 'string') throw new Error('sign-in/social: no url');
  return url;
}

/** Signs in with a link's token. Null if the link was already used or has expired. */
export async function signInWithToken(token: string): Promise<Account | null> {
  const res = await fetch(`${API}/magic-link/verify?${new URLSearchParams({ token }).toString()}`, {
    // A bad token is answered with a redirect, not an error.
    redirect: 'manual',
    credentials: 'same-origin',
  });
  if (!res.ok) return null;
  return asAccount(await res.json());
}

export async function signOut(): Promise<void> {
  const res = await fetch(`${API}/sign-out`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  });
  if (!res.ok) throw new Error(`sign-out: ${res.status}`);
}

/**
 * Deletes the account and everything kept with it. 'stale' when the sign-in is over a day old:
 * deleting asks for a recent one (Better Auth's `freshAge`).
 */
export async function deleteAccount(): Promise<'deleted' | 'stale'> {
  const res = await fetch(`${API}/delete-user`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  });
  if (res.ok) return 'deleted';
  const data: unknown = await res.json().catch(() => null);
  const code = data && typeof data === 'object' ? Reflect.get(data, 'code') : undefined;
  if (code === 'SESSION_EXPIRED') return 'stale';
  throw new Error(`delete-user: ${res.status}`);
}
