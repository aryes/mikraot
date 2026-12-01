import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { fetchPicture } from '../../server/account-picture';
import { signedInPicture, withinVisitorLimit } from '../../server/auth-route';

// Runs in the Worker on each request (the rest of the site is static).
export const prerender = false;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

/**
 * The signed-in learner's Google picture, small, fetched here so their browser never contacts
 * Google (src/server/account-picture.ts); asked by the account page whenever it opens signed in
 * (each sign-in lands there), which keeps a
 * copy for the header's badge (src/lib/account.ts). 204 when the account has none.
 */
export const GET: APIRoute = async ({ request, clientAddress }) => {
  // Its session cookie is sent with any request to the site: only the site's own pages may ask.
  if (request.headers.get('Sec-Fetch-Site') === 'cross-site')
    return json({ error: 'Forbidden' }, 403);
  if (!(await withinVisitorLimit(env.AUTH_API_RATE_LIMIT, clientAddress))) {
    return json({ error: 'Too many requests, try again in a minute' }, 429);
  }
  const account = await signedInPicture(request);
  if (!account) return json({ error: 'Not signed in' }, 401);
  const picture = account.image ? await fetchPicture(account.image) : null;
  if (!picture)
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  return new Response(picture.bytes, {
    headers: {
      'Content-Type': picture.type,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
};
