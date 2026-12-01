import { describe, expect, it, vi } from 'vitest';
import { fetchPicture, googlePicture, MAX_PICTURE_BYTES, smallPicture } from './account-picture';

const GOOGLE = 'https://lh3.googleusercontent.com/a/ACg8ocK=s96-c';

describe('googlePicture', () => {
  it("keeps only a Google picture's address", () => {
    expect(googlePicture(GOOGLE)).toBe(GOOGLE);
    expect(googlePicture('https://example.com/me.jpg')).toBeNull();
    expect(googlePicture('https://googleusercontent.com.example.com/a')).toBeNull();
    expect(googlePicture('http://lh3.googleusercontent.com/a')).toBeNull();
    expect(googlePicture(null)).toBeNull();
  });
});

describe('smallPicture', () => {
  it('asks Google for a 64-pixel copy, whatever size the address named', () => {
    expect(smallPicture(GOOGLE)).toBe('https://lh3.googleusercontent.com/a/ACg8ocK=s64-c');
    expect(smallPicture('https://lh3.googleusercontent.com/a/x')).toBe(
      'https://lh3.googleusercontent.com/a/x=s64-c',
    );
  });
});

const answer = (body: BodyInit, type: string, status = 200) =>
  vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response(body, { status, headers: { 'content-type': type } }));

describe('fetchPicture', () => {
  it('returns a small image from Google', async () => {
    const fetchFn = answer(new Uint8Array([1, 2, 3]), 'image/jpeg');
    const picture = await fetchPicture(GOOGLE, fetchFn);
    expect(picture?.type).toBe('image/jpeg');
    expect(picture?.bytes.byteLength).toBe(3);
    // Workers accept only 'follow' or 'manual'.
    expect(fetchFn).toHaveBeenCalledWith(
      expect.stringMatching(/=s64-c$/),
      expect.objectContaining({ redirect: 'manual' }),
    );
  });

  it('refuses anything else: not Google, not an image, too large, an error', async () => {
    const image = answer(new Uint8Array([1]), 'image/png');
    expect(await fetchPicture('https://example.com/me.jpg', image)).toBeNull();
    expect(image).not.toHaveBeenCalled();
    expect(await fetchPicture(GOOGLE, answer('<svg/>', 'image/svg+xml'))).toBeNull();
    expect(
      await fetchPicture(GOOGLE, answer(new Uint8Array(MAX_PICTURE_BYTES + 1), 'image/jpeg')),
    ).toBeNull();
    expect(await fetchPicture(GOOGLE, answer('', 'image/jpeg', 404))).toBeNull();
    expect(await fetchPicture(GOOGLE, answer('', 'image/jpeg', 302))).toBeNull();
    expect(
      await fetchPicture(GOOGLE, vi.fn<typeof fetch>().mockRejectedValue(new Error())),
    ).toBeNull();
  });
});
