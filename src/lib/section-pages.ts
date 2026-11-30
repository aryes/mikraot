/**
 * The line under a page's title on its section's page (SectionPages.astro): its SEO description
 * without the leading "title:" most descriptions start with, since the title is shown just above.
 * The part before the first ": " is dropped when it reads as a name (none of . ; ! ? – before it, at most
 * 60 characters), whatever its words: they often differ from the menu's title ("רשימת טעמי
 * המקרא:" for "רשימת הטעמים").
 */
export function withoutTitle(description: string): string {
  const at = description.indexOf(': ');
  if (at <= 0 || at > 60) return description;
  const before = description.slice(0, at);
  return /[.;!?–]/.test(before) ? description : description.slice(at + 2).trim();
}
