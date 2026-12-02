// Loads Pagefind's search module on demand (used by src/scripts/search.ts). Kept as a plain file:
// bundled scripts wrap import() in a Vite preload helper that breaks at runtime, and an inline
// script would need its own Content-Security-Policy hash.
// `fresh`: a new copy, for a page open since before a deploy (src/scripts/search.ts); the browser
// keeps one module per address, so it gets one of its own (Pagefind finds its files from the
// address's path, whatever follows it).
window.loadPagefind = (fresh) =>
  import(fresh ? `/pagefind/pagefind.js?fresh=${Date.now()}` : '/pagefind/pagefind.js');
