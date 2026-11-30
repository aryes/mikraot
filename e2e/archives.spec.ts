import { expect, test, type Page } from '@playwright/test';
import { LOCAL_ONLY } from './tags';

const POST = '/בראשית/';
/** A link to the post (matched by address: its title has niqqud and cantillation marks). */
const postLink = (page: Page) => page.locator(`main a[href="${POST}"]`).first();

test('pages show the photo banner with title and breadcrumb trail', async ({ page }) => {
  await page.goto('/טעמים/נוסח-אשכנז/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('טעמים בנוסח אשכנז');
  // The trail follows the menu; its section links to the section's page (since 2026-11-30).
  const trail = page.getByRole('navigation', { name: 'פירורי לחם' });
  await expect(trail.getByRole('listitem')).toHaveText([
    'ראשי',
    /^\/\s*טעמים$/,
    /^\/\s*טעמים בנוסח אשכנז$/,
  ]);
  await expect(trail.getByRole('link')).toHaveText(['ראשי', 'טעמים']);
  await expect(trail.getByRole('link', { name: 'טעמים' })).toHaveAttribute('href', '/טעמי-המקרא/');
  // A group without a page (דגשים) stays plain text.
  await page.goto('/דגש-קל/');
  await expect(trail.getByRole('listitem')).toHaveText(['ראשי', /הגיה$/, /דגשים$/, /דגש קל$/]);
  await expect(trail.getByRole('link')).toHaveText(['ראשי', 'הגיה']);
  await page.goto('/ה-הידיעה-וה-השאלה/');
  await expect(trail.getByRole('link', { name: 'אותיות השימוש' })).toHaveAttribute(
    'href',
    '/אותיות-השימוש/',
  );
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('מקראות');
  await expect(page.getByText('ראשית קריאה בתנ״ך').first()).toBeVisible();
});

test('a post links to its author, category and month archives, each listing it', async ({
  page,
}) => {
  const openFromPost = async (name: string, heading: string) => {
    await page.goto(POST);
    await page.getByRole('main').getByRole('link', { name, exact: true }).first().click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
    await expect(postLink(page)).toBeVisible();
  };
  await openFromPost('אריה', 'מחבר: אריה');
  await openFromPost('חדשות האתר', 'קטגוריה: חדשות האתר');
  await openFromPost('11 באוגוסט 2021', 'חודש: אוגוסט 2021');
  // The author archive stays out of search engines, as on the live site.
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  await page.goto('/author/arye_s/');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
});

test('"מה חדש", linked from the footer, lists the archive months and categories', async ({
  page,
}) => {
  await page.goto('/about/');
  await page.locator('footer').getByRole('link', { name: 'מה חדש', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('מה חדש');
  await page.getByRole('main').getByRole('link', { name: 'אוגוסט 2021' }).click();
  await expect(page).toHaveURL(/\/2021\/08\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('חודש: אוגוסט 2021');
  await page.goBack();
  await page.getByRole('main').getByRole('link', { name: 'חדשות האתר', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('קטגוריה: חדשות האתר');
});

test('RSS feeds at the WordPress URLs', async ({ request }) => {
  const postUrl = `<link>https://mikraot.net${encodeURI(POST)}</link>`;
  const feeds = ['/feed/', '/category/חדשות-האתר/feed/', '/sitemap.rss'];
  const responses = await Promise.all(
    feeds.map(async (path) => {
      const res = await request.get(path);
      return { path, type: res.headers()['content-type'], body: await res.text() };
    }),
  );
  for (const { path, type, body } of responses) {
    expect(type, path).toContain('application/rss+xml');
    expect(body, path).toContain(postUrl);
  }
  const comments = await request.get('/comments/feed/');
  expect(comments.headers()['content-type']).toContain('application/rss+xml');
  // Comments link to their anchor on the page (WordPress's #comment-<id>).
  const feed = await comments.text();
  expect(feed).toMatch(/<link>[^<]*\/#comment-\d+<\/link>/);
});

// Local only: it reads a fixture comment (the deployed site has real ones).
test("the comments feed shows a commenter's markup as text", LOCAL_ONLY, async ({ request }) => {
  const feed = await (await request.get('/comments/feed/')).text();
  // Escaped for HTML, then for XML (readers show descriptions as HTML).
  expect(feed).toContain('&amp;lt;b&amp;gt;ולא מודגשת');
  expect(feed).not.toContain('&lt;b&gt;ולא');
});

test('old WordPress links still work', async ({ page }) => {
  await page.goto('/?p=1'); // the post's WordPress ID
  await expect(page).toHaveURL(new RegExp(`${encodeURI(POST)}$`));

  await page.goto('/?s=שווא');
  await expect(page.getByRole('dialog').getByRole('link').first()).toBeVisible();

  const redirects = await Promise.all(
    ['/page/2/', '/חברים/arye_s/', '/פעילות/', '/category/uncategorized/'].map(async (path) => {
      const res = await page.request.get(path, { maxRedirects: 0 });
      return { path, status: res.status(), location: res.headers()['location'] ?? '' };
    }),
  );
  for (const { path, status, location } of redirects) {
    expect(status, path).toBe(302); // temporary until WordPress is retired (docs/CUTOVER.md)
    expect(new URL(location, page.url()).pathname, path).toBe('/');
  }
});

// Needs the fictional comment on /about/ (e2e/fixtures/comments.sql).
test('comments keep their WordPress anchors', LOCAL_ONLY, async ({ page }) => {
  await page.goto('/about/');
  await page.getByRole('heading', { name: /תגובות ושאלות/ }).scrollIntoViewIfNeeded();
  await expect(page.locator('[id^="comment-"]').first()).toBeVisible({ timeout: 15_000 });
});

test('"מה חדש" lists announcements: linked from the front page, on its page and in its feed', async ({
  page,
  request,
}) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'לכל העדכונים' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('מה חדש');
  await expect(postLink(page)).toBeVisible();

  const feed = await request.get('/מה-חדש/feed/');
  expect(feed.headers()['content-type']).toContain('application/rss+xml');
  expect(await feed.text()).toContain(`https://mikraot.net${encodeURI(POST)}#`);
});
