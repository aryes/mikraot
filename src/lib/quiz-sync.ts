/**
 * Where a finished round's results go (Arye, 2026-12-02: "end of round results should be only kept
 * on server"). Signed out, into the browser (`<quiz>-stats`, as before accounts); signed in, to the
 * account (src/server/quiz-results.ts), and the browser keeps nothing of them once the account has
 * counted them. A round the account hasn't confirmed yet (offline, an error) waits in the browser's
 * outbox and goes with the next request. Signed in, the quizzes show the account's results as the
 * page last heard them (in memory only) with the rounds still waiting. The two never mix (Arye,
 * 2026-11-21: on a shared computer the anonymous results may be someone else's); signing out
 * forgets the outbox, and the anonymous results show again.
 */
import { remember, signedInHere } from './account';
import { forgetSubscription } from './newsletter-status';
import {
  addStats,
  emptyStats,
  readStats,
  roundStats,
  type QuizStats,
  type RoundAnswer,
} from './quiz-stats';
import { quizKeys, store, stored } from './quiz-storage';
import { QUIZ_STORAGE } from './quizzes';

const API = '/api/quiz-results/';
/** Finished rounds the account hasn't confirmed yet. */
const OUTBOX_KEY = 'quiz-outbox';
/** Quizzes cleared here whose reset the account hasn't confirmed yet. */
const PENDING_KEY = 'quiz-resets-pending';
/** A random name for this sign-in in this browser, forgotten on signing out. */
const SESSION_KEY = 'quiz-session';
/** Rounds in one request (MAX_ROUNDS in src/server/quiz-results.ts). */
const MAX_ROUNDS = 10;
/** Fired on `document` when the results shown changed: the account's arrived, or were cleared. */
export const SYNCED_EVENT = 'quiz-results-synced';

const QUIZZES = Object.values(QUIZ_STORAGE).map((quiz) => quiz.storage);
/** What the browser kept while signed in before 2026-12-02: no longer used. */
const EARLIER_KEYS = [
  ...QUIZZES.flatMap((quiz) => [
    `${quizKeys(quiz).stats}-account`,
    `${quizKeys(quiz).stats}-others`,
  ]),
  'device',
  'quiz-resets-seen',
];

/** A finished round waiting to be sent (Round in src/server/quiz-results.ts). */
interface Round {
  id: string;
  quiz: string;
  limit: string;
  answers: RoundAnswer[];
}

/** The account's results as this page last heard them; null until they arrive. */
let account: Record<string, unknown> | null = null;
/** Whether the latest request for them failed (the page shows that, not a wait). */
let failed = false;

