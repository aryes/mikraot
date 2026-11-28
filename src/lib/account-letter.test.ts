import { describe, expect, it } from 'vitest';
import { accountLetter, badgeLetter } from './account-letter';

describe('badgeLetter', () => {
  it('takes the first letter, without vowel marks or accents', () => {
    expect(badgeLetter('שָׂרָה')).toBe('ש');
    expect(badgeLetter('  אריה')).toBe('א');
    expect(badgeLetter('ךלום')).toBe('ך');
    expect(badgeLetter('Élodie')).toBe('E');
    expect(badgeLetter('arye')).toBe('A');
    expect(badgeLetter('محمد')).toBe('م');
    expect(badgeLetter('\u200Fאריה')).toBe('א');
  });

  it('gives null for what the site’s fonts may not draw, or for no letter', () => {
    expect(badgeLetter('')).toBeNull();
    expect(badgeLetter('   ')).toBeNull();
    expect(badgeLetter('1')).toBeNull();
    expect(badgeLetter('_dan')).toBeNull();
    expect(badgeLetter('😀')).toBeNull();
    expect(badgeLetter('Иван')).toBeNull();
    expect(badgeLetter('Ωμέγα')).toBeNull();
    expect(badgeLetter('\u0640')).toBeNull();
  });
});

describe('accountLetter', () => {
  it("is the name's letter, or the email's when there is no name", () => {
    expect(accountLetter({ email: 'zeev@example.com', name: 'אריה' })).toBe('א');
    expect(accountLetter({ email: 'zeev@example.com', name: ' ' })).toBe('Z');
    expect(accountLetter({ email: '7@example.com', name: '' })).toBeNull();
  });

  it("doesn't fall back to the email when the name has no letter to show", () => {
    expect(accountLetter({ email: 'zeev@example.com', name: 'Иван' })).toBeNull();
  });
});
