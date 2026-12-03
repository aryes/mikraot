import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import menu from '../data/menu.json';
import tropes from '../data/tropes.json';
import type { MenuEntry } from '../types';
import { withoutTitle } from './section-pages';
import { plainName } from './tropes';

const pagesDir = new URL('../content/pages/', import.meta.url);
/** Each page's SEO description, by file. */
const descriptions = readdirSync(pagesDir).flatMap((file) => {
  const found = /^ {2}description: "?(.*?)"?$/m.exec(readFileSync(new URL(file, pagesDir), 'utf8'));
  return found?.[1] ? [{ file, description: found[1] }] : [];
});
/** The lines of the menu's groups without a page (SectionPages.astro shows them as they are). */
const groupLines = (entries: readonly MenuEntry[]): { file: string; description: string }[] =>
  entries.flatMap((entry) => [
    ...(entry.description
      ? [{ file: `menu.json: ${entry.title}`, description: entry.description }]
      : []),
    ...groupLines(entry.children ?? []),
  ]);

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
    for (const { file, description } of descriptions) {
      const at = description.indexOf(': ');
      if (at < 0 || /[.;!?–]/.test(description.slice(0, at))) continue;
      expect(withoutTitle(description), file).not.toBe(description);
    }
  });
});

// The lines are plain text, which the header's נוסח switch can't change (Arye, 2026-11-30): every
// page's description (each is a line on its section's page, or may become one) and every menu
// group's line names only tropes whose name is the same in both traditions the switch offers. Not checked: מתג and סגול, also
// niqqud, which is what the descriptions that name them mean, and פסיק, a word on its own (המפסיק);
// their other names (מעמיד, סגולתא, פסק) are.
describe('section page lines', () => {
  /** The names written in plain text: the table's (pointed, spelled short) and full spellings. */
  const FULL_SPELLINGS: Readonly<Record<string, readonly string[]>> = {
    מונח: ['מונח'],
    'מונח-לגרמיה': ['מונח לגרמיה'],
    גרשיים: ['גרשיים'],
  };
  const NOT_CHECKED = new Set(['מתג', 'סגול', 'פסיק']);
  const changing = Object.entries(tropes).flatMap(([id, { ashkenazi, sephardi }]) => {
    const names = [plainName(ashkenazi), plainName(sephardi)];
    return names[0] === names[1]
      ? []
      : names.concat(FULL_SPELLINGS[id] ?? []).filter((name) => !NOT_CHECKED.has(name));
  });

  it('name no trope whose name the נוסח switch changes', () => {
    // As the section page shows them: a page's description less its name, a group's line whole.
    const lines = [
      ...descriptions.map(({ file, description }) => ({ file, line: withoutTitle(description) })),
      ...groupLines(menu.items).map(({ file, description }) => ({ file, line: description })),
    ];
    for (const { file, line: shown } of lines) {
      const line = shown.replaceAll('־', ' ').replace(/[֑-ׇ]/gu, '');
      for (const name of changing) {
        // With the letters a word may start with (בטפחא, והאתנחתא).
        const named = new RegExp(`(^|[^א-ת])[ובכלמשה]{0,3}${name}($|[^א-ת])`);
        expect(line, `${file}: ${name}`).not.toMatch(named);
      }
    }
  });
});