/** Random text for a name: 22 characters, URL-safe. */
function randomName(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCodePoint(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .slice(0, 22);
}

function session(): string {
  const saved = stored(SESSION_KEY);
  if (typeof saved === 'string' && saved.length === 22) return saved;
  const made = randomName();
  store(SESSION_KEY, made);
  return made;
}

/** A round as the browser saved it: anything else (changed by hand) is left out. */
function isRound(value: unknown): value is Round {
  const answers = field(value, 'answers');
  return (
    typeof field(value, 'id') === 'string' &&
    QUIZZES.includes(String(field(value, 'quiz'))) &&
    typeof field(value, 'limit') === 'string' &&
    Array.isArray(answers) &&
    answers.every(
      (entry: unknown) =>
        typeof field(entry, 'answer') === 'string' && typeof field(entry, 'correct') === 'boolean',
    )
  );
}

function outbox(): Round[] {
  const saved = stored(OUTBOX_KEY);
  return Array.isArray(saved) ? saved.filter(isRound) : [];
}

/**
 * Resets not yet confirmed by the account: kept, so one made offline is sent later. Each has its
 * own id, so a reset made again while the first is on its way isn't taken as confirmed with it.
 */
function pendingResets(): { quiz: string; id: string }[] {
  const saved = stored(PENDING_KEY);
  return Array.isArray(saved)
    ? saved.flatMap((entry: unknown) => {
        const quiz = field(entry, 'quiz');
        const id = field(entry, 'id');
        return typeof quiz === 'string' && QUIZZES.includes(quiz) && typeof id === 'string'
          ? [{ quiz, id }]
          : [];
      })
    : [];
}

const field = (value: unknown, key: string): unknown =>
  value && typeof value === 'object' ? Reflect.get(value, key) : undefined;

const changed = () => document.dispatchEvent(new CustomEvent(SYNCED_EVENT));

/**
 * What the learner sees of a quiz: signed out, this browser's results; signed in, the account's
 * with the rounds still waiting to be sent, or null until the account's have arrived (or if
 * they couldn't: `resultsFailed`).
 */
export function resultsOf(quiz: string, known: (id: string) => boolean): QuizStats | null {
  if (!signedInHere()) return readStats(stored(quizKeys(quiz).stats), known);
  if (!account) return null;
  return outbox()
    .filter((round) => round.quiz === quiz)
    .map((round) => readStats(roundStats(round.answers, round.limit), known))
    .reduce(addStats, readStats(account[quiz], known));
}

/** Signed in, and the account's results couldn't be had: the page says so. */
export const resultsFailed = (): boolean => signedInHere() && !account && failed;

/** A finished round, where it belongs now: the browser's results, or the account's. */
export function recordRound(quiz: string, answers: readonly RoundAnswer[], limit: string): void {
  if (answers.length === 0) return;
  if (!signedInHere()) {
    const key = quizKeys(quiz).stats;
    store(
      key,
      addStats(
        readStats(stored(key), () => true),
        roundStats(answers, limit),
      ),
    );
    changed();
    return;
  }
  store(OUTBOX_KEY, [...outbox(), { id: randomName(), quiz, limit, answers: [...answers] }]);
  changed();
  void syncResults();
}

/**
 * A quiz's results cleared: signed out, this browser's; signed in, the account's (on every
 * device), with its rounds still waiting, leaving the anonymous ones alone.
 */
export function clearResults(quiz: string): void {
  if (!signedInHere()) {
    store(quizKeys(quiz).stats, emptyStats());
    changed();
    return;
  }
  store(
    OUTBOX_KEY,
    outbox().filter((round) => round.quiz !== quiz),
  );
  store(PENDING_KEY, [...pendingResets(), { quiz, id: randomName() }]);
  if (account) account = { ...account, [quiz]: emptyStats() };
  changed();
  void syncResults();
}

let running: Promise<void> | undefined;
/** Whether this page has removed what earlier versions kept. */
let tidied = false;
let again = false;
/** Passes of one sync at most: a full outbox sends in turn; storage that fails can't loop. */
const MAX_PASSES = 5;

/**
 * Sends the rounds waiting and the resets, and takes the account's results, if signed in here;
 * otherwise nothing. One at a time; a call during one runs once more after it. Failures are quiet:
 * the rounds wait for the next.
 */
export function syncResults(): Promise<void> {
  if (!signedInHere()) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  if (!tidied) {
    tidied = true;
    for (const key of EARLIER_KEYS) {
      try {
        localStorage.removeItem(key);
      } catch {
        // Storage blocked: nothing was kept.
      }
    }
  }
  running = (async () => {
    let passes = 0;
    do {
      again = false;
      passes += 1;
      // One after another: each sends what the one before it left.
      // oxlint-disable-next-line eslint/no-await-in-loop
      await syncOnce().catch(() => {
        failed = true;
        changed();
      });
    } while (again && passes < MAX_PASSES);
    running = undefined;
  })();
  return running;
}

async function syncOnce(): Promise<void> {
  const me = session();
  const rounds = outbox().slice(0, MAX_ROUNDS);
  const resets = pendingResets();
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ rounds, reset: [...new Set(resets.map(({ quiz }) => quiz))] }),
  });
  // The answer is of this sign-in, unless signed out meanwhile, or out and in again (here or in
  // another tab): signing out forgot its name. An earlier sign-in's answer would show its
  // account's results, or sign out the new one.
  const current = () => signedInHere() && stored(SESSION_KEY) === me;
  if (res.status === 401) {
    // Signed out elsewhere (or the session ran out): as after signing out here. Rounds waiting go
    // with the rest: they were the account's, and the next sign-in may be someone else's.
    if (current()) {
      remember(null);
      forgetAccountResults();
      forgetSubscription();
    }
    return;
  }
  if (res.status === 400 || res.status === 413) {
    // Refused as they are (an earlier version's, or changed by hand): never to be counted, so they
    // don't hold up the rest.
    const sent = new Set(rounds.map((round) => round.id));
    store(
      OUTBOX_KEY,
      outbox().filter((round) => !sent.has(round.id)),
    );
  }
  if (!res.ok) throw new Error(`quiz results: ${res.status}`);
  const answer: unknown = await res.json();
  if (!current()) return;
  const counted = field(answer, 'counted');
  const done = new Set(Array.isArray(counted) ? counted.map(String) : []);
  // Read again: another tab may have added rounds or resets meanwhile.
  store(
    OUTBOX_KEY,
    outbox().filter((round) => !done.has(round.id)),
  );
  const sent = new Set(resets.map(({ id }) => id));
  const waiting = pendingResets().filter(({ id }) => !sent.has(id));
  store(PENDING_KEY, waiting);
  const quizzes = field(answer, 'quizzes');
  account = quizzes && typeof quizzes === 'object' ? { ...quizzes } : {};
  // Reset since this request left: cleared, as the next one will.
  for (const { quiz } of waiting) account[quiz] = emptyStats();
  failed = false;
  // More waiting than one request takes (not those over the rate of rounds: they wait for later).
  if (rounds.some((round) => done.has(round.id)) && outbox().length > 0) again = true;
  changed();
}

/**
 * Signed out: the account's results leave this page, and the rounds not yet sent this browser;
 * its anonymous ones show again.
 */
export function forgetAccountResults(): void {
  account = null;
  failed = false;
  for (const key of [OUTBOX_KEY, PENDING_KEY, SESSION_KEY, ...EARLIER_KEYS]) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Storage blocked: nothing was kept.
    }
  }
  changed();
}
