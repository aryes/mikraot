import { expect, test, type Page, type Route } from '@playwright/test';

/**
 * After a deploy, a page from the earlier build asks for files the new build replaced: it reloads
 * once (src/lib/stale-page-head.mjs). Here the routes play the deploy: a file answers "not found".
 */

/**
 * Counts the page's loads (the first one and each reload) by its requests: a reload can come
 * before the first load finishes, which then never fires `load`.
 */
function countLoads(page: Page): () => number {
  let loads = 0;
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) loads += 1;
  });
  return () => loads;
}

const stylesheets = (url: URL) =>
  url.pathname.startsWith('/_astro/') && url.pathname.endsWith('.css');
const notFound = (route: Route) => route.fulfill({ status: 404, body: 'not found' });

test('a page whose stylesheet a deploy replaced reloads once, then has its styles', async ({
  page,
}) => {
  const loads = countLoads(page);
  // Missing at first, then there: the browser had kept a "not found" (the head script's second
  // fetch replaces it). The next test is the other case, still missing.
  let gone = true;
  await page.route(stylesheets, async (route) => {
    if (!gone) return route.continue();
    gone = false;
    return notFound(route);
  });
  await page.goto('/about/');
  await expect.poll(loads).toBe(2);
  await expect(page.locator('body')).toHaveCSS('font-family', /Taamey David/);
});

test('while the file is still missing (the deploy still spreading), only one reload', async ({
  page,
}) => {
  const loads = countLoads(page);
  await page.route(stylesheets, notFound);
  await page.goto('/about/');
  await expect.poll(loads).toBe(2);
  await page.waitForTimeout(1500);
  expect(loads()).toBe(2);
});

test('a dropped connection is no deploy: no reload', async ({ page }) => {
  const loads = countLoads(page);
  await page.route(stylesheets, (route) => route.abort('internetdisconnected'));
  await page.goto('/about/');
  await page.waitForTimeout(1500);
  expect(loads()).toBe(1);
});

test("a tab open since before a deploy reloads when an island's code is gone", async ({ page }) => {
  const loads = countLoads(page);
  // The quiz's code, and Astro's own second try (?astro-retry=): gone before and after the reload.
  await page.route((url) => url.pathname.startsWith('/_astro/TropeQuiz.'), notFound);
  await page.goto('/זיהוי-טעמים/');
  await expect.poll(loads, { timeout: 10_000 }).toBe(2);
  await page.waitForTimeout(3000);
  expect(loads()).toBe(2);
});

test('an island whose code is there but fails (a bug, not a deploy): no reload', async ({
  page,
}) => {
  const loads = countLoads(page);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.route(
    (url) => url.pathname.startsWith('/_astro/TropeQuiz.'),
    (route) => route.fulfill({ contentType: 'text/javascript', body: "throw new Error('a bug');" }),
  );
  await page.goto('/זיהוי-טעמים/');
  await expect.poll(() => errors.some((error) => error.includes('a bug'))).toBe(true);
  await page.waitForTimeout(3000);
  expect(loads()).toBe(1);
});

test('the search, opened again after a deploy, loads the new build', async ({ page }) => {
  const pagefinds: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/pagefind/pagefind.js') pagefinds.push(request.url());
  });
  await page.goto('/about/');
  const dialog = page.getByRole('dialog', { name: 'חיפוש באתר' });
  await page.keyboard.press('Control+k');
  await dialog.getByRole('searchbox').fill('בראשית');
  await expect(dialog.locator('a[href="/בראשית/"]')).toBeVisible();
  await page.keyboard.press('Escape');
  expect(pagefinds).toHaveLength(1);

  // A deploy: the file naming the index pieces changes; slowly, as on a phone, so the search
  // typed meanwhile must wait for the check.
  await page.route('**/pagefind/pagefind-entry.json', async (route) => {
    const response = await route.fetch();
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.fulfill({ response, body: `${await response.text()} ` });
  });
  // The earlier build's pieces are gone: until the new copy loads, any piece answers "not found".
  await page.route('**/pagefind/{fragment,index}/**', (route) =>
    pagefinds.length < 2 ? notFound(route) : route.continue(),
  );
  await page.keyboard.press('Control+k');
  await dialog.getByRole('searchbox').fill('דגש קל');
  // The check, then a whole new copy of the search: slower than a search.
  await expect(dialog.getByRole('listitem').first()).toContainText('דגש קל', { timeout: 15_000 });
  expect(pagefinds).toHaveLength(2);
  expect(pagefinds[1]).toContain('?fresh=');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
