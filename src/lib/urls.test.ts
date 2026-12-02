import { describe, expect, it } from 'vitest';
import { excerptOf, pagePath, urlForPath } from './urls';

describe('pagePath', () => {
  const parents: Record<string, string | undefined> = { 'נוסח-אשכנז': 'טעמים', a: 'b', b: 'a' };
  const parentOf = (slug: string) => parents[slug];

  it('gives the front page an empty path', () => {
    expect(pagePath('מקראות', parentOf, 'מקראות')).toBe('');
  });

  it('nests pages under their parents like WordPress hierarchical permalinks', () => {
    expect(pagePath('נוסח-אשכנז', parentOf, 'מקראות')).toBe('טעמים/נוסח-אשכנז');
    expect(pagePath('about', parentOf, 'מקראות')).toBe('about');
  });

  it('survives a parent cycle', () => {
    expect(pagePath('a', parentOf, 'מקראות')).toBe('b/a');
  });
});

describe('urlForPath', () => {
  it('adds slashes like WordPress', () => {
    expect(urlForPath('')).toBe('/');
    expect(urlForPath('a/b')).toBe('/a/b/');
  });
});

describe('excerptOf', () => {
  it('hides email addresses, which would reach the feeds as text', () => {
    expect(
      excerptOf('כתבו [admin@mikraot.net](mailto:admin@mikraot.net) או a.b+c@x.co.il', 9),
    ).toBe('כתבו [כתובת אימייל] או [כתובת אימייל]');
  });

  it('takes the first words of the text, without Markdoc syntax', () => {
    const body =
      'בשמחה {% highlight %}**ובהתרגשות**{% /highlight %} אני [מציג](/x/) את&nbsp;מקראות {% audio src="/a.mp3" /%} \\[1\\] ועוד';
    expect(excerptOf(body, 6)).toBe('בשמחה ובהתרגשות אני מציג את מקראות …');
    expect(excerptOf(body, 50)).toBe('בשמחה ובהתרגשות אני מציג את מקראות [1] ועוד');
  });

  it("keeps trope names (the tag's tradition, or the default) and drops list markers", () => {
    const body =
      'הטעם {% trope name="טפחא" nusach="ashkenazi" link=true /%} נקרא {% trope name="טפחא" nusach="sephardi" /%}, וגם {% trope name="מונח" /%}.\n\n- אחד\n1. שניים';
    expect(excerptOf(body, 50)).toBe('הטעם טִפְּחָ֖א נקרא טַרְחָ֖א, וגם מֻנַּ֣ח. אחד שניים');
  });
});
