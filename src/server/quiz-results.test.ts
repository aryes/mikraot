import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { roundStats } from '../lib/quiz-stats';
import {
  DAILY_ROUNDS,
  forgetOldRounds,
  MAX_ROUNDS,
  parseUpload,
  syncResults,
  type ResultsDb,
  type Round,
  type Upload,
} from './quiz-results';

const migration = (file: string) => readFileSync(`migrations/${file}`, 'utf8');

/** D1's interface over SQLite in memory, with the site's tables; `before` runs before 0008. */
function database(before = ''): ResultsDb {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  sqlite.exec(migration('0006_accounts.sql'));
  sqlite.exec(migration('0007_quiz_progress.sql'));
  for (const id of ['u', 'v']) {
    sqlite.exec(
      `INSERT INTO "user" VALUES ('${id}', '', '${id}@example.com', 1, NULL, 'now', 'now')`,
    );
  }
  sqlite.exec(before);
  sqlite.exec(migration('0008_quiz_totals.sql'));
  const statement = (query: string, values: unknown[] = []) => ({
    bind: (...more: unknown[]) => statement(query, [...values, ...more]),
    // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- test double mirrors D1
    all: <T>() =>
      Promise.resolve({
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- test double mirrors D1
        results: sqlite.prepare(query).all(...(values as string[])) as T[],
      }),
  });
  return {
    prepare: (query) => statement(query),
    // In order, as D1 runs a batch.
    batch: async (statements) => {
      for (const s of statements) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- one after another, as D1 does
        await s.all();
      }
      return [];
    },
  };
}

const NOW = new Date('2026-12-02T10:00:00Z');
let made = 0;
/** A finished round of the trope quiz with no time limit: `right` of its answers right. */
const round = (right: number, size = 10, quiz = 'trope-quiz'): Round => ({
  id: String(made++).padStart(22, 'r'),
  quiz,
  limit: 'none',
  answers: Array.from({ length: size }, (_, i) => ({
    answer: i % 2 === 0 ? 'tipcha' : 'munach',
    correct: i < right,
  })),
});
const upload = (rounds: Round[], reset: string[] = []): Upload => ({ rounds, reset, refused: [] });

describe('parseUpload', () => {
  it("keeps only the site's quizzes, and refuses rounds that can't be", () => {
    const good = round(7);
    expect(parseUpload({ rounds: [good], reset: ['niqqud-quiz', 'other', 'niqqud-quiz'] })).toEqual(
      { rounds: [good], reset: ['niqqud-quiz'], refused: [] },
    );
    // An earlier version's request: no rounds, so only read.
    expect(parseUpload({ device: 'x', quizzes: {} })).toEqual({
      rounds: [],
      reset: [],
      refused: [],
    });
    const bad = [
      { ...good, id: 'short' },
      { ...good, id: 'b'.repeat(22), quiz: 'other' },
      { ...good, id: 'c'.repeat(22), limit: '15' },
      { ...good, id: 'd'.repeat(22), answers: [] },
      { ...good, id: 'e'.repeat(22), answers: [{ answer: 'tipcha', correct: 'yes' }] },
      { ...round(1, 11), id: 'f'.repeat(22) },
    ];
    // The others in the request still count.
    expect(parseUpload({ rounds: [...bad, good] })).toEqual({
      rounds: [good],
      reset: [],
      refused: bad.map((value) => value.id),
    });
    expect(parseUpload({ rounds: Array.from({ length: 11 }, () => good) })).toEqual({
      error: 'Bad rounds',
    });
  });
});

