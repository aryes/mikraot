/**
 * The account's picture on the header's badge (Arye, 2026-12-01): a Google account's profile
 * picture. The account keeps only its address (src/server/auth.ts), and only one of Google's; the
 * account page asks for it whenever it opens signed in, as each sign-in does
 * (src/pages/api/account-picture.ts), through this server,
 * so the learner's browser never contacts Google, and keeps a small copy (src/lib/account.ts)
 * that every page shows without asking anyone.
 */

/** Where Google serves profile pictures. */
const GOOGLE_PICTURES = /^https:\/\/[a-z0-9-]+\.googleusercontent\.com\//;
/** The size asked for: the badge is 20 CSS pixels, 64 is sharp at three device pixels to one. */
const SIZE = 64;
/** More than a 64-pixel picture ever needs: anything larger isn't kept. */
export const MAX_PICTURE_BYTES = 30_000;
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

/** A picture address the account may keep: one of Google's, or none. */
export function googlePicture(image: unknown): string | null {
  return typeof image === 'string' && image.length <= 2_000 && GOOGLE_PICTURES.test(image)
    ? image
    : null;
}

/**
 * The address for a small copy: Google's picture addresses end with their size ("=s96-c");
 * one without gets it added.
 */
export function smallPicture(address: string): string {
  const size = `=s${String(SIZE)}-c`;
  return /=s\d+(-c)?$/.test(address) ? address.replace(/=s\d+(-c)?$/, size) : `${address}${size}`;
}

export interface Picture {
  bytes: ArrayBuffer;
  type: string;
}

/** The small picture from Google, or null if it can't be had (or isn't a small image). */
export async function fetchPicture(
  address: string,
  fetchFn: typeof fetch = fetch,
): Promise<Picture | null> {
  const kept = googlePicture(address);
  if (!kept) return null;
  try {
    const res = await fetchFn(smallPicture(kept), {
      signal: AbortSignal.timeout(5_000),
      // Workers have no 'error'; a redirect isn't ok, so it is refused below.
      redirect: 'manual',
    });
    const type = res.headers.get('content-type')?.split(';')[0]?.trim() ?? '';
    if (!res.ok || !TYPES.has(type)) return null;
    const bytes = await res.arrayBuffer();
    return bytes.byteLength > 0 && bytes.byteLength <= MAX_PICTURE_BYTES ? { bytes, type } : null;
  } catch {
    return null;
  }
}
