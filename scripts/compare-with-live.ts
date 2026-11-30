/**
 * Compares every page of the new build with the live WordPress site: content text and counts of
 * the elements that carry meaning (links, images, headings, lists, tables, audio, collapsibles,
 * colour highlights). Live pages are fetched read-only and cached in .migration/live/.
 *
 * Run after a build: npx tsx scripts/compare-with-live.ts [--refresh]
 * Writes .migration/compare-report.md and exits non-zero if any page differs, other than the pages
 * changed on purpose since the import (CHANGED_ON_PURPOSE: reported with their reason and their
 * differences, which the switch day reads; not counted).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
// WordPress "texturizes" quotes and dashes, and this site uses Hebrew geresh/gershayim:
// text is also compared without those differences.
import { plainTypography } from './content/typography.ts';

const LIVE = 'https://mikraot.net';
const CACHE = '.migration/live';
const refresh = process.argv.includes('--refresh');

/**
 * The built site's content pages, from its sitemap (so exactly what would be deployed is
 * compared). Archive listings (month, category) have no page content, and "מה חדש" is new in this
 * site; e2e/archives.spec.ts covers them.
 */
const NOT_CONTENT = /^\/(\d{4}\/\d{2}|category\/[^/]+|מה-חדש)\/$/;
/**
 * Pages edited here on purpose since the WordPress import, with why (decided with Arye 2026-10-15:
 * listed, so that on the switch day a difference anywhere else stands out). Add a page when its
 * content is edited.
 */
const CHANGED_ON_PURPOSE: Readonly<Record<string, string>> = {
  '/': 'link to מה חדש, the email-updates box, the pointed "דִּבְרֵ֥י הַיָּמִ֖ים" heading, the launch post as the only latest post',
  '/טעמים-נדירים/':
    'corrected telisha on קִ֠רְב֞וּ; trope names follow the reader’s נוסח and link to their pages (2026-10-27)',
  '/טעמים/1-word-2-tropes/':
    'corrected telisha on קִ֠רְב֞וּ; trope names follow the reader’s נוסח and link to their pages (2026-10-27)',
  '/טעמים/נוסח-אשכנז/': 'וְאַזְלָ֜א pointed',
  '/שיטת-גלגלי-עזר/':
    'וְאַזְלָ֜א pointed; trope names follow the reader’s נוסח and link to their pages (2026-10-27)',
  '/קריאות-מוקלטות-בנוסח-אשכנז/': 'the recordings picker',
  '/קריאות-מוקלטות-בנוסח-בבלי-עירקי/': 'the recordings picker',
  '/דגש-קל/':
    'grouped table headings, one more link, יִשַׁי and וּמְצֶ֣אןָ (2026-10-20); trope names follow the reader’s נוסח and link to their pages (2026-10-27)',
  '/מבטא/': 'grouped table headings',
  '/תנועות-עיצורים-וניקוד/': 'grouped table headings, a stray verse number removed',
  '/שווא-נע/': 'only the קרי of Deuteronomy 33:2, a footnote on the big-vowel rule',
  '/הגיית-שם-יהוה/': 'a footnote on the Aleppo Codex',
  '/silent-letters/': '"הי׳ והה׳"',
  '/about/':
    'the contact address as a (hidden) link (the licences, added here at first, moved to /terms/ on 2026-11-07)',
  '/סמיכות/': 'one more link',
  '/קמץ-קטן/': 'one more link',
  '/משה-מוציא-וכלב-מכניס/': 'one more link',
  '/מתג/':
    'its names table; trope names follow the reader’s נוסח and link to their pages (2026-10-27)',
  '/אתנחתא-וסוף-פסוק/': 'trope names follow the reader’s נוסח and link to their pages (2026-10-27)',
  '/טעמים-דומים/':
    'trope names follow the reader’s נוסח and link to their pages (2026-10-27); legarmeh before revia "almost always", not "only", and "almost all" the rest are paseq (2026-10-29)',
  '/טעמים/': 'trope names follow the reader’s נוסח and link to their pages (2026-10-27)',
  '/פַּשְׁטָא֙-זָקֵף-קָטָ֔ן/': 'trope names follow the reader’s נוסח and link to their pages (2026-10-27)',
  '/רְבִיעִ֗י-דַּרְגָּ֧א-תְּבִ֛יר/': 'trope names follow the reader’s נוסח and link to their pages (2026-10-27)',
  '/שילוב-הטעמים-בכתוב/':
    'trope names follow the reader’s נוסח and link to their pages (2026-10-27)',
  '/trope-hierarchy/': 'trope names follow the reader’s נוסח and link to their pages (2026-10-27)',
};
/** Pages published here but never on WordPress (a draft there): no live page to compare. */
const NEW_HERE = new Set([
  '/privacy-policy/',
  '/בדק-הבית/',
  '/קרי-וכתיב/',
  // The trope pages (2026-10-24).
  '/רשימת-הטעמים/',
  '/רשימת-הטעמים/פסק/',
  '/רשימת-הטעמים/סוף-פסוק/',
  '/רשימת-הטעמים/אתנחתא/',
  '/רשימת-הטעמים/סגול/',
  '/רשימת-הטעמים/שלשלת/',
  '/רשימת-הטעמים/זקף-קטן/',
  '/רשימת-הטעמים/זקף-גדול/',
  '/רשימת-הטעמים/טפחא/',
  '/רשימת-הטעמים/רביעי/',
  '/רשימת-הטעמים/זרקא/',
  '/רשימת-הטעמים/פשטא/',
  '/רשימת-הטעמים/יתיב/',
  '/רשימת-הטעמים/תביר/',
  '/רשימת-הטעמים/פזר/',
  '/רשימת-הטעמים/קרני-פרה/',
  '/רשימת-הטעמים/תלישא-גדולה/',
  '/רשימת-הטעמים/גרש/',
  '/רשימת-הטעמים/קדמא-זקף-קטן/',
  '/רשימת-הטעמים/קדמא-ואזלא/',
  '/רשימת-הטעמים/מאילא/',
  '/רשימת-הטעמים/שני-פשטין/',
  '/רשימת-הטעמים/גרשיים/',
  '/רשימת-הטעמים/מונח-לגרמיה/',
  '/רשימת-הטעמים/מרכא/',
  '/רשימת-הטעמים/מונח/',
  '/רשימת-הטעמים/מהפך/',
  '/רשימת-הטעמים/דרגא/',
  '/רשימת-הטעמים/קדמא/',
  '/רשימת-הטעמים/תלישא-קטנה/',
  '/רשימת-הטעמים/מרכא-כפולה/',
  '/רשימת-הטעמים/ירח-בן-יומו/',
  // The post on the tradition switch (2026-11-05).
  '/איש-ללשונו/',
  // The trope quiz (2026-11-05) and the niqqud quiz (2026-11-10).
  '/זיהוי-טעמים/',
  '/זיהוי-ניקוד/',
  // The vowel-class quiz (2026-11-11).
  '/סוג-התנועה/',
  // The qamats quiz (2026-11-12).
  '/קמץ-גדול-או-קטן/',
  // The servant quiz (2026-11-11).
  '/זיהוי-משרתים/',
  // The dagesh quiz (2026-11-15).
  '/דגש-חזק-או-קל/',
  // The "why" shva quiz (2026-11-16).
  '/למה-השווא-נע/',
  // The "why" qamats quiz (2026-11-16).
  '/למה-הקמץ-קטן/',
  // The shva quiz (2026-11-15).
  '/שווא-נע-או-נח/',
  // The sign quiz (2026-11-15).
  '/סימן-הטעם/',
  // The page of all the quizzes (2026-11-15).
  '/חידונים/',
  // Posts written since the switch: the quizzes (2026-11-18) and accounts (2026-11-29).
  '/דברי-חכמים/',
  '/ואדעך-בשם/',
  // The section pages, which the footer and the menu link to (2026-11-30).
  '/הגיה/',
  '/דקדוק/',
  '/טעמי-המקרא/',
  '/קריאות/',
  // All the licences and credits on one page (2026-11-07).
  '/terms/',
]);
const pageUrls = [
  ...readFileSync('dist/client/sitemap-0.xml', 'utf8').matchAll(
    /<loc>https:\/\/mikraot\.net([^<]*)<\/loc>/g,
  ),
]
  .map((m) => decodeURI(m[1] ?? '/'))
  .filter((url) => !NOT_CONTENT.test(url));

