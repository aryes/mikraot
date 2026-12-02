import type { Page } from '@playwright/test';

/**
 * Collects what the page's Content-Security-Policy blocked, from the console. Reports of a
 * report-only policy block nothing and are left out: Cloudflare's script monitor (Page Shield,
 * on for mikraot.net) adds one to a sample of the live site's pages, to learn which scripts run.
 */
export function watchCsp(page: Page): string[] {
  const blocked: string[] = [];
  page.on('console', (message) => {
    const text = message.text();
    if (/Content Security Policy|Refused to/.test(text) && !/report[- ]only/i.test(text)) {
      blocked.push(text);
    }
  });
  return blocked;
}
