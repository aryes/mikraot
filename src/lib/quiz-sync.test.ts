import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SIGNED_IN_KEY } from './account-badge.mjs';
import {
  clearResults,
  forgetAccountResults,
  recordRound,
  resultsFailed,
  resultsOf,
  syncResults,
} from './quiz-sync';

/** The browser's storage, as quiz-sync.ts uses it. */
function memoryStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

const QUIZ = 'trope-quiz';
const any = () => true;
const ROUND = [
  { answer: 'tipcha', correct: true },
  { answer: 'munach', correct: false },
];
const outbox = (): { id: string; quiz: string }[] =>
  JSON.parse(localStorage.getItem('quiz-outbox') ?? '[]');
/** What the account answers: these results of the trope quiz, and every round sent counted. */
function account(rounds: number) {
  const sent: { rounds: unknown[]; reset: string[] }[] = [];
  vi.stubGlobal('fetch', (_: string, init: { body: string }) => {
    const body = JSON.parse(init.body);
    sent.push(body);
    const counted = body.rounds.map((round: { id: string }) => round.id);
    return Promise.resolve(
      new Response(JSON.stringify({ quizzes: { [QUIZ]: { rounds, asked: rounds } }, counted })),
    );
  });
  return sent;
}

describe('quiz results', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    vi.stubGlobal('document', new EventTarget());
    forgetAccountResults();
  });
  afterEach(() => void vi.unstubAllGlobals());

  it('signed out, adds a finished round to the browser, sending nothing', () => {
    const sent = account(0);
    recordRound(QUIZ, ROUND, 'none');
    recordRound(QUIZ, ROUND, 'none');
    expect(resultsOf(QUIZ, any)?.byLimit).toEqual({
      none: { rounds: 2, asked: 4, right: 2, best: 1 },
    });
    expect(sent).toEqual([]);
  });

  it('signed in, sends a finished round and keeps nothing of it once counted', async () => {
    localStorage.setItem(SIGNED_IN_KEY, 'A');
    // Before the account's results arrive: nothing to show yet.
    expect(resultsOf(QUIZ, any)).toBeNull();
    const sent = account(3);
    recordRound(QUIZ, ROUND, 'none');
    await syncResults();
    // Sent as it ends (and once more for the call made meanwhile, with nothing left to send).
    expect(sent[0]).toEqual({
      rounds: [expect.objectContaining({ quiz: QUIZ, answers: ROUND })],
      reset: [],
    });
    expect(outbox()).toEqual([]);
    expect(resultsOf(QUIZ, any)?.rounds).toBe(3);
    // Nor in the browser's own results.
    expect(localStorage.getItem(`${QUIZ}-stats`)).toBeNull();
  });

  it('keeps a round the account has not confirmed, shown with its results, and sends it later', async () => {
    localStorage.setItem(SIGNED_IN_KEY, 'A');
    account(3);
    await syncResults();
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    recordRound(QUIZ, ROUND, 'none');
    await syncResults();
    expect(outbox()).toHaveLength(1);
    expect(resultsOf(QUIZ, any)?.rounds).toBe(4);
    const sent = account(4);
    await syncResults();
    expect(sent).toHaveLength(1);
    expect(outbox()).toEqual([]);
  });

  it("says so when the account's results can't be had", async () => {
    localStorage.setItem(SIGNED_IN_KEY, 'A');
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('', { status: 503 })));
    await syncResults();
    expect(resultsFailed()).toBe(true);
    expect(resultsOf(QUIZ, any)).toBeNull();
  });

  it("drops rounds the account refuses, so they don't hold up the rest", async () => {
    localStorage.setItem(SIGNED_IN_KEY, 'A');
    localStorage.setItem(
      'quiz-outbox',
      JSON.stringify([{ id: 'x', quiz: QUIZ, limit: 'none', answers: [] }]),
    );
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('', { status: 400 })));
    await syncResults();
    expect(outbox()).toEqual([]);
  });

  it("clears a quiz's rounds waiting, and sends the reset", async () => {
    localStorage.setItem(SIGNED_IN_KEY, 'A');
    account(3);
    await syncResults();
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    recordRound(QUIZ, ROUND, 'none');
    recordRound('niqqud-quiz', ROUND, 'none');
    clearResults(QUIZ);
    await syncResults();
    expect(outbox().map((round) => round.quiz)).toEqual(['niqqud-quiz']);
    expect(resultsOf(QUIZ, any)?.rounds).toBe(0);
    const sent = account(0);
    await syncResults();
    expect(sent).toEqual([
      { rounds: [expect.objectContaining({ quiz: 'niqqud-quiz' })], reset: [QUIZ] },
    ]);
  });

  it('sends more rounds than one request takes in turn', async () => {
    localStorage.setItem(SIGNED_IN_KEY, 'A');
    const waiting = Array.from({ length: 12 }, (_round, i) => ({
      id: String(i).padStart(22, 'w'),
      quiz: QUIZ,
      limit: 'none',
      answers: ROUND,
    }));
    localStorage.setItem('quiz-outbox', JSON.stringify(waiting));
    const sent = account(12);
    await syncResults();
    expect(sent.map((body) => body.rounds.length)).toEqual([10, 2]);
    expect(outbox()).toEqual([]);
  });

  it('keeps a reset made again while the first is on its way', async () => {
    localStorage.setItem(SIGNED_IN_KEY, 'A');
    // The first request is answered when the test says; any after it at once.
    let respond: ((answered: Response) => void) | undefined;
    const sent: unknown[] = [];
    vi.stubGlobal('fetch', (_: string, init: { body: string }) => {
      if (!respond) {
        return new Promise<Response>((resolve) => {
          respond = resolve;
        });
      }
      sent.push(JSON.parse(init.body));
      return Promise.resolve(new Response(JSON.stringify({ quizzes: {}, counted: [] })));
    });
    clearResults(QUIZ);
    clearResults(QUIZ);
    expect(respond).toBeDefined();
    respond?.(new Response(JSON.stringify({ quizzes: { [QUIZ]: { rounds: 3 } }, counted: [] })));
    await syncResults();
    // The second reset went too, after the first request's answer.
    expect(sent).toEqual([{ rounds: [], reset: [QUIZ] }]);
    expect(resultsOf(QUIZ, any)?.rounds).toBe(0);
    expect(JSON.parse(localStorage.getItem('quiz-resets-pending') ?? 'null')).toEqual([]);
  });

  it('ignores an answer that arrives after signing out and in again', async () => {
    localStorage.setItem(SIGNED_IN_KEY, 'A');
    let respond: ((answered: Response) => void) | undefined;
    vi.stubGlobal(
      'fetch',
      () =>
        new Promise<Response>((resolve) => {
          respond = resolve;
        }),
    );
    const sync = syncResults();
    // In another tab: signed out, and in again (to another account, perhaps).
    forgetAccountResults();
    localStorage.setItem(SIGNED_IN_KEY, 'B');
    expect(respond).toBeDefined();
    respond?.(new Response(JSON.stringify({ quizzes: { [QUIZ]: { rounds: 9 } }, counted: [] })));
    await sync;
    expect(resultsOf(QUIZ, any)).toBeNull();
  });

  it("a stale 'not signed in' doesn't sign out the sign-in after it", async () => {
    localStorage.setItem(SIGNED_IN_KEY, 'A');
    let respond: ((answered: Response) => void) | undefined;
    vi.stubGlobal(
      'fetch',
      () =>
        new Promise<Response>((resolve) => {
          respond = resolve;
        }),
    );
    const sync = syncResults();
    forgetAccountResults();
    localStorage.setItem(SIGNED_IN_KEY, 'B');
    respond?.(new Response('', { status: 401 }));
    await sync;
    expect(localStorage.getItem(SIGNED_IN_KEY)).toBe('B');
  });
});