describe('syncResults', () => {
  it('adds each round to the sums, the better best, and the answers asked and missed', async () => {
    const db = database();
    await syncResults(db, 'u', upload([round(7)]), NOW);
    const answer = await syncResults(db, 'u', upload([round(9), round(4, 10, 'niqqud-quiz')]), NOW);
    expect(answer.quizzes['trope-quiz']).toEqual({
      rounds: 2,
      asked: 20,
      right: 16,
      best: 9,
      answers: { tipcha: { asked: 10, missed: 1 }, munach: { asked: 10, missed: 3 } },
      byLimit: { none: { rounds: 2, asked: 20, right: 16, best: 9 } },
    });
    expect(answer.quizzes['niqqud-quiz']?.rounds).toBe(1);
    // Another account's are its own.
    expect((await syncResults(db, 'v', upload([]), NOW)).quizzes).toEqual({});
  });

  it('counts a round sent again once, in the same request or a later one', async () => {
    const db = database();
    const once = round(7);
    await syncResults(db, 'u', upload([once, once]), NOW);
    const again = await syncResults(db, 'u', upload([once]), NOW);
    expect(again.quizzes['trope-quiz']?.rounds).toBe(1);
    expect(again.counted).toEqual([once.id]);
  });

  it('counts at most DAILY_ROUNDS rounds a day per account; the rest wait', async () => {
    const db = database();
    for (let i = 0; i < DAILY_ROUNDS / MAX_ROUNDS; i++) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- one request after another
      await syncResults(db, 'u', upload(Array.from({ length: MAX_ROUNDS }, () => round(5))), NOW);
    }
    const over = await syncResults(db, 'u', upload([round(5)]), NOW);
    expect(over.counted).toEqual([]);
    expect(over.quizzes['trope-quiz']?.rounds).toBe(DAILY_ROUNDS);
    // A day later, it counts.
    const later = new Date(NOW.getTime() + 25 * 60 * 60 * 1000);
    expect((await syncResults(db, 'u', upload([round(5)]), later)).counted).toHaveLength(1);
  });

  it('names refused rounds as done, so the browser stops sending them', async () => {
    const db = database();
    const answer = await syncResults(db, 'u', { ...upload([round(7)]), refused: ['x'] }, NOW);
    expect(answer.counted).toHaveLength(2);
    expect(answer.counted).toContain('x');
  });

  it('clears a reset quiz before the rounds sent with it', async () => {
    const db = database();
    await syncResults(db, 'u', upload([round(7), round(3, 10, 'niqqud-quiz')]), NOW);
    const answer = await syncResults(db, 'u', upload([round(5)], ['trope-quiz']), NOW);
    expect(answer.quizzes['trope-quiz']).toEqual(roundStats(round(5).answers, 'none'));
    expect(answer.quizzes['niqqud-quiz']?.rounds).toBe(1);
  });

  it("forgets round ids after 30 days, not the rounds' results", async () => {
    const db = database();
    const old = round(7);
    await syncResults(db, 'u', upload([old]), new Date('2026-10-01T00:00:00Z'));
    await syncResults(db, 'u', upload([round(8)]), NOW);
    await forgetOldRounds(db, NOW);
    const { results } = await db.prepare('SELECT id FROM quiz_rounds').all<{ id: string }>();
    expect(results).toHaveLength(1);
    expect((await syncResults(db, 'u', upload([]), NOW)).quizzes['trope-quiz']?.rounds).toBe(2);
  });
});

/** A browser's row of 0007, its results with a 5-second limit. */
const oldRow = (device: string, rounds: number, best: number) => {
  const tally = { rounds, asked: rounds * 10, right: rounds * 7, best };
  const stats = {
    ...tally,
    answers: { tipcha: { asked: 4, missed: 1 } },
    byLimit: { 5: tally },
  };
  return `INSERT INTO quiz_progress VALUES ('u', 'trope-quiz', '${device}', '${JSON.stringify(stats)}', 'now');`;
};

describe('migration 0008', () => {
  it("adds up each browser's row of 0007 into the account's sums", async () => {
    // A row from before the results were by time limit (2026-11-15) adds nothing to them.
    const db = database(
      oldRow('a', 2, 8) +
        oldRow('b', 3, 9) +
        `INSERT INTO quiz_progress VALUES ('u', 'trope-quiz', 'c', '{"rounds":4}', 'now');`,
    );
    expect((await syncResults(db, 'u', upload([]), NOW)).quizzes['trope-quiz']).toEqual({
      rounds: 5,
      asked: 50,
      right: 35,
      best: 9,
      answers: { tipcha: { asked: 8, missed: 2 } },
      byLimit: { '5': { rounds: 5, asked: 50, right: 35, best: 9 } },
    });
  });
});
