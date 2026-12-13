import { expect, test, type Page } from '@playwright/test';
import { devVar } from './dev-vars';
import { LOCAL_ONLY } from './tags';

/**
 * Signing in by an emailed link (src/server/auth.ts). Locally no email is sent: the page shows
 * the link (AUTH_SHOW_LINK in .dev.vars). Each run uses new addresses: a link can be asked for
 * once a minute per address.
 */
const address = (who: string) => `${who}-${Date.now()}@example.com`;

// The page asks the Worker who is signed in; a cold start under parallel test load can exceed the
// default 5 seconds.
const ANSWERED = { timeout: 15_000 };

async function askForLink(page: Page, email: string) {
  await page.goto('/account/');
  await page.getByRole('textbox', { name: 'אימייל' }).fill(email);
  await page.getByRole('button', { name: 'שלחו לי קישור' }).click();
  await expect(page.getByText('שלחנו קישור להתחברות אל')).toBeVisible(ANSWERED);
  const link = await page.getByRole('link', { name: 'הקישור' }).getAttribute('href');
  expect(link).toMatch(/\/account\/#signin=/);
  return link ?? '';
}

test('the account page offers signing in, and the header links to it', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'התחברות' }).click();
  await expect(page).toHaveURL(/\/account\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('החשבון שלי');
  await expect(page.getByRole('button', { name: 'שלחו לי קישור' })).toBeVisible(ANSWERED);
});

test(
  'a learner signs in with a link, stays signed in, and signs out',
  LOCAL_ONLY,
  async ({ page }) => {
    const email = address('learner');
    const link = await askForLink(page, email);
    await page.goto(link);
    await expect(page.getByText(`מחוברים בתור:${email}`)).toBeVisible(ANSWERED);
    // The token is taken off the address.
    expect(new URL(page.url()).hash).toBe('');
    // The header shows it on every page, without asking the server.
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-signed-in', '');
    // A link sign-in has no name: the badge shows the email's first letter, set before the page
    // draws (src/lib/account-head.mjs).
    await expect(page.locator('html')).toHaveCSS(
      '--account-letter',
      `"${email[0]!.toUpperCase()}"`,
    );
    await page.goto('/account/');
    await expect(page.getByText(`מחוברים בתור:${email}`)).toBeVisible(ANSWERED);

    await page.getByRole('button', { name: 'התנתקות' }).click();
    await expect(page.getByRole('button', { name: 'שלחו לי קישור' })).toBeVisible(ANSWERED);
    await expect(page.locator('html')).not.toHaveAttribute('data-signed-in');
    // A link works once.
    await page.goto(link);
    await expect(page.getByText('הקישור כבר שימש או שעבר זמנו')).toBeVisible(ANSWERED);
  },
);

test(
  "Google's button leads to Google's sign-in, for the site's app",
  LOCAL_ONLY,
  async ({ page }) => {
    // Stopped at Google: its page is not this site's to test.
    let google: URL | undefined;
    await page.route('https://accounts.google.com/**', async (route) => {
      google = new URL(route.request().url());
      await route.fulfill({ contentType: 'text/html', body: '<p>Google</p>' });
    });
    await page.goto('/account/');
    await page.getByRole('button', { name: 'התחברות עם Google' }).click();
    await expect(page.getByText('Google', { exact: true })).toBeVisible(ANSWERED);
    expect(google?.searchParams.get('client_id')).toBe(devVar('GOOGLE_CLIENT_ID'));
    expect(google?.searchParams.get('prompt')).toBe('select_account');
    expect(google?.searchParams.get('redirect_uri')).toMatch(/\/api\/auth\/callback\/google$/);
    // Back from Google's page: the button works again.
    await page.goBack();
    await expect(page.getByRole('button', { name: 'התחברות עם Google' })).toBeEnabled(ANSWERED);
  },
);

test('back from Google: a failure says so, a refusal and a bare link say nothing', async ({
  page,
}) => {
  const failed = page.getByText('ההתחברות עם Google לא הצליחה');
  const form = page.getByRole('button', { name: 'שלחו לי קישור' });
  await page.goto('/account/?error=state_mismatch');
  await expect(failed).toBeVisible(ANSWERED);
  expect(new URL(page.url()).search).toBe('');
  await page.goto('/account/?error=access_denied');
  await expect(form).toBeVisible(ANSWERED);
  await expect(failed).toBeHidden();
  expect(new URL(page.url()).search).toBe('');
  // A link to the return address, not a return from Google this tab went to.
  await page.goto('/account/?signin=google');
  await expect(form).toBeVisible(ANSWERED);
  await expect(failed).toBeHidden();
  expect(new URL(page.url()).search).toBe('');
});

