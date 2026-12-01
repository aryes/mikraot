/**
 * The Worker's entry point: Astro's request handler, plus the daily database backup
 * (wrangler.jsonc `triggers.crons`). Server errors and a failed backup email the owner
 * (src/server/alerts.ts). Mail apps' one-click unsubscribe is answered here, before Astro
 * (src/server/one-click-unsubscribe.ts), and recordings asked for in pieces by the Worker itself
 * (src/server/audio-range.ts). Every answer gets public/_headers' security headers, which
 * Cloudflare applies to static files only (src/server/security-headers.ts). Emails Brevo refused
 * are sent again from a queue (src/server/email.ts). Sentry records the errors with their details
 * (src/lib/sentry.ts). Quiz duels' rooms are Durable Objects (src/server/quiz-duel.ts), reached
 * here by WebSocket (src/server/duel-route.ts). Signing in has its own API (src/server/auth-route.ts).
 */
import { handle } from '@astrojs/cloudflare/handler';
import * as Sentry from '@sentry/cloudflare';
import { PUBLIC_SENTRY_DSN } from 'astro:env/client';
import { env } from 'cloudflare:workers';
import { alertOwner, type AlertKind } from './server/alerts';
import { answerRange } from './server/audio-range';
import { withSecurityHeaders } from './server/security-headers';
import { backupDatabase } from './server/backup';
import { retryEmails, type RetryMessage } from './server/email';
import { unsubscribeReplies } from './server/comments';
import { newsletterList, unsubscribeNewsletter } from './server/newsletter';
import { oneClickUnsubscribe } from './server/one-click-unsubscribe';
import { sentryOptions } from './lib/sentry';
import { duelRoom } from './server/duel-route';
import { authApi } from './server/auth-route';
import { removeExpired } from './server/auth';
import { forgetOldRounds } from './server/quiz-results';

export { QuizDuel } from './server/quiz-duel';

interface Context {
  waitUntil(promise: Promise<unknown>): void;
}

const alert = (context: Context, kind: AlertKind, detail: string) => {
  context.waitUntil(
    alertOwner({
      apiKey: env.BREVO_API_KEY,
      store: env.ALERTS,
      limiter: env.ALERT_RATE_LIMIT,
      kind,
      detail,
      now: new Date(),
      retry: env.EMAIL_RETRY,
    }),
  );
};

export default Sentry.withSentry(() => sentryOptions(PUBLIC_SENTRY_DSN), {
  async fetch(...args: Parameters<typeof handle>) {
    const [request, , context] = args;
    // With the host: an alert from a preview reads like the site's otherwise.
    const { host, pathname } = new URL(request.url);
    const where = `${request.method} ${host}${pathname}`;
    try {
      if ((request.method === 'GET' || request.method === 'HEAD') && where.endsWith('.mp3')) {
        // The whole file from the assets; the browser's other headers (If-None-Match) still apply.
        const whole = new Request(request.url, { headers: request.headers });
        whole.headers.delete('Range');
        const recording = await answerRange(request, await env.ASSETS.fetch(whole));
        // A week in the browser: each play otherwise asks again (a Worker request). A recording
        // replaced at the same address reaches returning visitors within that week.
        // Also on a 304: browsers take its headers for the copy they keep.
        if (recording.ok || recording.status === 304)
          recording.headers.set('Cache-Control', 'public, max-age=604800');
        return withSecurityHeaders(recording);
      }
      // A quiz duel's room: answered by the room itself (a WebSocket), or refused here.
      const room = await duelRoom(request, {
        rooms: env.QUIZ_DUEL,
        limiter: env.DUEL_RATE_LIMIT,
        clientAddress: request.headers.get('CF-Connecting-IP') ?? '',
      });
      // A 101 hands over the socket as it is; a refusal gets the headers like any answer.
      if (room) return room.status === 101 ? room : withSecurityHeaders(room);
      // Signing in (src/server/auth-route.ts), before Astro.
      const signIn = await authApi(request);
      if (signIn) return withSecurityHeaders(signIn);
      const unsubscribe = await oneClickUnsubscribe(request);
      if (unsubscribe !== null) {
        const { stop, token } = unsubscribe;
        if (stop === 'replies') await unsubscribeReplies(env.DB, token);
        else {
          const [apiKey, secret] = [env.BREVO_API_KEY, env.NEWSLETTER_WEBHOOK_SECRET];
          // A Brevo failure throws: a 500 (and an alert to Arye) for that valid token only.
          await unsubscribeNewsletter({
            apiKey,
            secret,
            token,
            list: newsletterList(env.NEWSLETTER_LIST_ID),
          });
        }
        // The same answer for any token: nothing to learn about which tokens exist.
        return withSecurityHeaders(
          new Response('Unsubscribed', { headers: { 'Cache-Control': 'no-store' } }),
        );
      }
      // Finished even if the visitor leaves first. Astro keeps some promises for the whole
      // instance (its middleware, its logger: `createAsyncManifestMemo`), made by the first
      // request that needs them and awaited by any that come meanwhile. When a visitor leaves,
      // Workers cancels that request's work, so such a promise would never settle: the likely
      // cause of "This promise was created by a request that has since ended" (2026-11-16, just
      // after cancelled requests; not reproduced; docs/ROADMAP.md, Known issues). waitUntil keeps
      // the request's work going, up to 30 seconds after the visitor leaves.
      const answering = handle(...args);
      context.waitUntil(answering.catch(() => undefined));
      const response = await answering;
      if (response.status >= 500) {
        // Astro answers an error thrown in a page or API route with a 500 (logging it), so the
        // error itself never reaches Sentry's wrapper: record which request failed.
        Sentry.captureMessage(`${where}: ${response.status}`, 'error');
        alert(context, 'request', `${where}: ${response.status}`);
      }
      return withSecurityHeaders(response);
    } catch (error) {
      // Thrown before Astro could answer: still reported, then left to Workers (a bare 500,
      // without the security headers: it has no content to protect).
      alert(context, 'request', `${where}: ${String(error)}`);
      throw error;
    }
  },
  // Emails Brevo refused, sent again (wrangler.jsonc `queues`).
  async queue(batch: { messages: readonly RetryMessage[] }) {
    await retryEmails(batch.messages, env.BREVO_API_KEY);
  },
  async scheduled(_controller: unknown, _env: unknown, context: Context) {
    try {
      const now = new Date();
      await backupDatabase(env.DB, env.BACKUPS, now);
      // After the backup, which leaves these tables out anyway.
      await removeExpired(env.DB, now);
      // Round ids kept against counting a round twice: no longer needed after 30 days.
      await forgetOldRounds(env.DB, now);
    } catch (error) {
      alert(context, 'backup', String(error));
      // Rethrown so the run is recorded as failed (with the error) in the Worker logs.
      throw error;
    }
  },
});
