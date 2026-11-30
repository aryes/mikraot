import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { withoutTitle } from './section-pages';

describe('withoutTitle', () => {
  it('drops a leading name, short or long', () => {
    expect(withoutTitle('מתג: קו קטן תחת האות.')).toBe('קו קטן תחת האות.');
    expect(withoutTitle('תנועות, עיצורים וניקוד: מה ההבדל.')).toBe('מה ההבדל.');
    expect(withoutTitle('קריאות מוקלטות בנוסח בבלי/עירקי: הקלטות של קריאת תנ״ך.')).toBe(
      'הקלטות של קריאת תנ״ך.',
    );
  });

  it('keeps a description without one', () => {
    expect(withoutTitle('איך הוגים כל אות.')).toBe('איך הוגים כל אות.');
    expect(withoutTitle('כך. ולמה: כך.')).toBe('כך. ולמה: כך.');
  });

  // A page's description that starts with a name has it short enough to be dropped.
  it('drops the name from every page that has one', () => {
    const dir = new URL('../content/pages/', import.meta.url);
    for (const file of readdirSync(dir)) {
      const description = /^ {2}description: "?(.*?)"?$/m.exec(
        readFileSync(new URL(file, dir), 'utf8'),
      )?.[1];
      const at = description?.indexOf(': ') ?? -1;
      if (!description || at < 0 || /[.;!?–]/.test(description.slice(0, at))) continue;
      expect(withoutTitle(description), file).not.toBe(description);
    }
  });
});
