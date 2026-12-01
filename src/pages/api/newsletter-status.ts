import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { signedInEmail, withinVisitorLimit } from '../../server/auth-route';
import { UNSUBSCRIBE_PATH } from '../../lib/urls';
import { isSubscribed, newsletterList, unsubscribeToken } from '../../server/newsletter';

// Runs in the Worker on each request (the rest of the site is static).
export const prerender = false;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

/**
 * Whether the signed-in learner's own address is on the newsletter list, and if so the link that
 * takes it off: the footer shows that instead of the sign-up (src/lib/newsletter-status.ts, asked
 * once a sign-in and when the subscription changes on the site; Arye, 2026-12-01). Only the
 * account's address: the sign-up form itself still tells no one who is subscribed.
 */
export const GET: APIRoute = async ({ request, clientAddress }) => {
  // Its session cookie is sent with any request to the site: only the site's own pages may ask.
  if (request.headers.get('Sec-Fetch-Site') === 'cross-site')
    return json({ error: 'Forbidden' }, 403);
  if (!(await withinVisitorLimit(env.AUTH_API_RATE_LIMIT, clientAddress))) {
    return json({ error: 'Too many requests, try again in a minute' }, 429);
  }
  const email = await signedInEmail(request);
  if (!email) return json({ error: 'Not signed in' }, 401);
  const list = newsletterList(env.NEWSLETTER_LIST_ID);
  // Without a key (local runs, tests) or a list, no one is subscribed.
  if (!env.BREVO_API_KEY || !list || !(await isSubscribed(env.BREVO_API_KEY, email, list))) {
    return json({ subscribed: false });
  }
  const secret = env.NEWSLETTER_WEBHOOK_SECRET;
  if (!secret) {
    // No link to offer: the footer offers the sign-up, as before.
    console.error('Newsletter status: NEWSLETTER_WEBHOOK_SECRET is not set');
    return json({ subscribed: false });
  }
  const token = await unsubscribeToken(secret, email);
  return json({ subscribed: true, unsubscribe: `${UNSUBSCRIBE_PATH}?token=${token}` });
};
