// @ts-check
import { hashOf } from './csp-hash.mjs';

/**
 * Reloads a page that still asks for an earlier deploy's files. Each deploy replaces the
 * content-hashed files under /_astro/ (styles, scripts, fonts) and Cloudflare keeps no earlier
 * deploy's files (no "skew protection" for Workers static assets, unlike Vercel or Netlify;
 * https://developers.cloudflare.com/workers/versions-and-deployments/version-skew/). So a page
 * opened during a deploy can load without its styles, and a tab opened before one finds its quiz
 * or comment form's code gone when it scrolls to it. Reloading the page is the usual fix (Vite's
 * docs suggest it for the same case); retrying the file can't help, as only the new page knows the
 * new files' names.
 *
 * Only for a file the page can't work without: its stylesheet, a preloaded font, a script, or an
 * island's code (Astro tries that twice, then sends `astro:hydration-error`), so a reload comes
 * when the page or its quiz or form would show broken, not in the middle of what the reader does.
 * Code a script loads later itself (the confetti, Sentry) sends no such event, and a failed
 * `modulepreload` is left to the import it prepares. First the file is fetched again past the
 * browser's cache, which keeps /_astro/ answers a year, even a 404 (this fetch replaces it): a
 * "not found" (an earlier deploy's page) means reload, and so does a stylesheet, font or script
 * that loads now (the browser had kept a "not found"); an island's code that loads now failed for
 * another reason (a bug, an old browser), which a reload wouldn't mend. No answer (offline) or a
 * server error means no reload, so a dropped connection doesn't turn a working page into the
 * browser's error page. At most one reload per page in five minutes, as a new deploy reaches
 * Cloudflare's locations gradually; without sessionStorage, none.
 *
 * Inline, first in <head> (BaseLayout.astro), so it listens before the stylesheet and fonts load;
 * its hash is in the Content-Security-Policy (astro.config.mjs).
 */
export const STALE_PAGE_HEAD_SCRIPT = `(() => {
  const key = 'stale-page-reload:' + location.pathname;
  let reloading = false;
  const reloadOnce = () => {
    if (reloading) return;
    try {
      if (Date.now() - Number(sessionStorage.getItem(key)) < 300000) return;
      sessionStorage.setItem(key, String(Date.now()));
    } catch {
      return;
    }
    reloading = true;
    location.reload();
  };
  const check = (address, loadsNow) => {
    if (reloading || typeof address !== 'string' || address === '') return;
    const url = new URL(address, location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith('/_astro/')) return;
    fetch(url, { cache: 'reload' }).then(
      (response) => {
        if (response.status === 404 || (loadsNow && response.ok)) reloadOnce();
      },
      () => {},
    );
  };
  addEventListener(
    'error',
    (event) => {
      const element = event.target;
      if (element instanceof HTMLScriptElement) check(element.src, true);
      else if (
        element instanceof HTMLLinkElement &&
        (element.rel === 'stylesheet' || (element.rel === 'preload' && element.as === 'font'))
      )
        check(element.href, true);
    },
    true,
  );
  addEventListener('astro:hydration-error', (event) => check(event.detail?.componentUrl, false));
})();`;

export const STALE_PAGE_HEAD_HASH = hashOf(STALE_PAGE_HEAD_SCRIPT);
