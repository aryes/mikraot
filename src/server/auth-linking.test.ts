/**
 * One person signing in by emailed link and by Google, in turn, stays one user (Arye, 2026-11-29:
 * "the same person is identified properly"): Better Auth links a Google sign-in to the user with
 * that address when Google says the address is verified. Run against the site's real sign-in code
 * and a fresh local D1 (wrangler's local platform) with migrations/0006_accounts.sql; only Google's
 * token endpoint is faked, answering every code with the same Google account.
 */
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import type { D1Database } from 'better-auth';
import { AUTH_BASE_PATH, createAuth } from './auth';

const ORIGIN = 'https://mikraot.net';
const EMAIL = 'learner@example.com';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';

type Proxy = Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let proxy: Proxy;
let dir: string;
let db: D1Database;
let auth: ReturnType<typeof createAuth>;
let lastLink = '';
const realFetch = globalThis.fetch;

const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** Google's answer to a sign-in: an ID token for one Google account with a verified address. */
function googleToken(): Response {
  const claims = {
    iss: 'https://accounts.google.com',
    aud: 'id',
    sub: '109876543210987654321',
    email: EMAIL,
    email_verified: true,
    name: 'Learner',
    exp: Math.floor(Date.now() / 1000) + 3600,
  };
  const idToken = `${base64url({ alg: 'none' })}.${base64url(claims)}.x`;
  return Response.json({ access_token: 'a', id_token: idToken, token_type: 'Bearer' });
}

beforeAll(async () => {
  // A config with only the database, so the site's other bindings aren't started.
  dir = mkdtempSync(join(tmpdir(), 'auth-linking-'));
  const config = join(dir, 'wrangler.json');
  writeFileSync(
    config,
    JSON.stringify({
      name: 'auth-linking',
      compatibility_date: '2026-11-01',
      d1_databases: [{ binding: 'DB', database_name: 'test', database_id: 'test' }],
    }),
  );
  proxy = await getPlatformProxy<{ DB: D1Database }>({ configPath: config, persist: false });
  db = proxy.env.DB;
  const sql = readFileSync(new URL('../../migrations/0006_accounts.sql', import.meta.url), 'utf8')
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');
  const statements = sql
    .split(/;\s*(?:\n|$)/)
    .map((statement) => statement.trim())
    .filter(Boolean);
  await db.batch(statements.map((statement) => db.prepare(statement)));

  // Only Google's token endpoint answers: nothing else reaches the network.
  globalThis.fetch = (input) => {
    const url = input instanceof Request ? input.url : String(input);
    return url.startsWith(GOOGLE_TOKEN_URL)
      ? Promise.resolve(googleToken())
      : Promise.reject(new Error(`unexpected request: ${url}`));
  };
  const signingKey = randomBytes(32).toString('hex'); // new for each run
  auth = createAuth({
    db,
    secret: signingKey,
    sendLink: (_email, link) => {
      lastLink = link;
      return Promise.resolve();
    },
    google: { clientId: 'id', clientSecret: 'secret' },
  });
}, 60_000);

afterAll(async () => {
  globalThis.fetch = realFetch;
  try {
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- unset if the setup failed
    await proxy?.dispose();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/** One browser: its cookies, kept between requests. */
let cookies = new Map<string, string>();

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('origin', ORIGIN);
  headers.set('cookie', [...cookies].map(([name, value]) => `${name}=${value}`).join('; '));
  const request = new Request(`${ORIGIN}${AUTH_BASE_PATH}${path}`, {
    ...init,
    headers,
    redirect: 'manual',
  });
  const response = await auth.handler(request);
  for (const cookie of response.headers.getSetCookie()) {
    const pair = cookie.split(';')[0] ?? '';
    const at = pair.indexOf('=');
    const [name, value] = [pair.slice(0, at), pair.slice(at + 1)];
    if (value === '' || /max-age=0/i.test(cookie)) cookies.delete(name);
    else cookies.set(name, value);
  }
  return response;
}

const post = (path: string, body: object = {}) =>
  call(path, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });

async function signedInAs(): Promise<string> {
  const session: { user: { id: string } } | null = await (await call('/get-session')).json();
  if (!session) throw new Error('not signed in');
  return session.user.id;
}

async function byEmail(): Promise<string> {
  await post('/sign-in/magic-link', { email: EMAIL, callbackURL: '/account/' });
  const token = decodeURIComponent(lastLink.split('#signin=')[1] ?? '');
  const response = await call(`/magic-link/verify?${new URLSearchParams({ token }).toString()}`);
  expect(response.status).toBeLessThan(400);
  return signedInAs();
}

async function byGoogle(): Promise<string> {
  const start = await post('/sign-in/social', { provider: 'google', callbackURL: '/account/' });
  const { url }: { url: string } = await start.json();
  const state = new URL(url).searchParams.get('state') ?? '';
  const response = await call(
    `/callback/google?${new URLSearchParams({ code: 'c', state }).toString()}`,
  );
  expect(response.headers.get('location')).not.toContain('error');
  return signedInAs();
}

async function signOut(): Promise<void> {
  await post('/sign-out');
  cookies = new Map();
}

async function stored() {
  const users = await db.prepare('SELECT id FROM user WHERE email = ?').bind(EMAIL).all();
  const methods = await db.prepare('SELECT providerId FROM account').all<{ providerId: string }>();
  return { users: users.results.length, methods: methods.results.map((row) => row.providerId) };
}

/** Signs in each way in turn; every sign-in finds the same user, the only one with the address. */
async function alternate(ways: (() => Promise<string>)[]): Promise<string> {
  const ids = [];
  /* oxlint-disable no-await-in-loop -- one sign-in after another, in one browser */
  for (const way of ways) {
    ids.push(await way());
    expect((await stored()).users).toBe(1);
    await signOut();
  }
  /* oxlint-enable no-await-in-loop */
  expect(new Set(ids).size).toBe(1);
  return ids[0] ?? '';
}

// Each test goes on from the one before (one database); a dozen sign-ins take a few seconds.
describe('signing in by email and by Google in turn', { timeout: 30_000 }, () => {
  let first = '';

  it('finds the same user, Google first', async () => {
    first = await alternate([byGoogle, byEmail, byGoogle, byEmail, byGoogle, byEmail]);
    expect((await stored()).methods).toEqual(['google']);
  });

  it('deletes the user and its link to Google together', async () => {
    await byGoogle(); // deleting needs a recent sign-in
    expect((await post('/delete-user')).status).toBe(200);
    cookies = new Map();
    expect(await stored()).toEqual({ users: 0, methods: [] });
  });

  it('finds the same user, email first, Google joining it', async () => {
    const id = await alternate([byEmail, byGoogle, byEmail, byGoogle, byEmail, byGoogle]);
    expect(id).not.toBe(first);
    expect((await stored()).methods).toEqual(['google']);
  });
});