type Doc = ReturnType<typeof parseHTML>['document'];
type Root = NonNullable<ReturnType<Doc['querySelector']>>;

/** Plugin widgets differ in markup: count them, then remove them so text and links compare. */
const WIDGETS = {
  live: {
    collapses: 'a.bg-showmore-plg-link',
    audio: '.compact_audio_player_wrapper',
    noise: 'input, script, style, .sharedaddy, .jp-relatedposts',
  },
  ours: {
    collapses: '.collapse-toggle-btn',
    audio: '.inline-audio-btn',
    noise: 'script, style, .heading-link',
  },
};

/** Colour of a text run: inline style, WordPress palette class, or this site's mark classes. */
function highlightKind(el: Root): string | null {
  const style = (el.getAttribute('style') ?? '').toLowerCase().replace(/\s/g, '');
  const cls = el.getAttribute('class') ?? '';
  const color = /(?:^|;)color:(#[0-9a-f]{3,6})/.exec(style)?.[1];
  if (color && ['#ff6600', '#ff7304', '#ff6a02', '#f5ab09'].includes(color)) return 'orange';
  if (cls.includes('has-luminous-vivid-orange-color') || cls.includes('mark-highlight')) {
    return 'orange';
  }
  if (cls.includes('mark-muted')) return 'gray';
  if (cls.includes('mark-silent')) return 'silent';
  if (color === '#c3c3c3') return 'gray';
  if (color === '#d1cfcf') return 'silent';
  return null;
}

function metrics(root: Root, side: keyof typeof WIDGETS) {
  const count = (selector: string) => root.querySelectorAll(selector).length;
  const widgets = WIDGETS[side];
  const collapses = count(widgets.collapses);
  const audio = count(widgets.audio);
  for (const el of root.querySelectorAll(
    `${widgets.collapses}, ${widgets.audio}, ${widgets.noise}`,
  )) {
    el.remove();
  }
  // Block boundaries and line breaks separate words visually even when the HTML has no
  // whitespace there (the build output is compressed), so they count as spaces.
  for (const el of root.querySelectorAll(
    'p, li, ul, ol, h1, h2, h3, h4, h5, h6, table, tr, td, th, div, blockquote, br',
  )) {
    el.before(' ');
    el.after(' ');
  }
  const highlights: Record<string, number> = {};
  for (const el of root.querySelectorAll('span, mark')) {
    const kind = highlightKind(el);
    if (kind) highlights[kind] = (highlights[kind] ?? 0) + 1;
  }
  return {
    text: (root.textContent ?? '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim(),
    collapses,
    audio,
    links: count('a[href]'),
    // Not the video posters: the new site shows a picture until a video is played, where WordPress
    // embedded the player at once.
    images: [...root.querySelectorAll('img')].filter(
      (img) => !img.closest('picture')?.parentElement?.querySelector('[data-video-id]'),
    ).length,
    headings: count('h1, h2, h3, h4, h5, h6'),
    listItems: count('li'),
    tables: count('table'),
    ...highlights,
  };
}

function textDifference(live: string, ours: string): string | null {
  if (live === ours) return null;
  const [x, y] = [plainTypography(live), plainTypography(ours)];
  if (x === y) return 'text: typography only (’ ” – ׳ ״)';
  // Spacing that differs, but no words joined or split.
  if (x.replace(/\s+/g, ' ') === y.replace(/\s+/g, ' ')) return 'text: whitespace only';
  let i = 0;
  while (i < x.length && x[i] === y[i]) i++;
  return `TEXT differs at ${i}: live "…${x.slice(i, i + 50)}" vs ours "…${y.slice(i, i + 50)}"`;
}

async function livePage(url: string): Promise<string> {
  mkdirSync(CACHE, { recursive: true });
  const file = `${CACHE}/${encodeURIComponent(url)}.html`;
  if (!refresh && existsSync(file)) return readFileSync(file, 'utf8');
  const res = await fetch(LIVE + encodeURI(url));
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const html = await res.text();
  writeFileSync(file, html);
  return html;
}

const rows: string[] = [];
let differing = 0;
for (const url of pageUrls) {
  if (NEW_HERE.has(url)) {
    rows.push(`| ${url} | new: not published on WordPress |`);
    continue;
  }
  const live = parseHTML(await livePage(url)).document.querySelector('.entry-content');
  const ours = parseHTML(
    readFileSync(`dist/client${url}index.html`, 'utf8'),
  ).document.querySelector('.wp-content-rendered');
  if (!live || !ours) {
    rows.push(`| ${url} | missing content container (live: ${!!live}, ours: ${!!ours}) |`);
    differing++;
    continue;
  }
  const a: Record<string, string | number> = metrics(live, 'live');
  const b: Record<string, string | number> = metrics(ours, 'ours');
  const diffs = [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .filter((k) => k !== 'text' && a[k] !== b[k])
    .map((k) => `${k} ${a[k] ?? 0}→${b[k] ?? 0}`);
  const text = textDifference(String(a['text']), String(b['text']));
  if (text) diffs.push(text);
  // Typography and whitespace differences are deliberate (Hebrew geresh and gershayim): reported,
  // not counted; so are pages changed on purpose, with their reason.
  const reason = CHANGED_ON_PURPOSE[url];
  const real = diffs.some((diff) => !diff.startsWith('text: '));
  if (real && !reason) differing++;
  const found = diffs.length === 0 ? 'same' : diffs.join('; ');
  rows.push(`| ${url} | ${reason ? `changed on purpose (${reason}): ${found}` : found} |`);
}

// A key that matches no page (a typo, a page renamed) would silently exempt nothing.
const stale = Object.keys(CHANGED_ON_PURPOSE).filter((url) => !pageUrls.includes(url));
if (stale.length > 0) {
  console.warn(`CHANGED_ON_PURPOSE lists pages not in the build: ${stale.join(', ')}`);
  differing += stale.length;
}
// Not counted, but read: an unintended change on one of these pages shows only here.
const onPurpose = rows.filter((row) => row.includes('changed on purpose ('));
console.log(
  `\nChanged on purpose (${onPurpose.length}): check that each shows only its reason.\n${onPurpose.join('\n')}\n`,
);

const report = `# Live vs new: ${pageUrls.length} pages, ${differing} differ\n\n| Page | Result |\n| --- | --- |\n${rows.join('\n')}\n`;
writeFileSync('.migration/compare-report.md', report);
console.log(report);
process.exitCode = differing > 0 ? 1 : 0;