test('a learner deletes their account', LOCAL_ONLY, async ({ page }) => {
  const email = address('leaving');
  await page.goto(await askForLink(page, email));
  await expect(page.getByText(`מחוברים בתור:${email}`)).toBeVisible(ANSWERED);
  await page.getByRole('button', { name: 'מחיקת החשבון' }).click();
  await page.getByRole('button', { name: 'כן, למחוק' }).click();
  await expect(page.getByText('החשבון נמחק.')).toBeVisible(ANSWERED);
  const session: unknown = await (await page.request.get('/api/auth/get-session')).json();
  expect(session).toBeNull();
});

test('the sign-in API answers only the endpoints the site uses', async ({ request }) => {
  expect((await request.post('/api/auth/sign-up/email', { data: {} })).status()).toBe(404);
  expect((await request.get('/api/auth/list-sessions')).status()).toBe(404);
  expect((await request.get('/api/auth/get-session')).status()).toBe(200);
});

test(
  'quiz results played signed in are kept in the account only; anonymous ones stay apart',
  LOCAL_ONLY,
  async ({ page, browser }) => {
    const quizzes = encodeURI('/חידונים/');

    // Signed in, this browser finished two rounds of the trope quiz while the account couldn't be
    // reached: they wait in its outbox (src/lib/quiz-sync.ts), and go with the next request.
    const email = address('two-devices');
    await page.goto(await askForLink(page, email));
    await expect(page.getByText(`מחוברים בתור:${email}`)).toBeVisible(ANSWERED);
    await page.evaluate((rounds) => localStorage.setItem('quiz-outbox', rounds), waiting(2));
    await page.goto(quizzes);
    await expect(page.getByText('התוצאות נשמרות בחשבון שלכם')).toBeVisible(ANSWERED);
    await expect(roundsOn(page)).toHaveText('2', ANSWERED);
    // Counted: the browser keeps nothing of them; they show from the account alone.
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('quiz-outbox')), ANSWERED)
      .toBe('[]');
    await page.reload();
    await expect(roundsOn(page)).toHaveText('2', ANSWERED);

    // Another device: the same account (its session), with five rounds played signed out, which
    // stay out of the account.
    const other = await browser.newContext({
      storageState: { cookies: await page.context().cookies(), origins: [] },
    });
    const phone = await other.newPage();
    await phone.goto('/account/');
    await phone.evaluate((saved) => localStorage.setItem('trope-quiz-stats', saved), played(5));
    await expect(phone.getByText(`מחוברים בתור:${email}`)).toBeVisible(ANSWERED);
    await phone.goto(quizzes);
    await expect(roundsOn(phone)).toHaveText('2', ANSWERED);

    // Cleared there: gone on every device.
    await phone.getByRole('button', { name: 'לאפס את הנתונים של כל החידונים' }).click();
    await phone.getByRole('button', { name: 'למחוק' }).click();
    await expect(roundsOn(phone)).toHaveCount(0);
    await expect
      .poll(() => phone.evaluate(() => localStorage.getItem('quiz-resets-pending')), ANSWERED)
      .toBe('[]');
    // The account's results asked for again: none (the page has nothing to show either).
    const asked = page.waitForResponse(
      (response) => response.url().includes('/api/quiz-results/') && response.ok(),
    );
    await page.reload();
    const answer: unknown = await (await asked).json();
    expect(answer).toHaveProperty('quizzes', {});
    await expect(page.getByText('התוצאות נשמרות בחשבון שלכם')).toBeVisible(ANSWERED);
    await expect(roundsOn(page)).toHaveCount(0);

    // Signing out there: the account's results go, the anonymous ones show again.
    await phone.goto('/account/');
    await phone.getByRole('button', { name: 'התנתקות' }).click();
    await phone.goto(quizzes);
    await expect(phone.getByText('התוצאות נשמרות רק בדפדפן הזה')).toBeVisible(ANSWERED);
    await expect(roundsOn(phone)).toHaveText('5', ANSWERED);
    await other.close();
  },
);
/** A quiz's results as the quiz saves them signed out: some rounds played without a time limit. */
const played = (rounds: number) => {
  const tally = { rounds, asked: rounds * 10, right: rounds * 7, best: 9 };
  return JSON.stringify({ ...tally, answers: {}, byLimit: { none: tally } });
};
/** Finished rounds of the trope quiz waiting to be sent, as the quiz saves them signed in. */
const waiting = (rounds: number) =>
  JSON.stringify(
    Array.from({ length: rounds }, (_, i) => ({
      id: String(i).padStart(22, 'w'),
      quiz: 'trope-quiz',
      limit: 'none',
      answers: Array.from({ length: 10 }, (_question, j) => ({ answer: 'tipcha', correct: j < 7 })),
    })),
  );
const roundsOn = (where: Page) =>
  where
    .getByRole('region', { name: 'התוצאות בזיהוי טעמים' })
    .or(where.getByLabel('התוצאות בזיהוי טעמים'))
    .getByRole('cell')
    .nth(1);

test('the newsletter status answers only a signed-in learner', async ({ request }) => {
  expect((await request.get('/api/newsletter-status/')).status()).toBe(401);
  // Its session cookie goes with requests from anywhere: only the site's own pages may ask.
  const fromElsewhere = { headers: { 'Sec-Fetch-Site': 'cross-site' } };
  expect((await request.get('/api/newsletter-status/', fromElsewhere)).status()).toBe(403);
});

