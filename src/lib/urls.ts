import { SWITCHABLE, TRADITIONS, shortName, trope } from './tropes';

/**
 * The page's path, without leading or trailing slash ('' for the front page). Pages nest under
 * their parents, like WordPress hierarchical permalinks.
 */
export function pagePath(
  slug: string,
  parentOf: (slug: string) => string | undefined,
  frontPage: string,
): string {
  if (slug === frontPage) return '';
  const segments = [slug];
  const seen = new Set(segments);
  for (let parent = parentOf(slug); parent && !seen.has(parent); parent = parentOf(parent)) {
    segments.unshift(parent);
    seen.add(parent);
  }
  return segments.join('/');
}

/** Site-relative URL for a path from `pagePath`: `/` or `/a/b/`. */
export function urlForPath(path: string): string {
  return path ? `/${path}/` : '/';
}

/**
 * A trope tag's name in plain text: the tradition it names, or else the default one (excerpts go
 * into feeds and lists as text, where the reader's choice can't apply).
 */
function tropeTagText(tag: string): string | undefined {
  const name = /\bname="([^"]+)"/.exec(tag)?.[1];
  if (name === undefined) return undefined;
  const asked = /\bnusach="([^"]+)"/.exec(tag)?.[1];
  const nusach = TRADITIONS.find((tradition) => tradition === asked);
  // As TropeName.astro: a named tradition's full name, the default's without its alternative.
  return nusach ? trope(name)[nusach] : shortName(trope(name)[SWITCHABLE[0]]);
}

/**
 * Plain-text start of a Markdoc body, like WordPress's excerpts: the first `words` words and " …".
 */
export function excerptOf(markdoc: string, words: number): string {
  const text = markdoc
    .replace(/\{%\s*trope\s[\s\S]*?%\}/g, (tag) => tropeTagText(tag) ?? ' ')
    .replace(/\{%[\s\S]*?%\}/g, ' ') // other tags
    .replace(/^\s*(?:[-+*]|\d+\.)\s+/gm, '') // list markers
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1') // links and images: keep the text
    .replace(/[*_~`#>|]/g, '')
    .replace(/\\(.)/g, '$1')
    .replace(/&nbsp;/g, ' ')
    // Excerpts go into the feeds and the front page as text: email addresses stay hidden from bots
    // there too (src/lib/email-obfuscation.ts).
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[כתובת אימייל]')
    .split(/\s+/)
    .filter(Boolean);
  return text.length > words ? `${text.slice(0, words).join(' ')} …` : text.join(' ');
}

/** The privacy policy (src/content/pages/privacy-policy.mdoc), linked from the forms. */
export const PRIVACY_POLICY_URL = '/privacy-policy/';
/** Signing in, and the account (src/pages/account.astro). */
export const ACCOUNT_URL = '/account/';
/** Leaving the newsletter (src/pages/newsletter/unsubscribe.astro), with a signed token. */
export const UNSUBSCRIBE_PATH = '/newsletter/unsubscribe/';
