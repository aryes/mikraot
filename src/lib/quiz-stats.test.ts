import { describe, expect, it } from 'vitest';
import { addStats, emptyStats, hardest, readStats, roundStats } from './quiz-stats';

/** The answers a quiz knows: all but one dropped since the stats were saved. */
const known = (id: string) => id !== 'gone';

/** A round of one answer, asked `times` times, always right or always wrong. */
const round = (id: string, correct: boolean, times: number) =>
  roundStats(
    Array.from({ length: times }, () => ({ answer: id, correct })),
    'none',
  );

describe('quiz stats', () => {
  it('count a finished round: its answers, misses by answer, and its score as the best', () => {
    const answers = [
      { answer: 'מונח', correct: true },
      { answer: 'מהפך', correct: false },
      { answer: 'מונח', correct: false },
    ];
    expect(roundStats(answers, '10')).toEqual({
      rounds: 1,
      asked: 3,
      right: 1,
      best: 1,
      answers: { מונח: { asked: 2, missed: 1 }, מהפך: { asked: 1, missed: 1 } },
      byLimit: { '10': { rounds: 1, asked: 3, right: 1, best: 1 } },
    });
  });

  it('name the answers missed most, once asked often enough', () => {
    const stats = [
      round('מונח', false, 2), // asked twice only: not yet
      round('מהפך', false, 3),
      round('פשטא', true, 3),
      round('פשטא', false, 1),
      round('קדמא', true, 5),
    ].reduce(addStats, emptyStats());
    expect(hardest(stats)).toEqual(['מהפך', 'פשטא']);
  });

  it('read back only what they wrote, for answers the quiz knows, as counts that can be', () => {
    expect(readStats(null, known)).toEqual(emptyStats());
    const saved = {
      rounds: -1,
      asked: 2,
      right: 5,
      answers: { x: { asked: 2, missed: 'a' }, y: { asked: 1, missed: 4 }, gone: { asked: 9 } },
      // A limit no longer offered is dropped.
      byLimit: { '5': { rounds: 1, asked: 3, right: 4, best: 2 }, '15': { rounds: 1 } },
    };
    expect(readStats(saved, known)).toEqual({
      ...emptyStats(),
      asked: 2,
      right: 2,
      answers: { x: { asked: 2, missed: 0 }, y: { asked: 1, missed: 1 } },
      byLimit: { '5': { rounds: 1, asked: 3, right: 3, best: 2 } },
    });
  });
});

describe('addStats', () => {
  it('adds two results: counts summed, the better best', () => {
    const a = roundStats([{ answer: 'x', correct: true }], 'none');
    const b = roundStats(
      [
        { answer: 'x', correct: false },
        { answer: 'y', correct: true },
        { answer: 'y', correct: true },
      ],
      '5',
    );
    expect(addStats(a, b)).toEqual({
      rounds: 2,
      asked: 4,
      right: 3,
      best: 2,
      answers: { x: { asked: 2, missed: 1 }, y: { asked: 2, missed: 0 } },
      byLimit: {
        none: { rounds: 1, asked: 1, right: 1, best: 1 },
        '5': { rounds: 1, asked: 3, right: 2, best: 2 },
      },
    });
    expect(addStats(a, emptyStats())).toEqual(a);
  });
});