test(
  "a signed-in learner's footer says they are subscribed, until they sign out",
  LOCAL_ONLY,
  async ({ page }) => {
    const footer = page.locator('footer');
    // The account page asks after signing in; locally no address is on a list (no Brevo key).
    const asked = () =>
      page.waitForResponse((res) => res.url().endsWith('/api/newsletter-status/'), ANSWERED);
    const signedIn = asked();
    await page.goto(await askForLink(page, address('reader')));
    expect(await (await signedIn).json()).toEqual({ subscribed: false });
    await expect(footer.getByRole('button', { name: 'הרשמה לעדכונים באימייל' })).toBeVisible();
    // As the account page keeps it when Brevo says so (src/lib/newsletter-status.ts).
    const unsubscribe = '/newsletter/unsubscribe/?token=t';
    await page.evaluate((link) => {
      localStorage.setItem('newsletter-subscribed', JSON.stringify({ unsubscribe: link }));
    }, unsubscribe);
    await page.goto('/');
    // Marked before the page draws, so the sign-up button never shows (src/lib/account-head.mjs).
    await expect(page.locator('html')).toHaveAttribute('data-newsletter-subscribed', '');
    // The form loads once the footer is in view (client:visible).
    await footer.scrollIntoViewIfNeeded();
    await expect(footer.getByText('רשומים לעדכונים באימייל.')).toBeVisible();
    await expect(footer.getByRole('link', { name: 'ביטול ההרשמה' })).toHaveAttribute(
      'href',
      unsubscribe,
    );
    await expect(page.getByRole('button', { name: 'הרשמה לעדכונים באימייל' })).toHaveCount(0);
    // Signing out forgets it (kept again once the account page has asked, which locally clears it).
    const again = asked();
    await page.goto('/account/');
    await again;
    await expect(page.locator('html')).not.toHaveAttribute('data-newsletter-subscribed');
    await page.evaluate((link) => {
      localStorage.setItem('newsletter-subscribed', JSON.stringify({ unsubscribe: link }));
    }, unsubscribe);
    await page.getByRole('button', { name: 'התנתקות' }).click();
    await expect(page.getByRole('button', { name: 'שלחו לי קישור' })).toBeVisible(ANSWERED);
    expect(await page.evaluate(() => localStorage.getItem('newsletter-subscribed'))).toBeNull();
    await expect(footer.getByRole('button', { name: 'הרשמה לעדכונים באימייל' })).toBeVisible();
  },
);

test('the account picture answers only a signed-in learner', async ({ request }) => {
  expect((await request.get('/api/account-picture/')).status()).toBe(401);
  const fromElsewhere = { headers: { 'Sec-Fetch-Site': 'cross-site' } };
  expect((await request.get('/api/account-picture/', fromElsewhere)).status()).toBe(403);
});

test(
  "the header's badge shows a kept Google picture instead of the letter, until signing out",
  LOCAL_ONLY,
  async ({ page }) => {
    const html = page.locator('html');
    const asked = page.waitForResponse(
      (res) => res.url().endsWith('/api/account-picture/'),
      ANSWERED,
    );
    await page.goto(await askForLink(page, address('pictured')));
    // An email-link account has no picture.
    expect((await asked).status()).toBe(204);
    // As the account page keeps a Google account's (src/lib/account.ts): a 1-pixel PNG.
    const picture =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
    await page.evaluate((data) => localStorage.setItem('account-picture', data), picture);
    await page.goto('/');
    // Set before the page draws (src/lib/account-head.mjs), in place of the letter.
    await expect(html).toHaveAttribute('data-account-picture', '');
    await expect(html).not.toHaveAttribute('data-account-letter');
    const badge = page.locator('[data-account-link] > span[aria-hidden="true"]');
    await expect(badge).toHaveCSS('background-image', `url("${picture}")`);
    // Anything else kept there is ignored: the letter shows.
    await page.evaluate(() => localStorage.setItem('account-picture', 'javascript:alert(1)'));
    await page.reload();
    await expect(html).not.toHaveAttribute('data-account-picture');
    await expect(html).toHaveAttribute('data-account-letter', '');
    // Signing out forgets it (kept again once the account page has asked, which here clears it).
    const again = page.waitForResponse(
      (res) => res.url().endsWith('/api/account-picture/'),
      ANSWERED,
    );
    await page.goto('/account/');
    await again;
    await page.evaluate((data) => localStorage.setItem('account-picture', data), picture);
    await page.getByRole('button', { name: 'התנתקות' }).click();
    await expect(page.getByRole('button', { name: 'שלחו לי קישור' })).toBeVisible(ANSWERED);
    expect(await page.evaluate(() => localStorage.getItem('account-picture'))).toBeNull();
    await expect(html).not.toHaveAttribute('data-account-picture');
  },
);
