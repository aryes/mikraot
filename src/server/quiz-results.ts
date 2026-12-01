/**
 * Quiz results kept in a learner's account (migrations/0008_quiz_totals.sql; accounts since
 * 2026-11-18). A signed-in browser sends each finished round once it ends (src/lib/quiz-sync.ts)
 * and keeps nothing of it once it is counted: the results are only here (Arye, 2026-12-02). Each
 * round adds to the account's sums in SQL, so rounds arriving together (two tabs, two devices)
 * can't overwrite each other; a round has a random id, so one sent again (its first answer lost on
 * the way) counts once. Results played signed out stay in the browser, never in an account (Arye,
 * 2026-11-21: on a shared computer they may be someone else's).
 */
import {
  addStats,
  emptyStats,
  LIMIT_KEYS,
  readStats,
  roundStats,
  type QuizStats,
  type RoundAnswer,
} from '../lib/quiz-stats';
import { QUIZ_STORAGE } from '../lib/quizzes';

/** A request is at most MAX_ROUNDS rounds of a few dozen answers: far below this. */
export const MAX_BODY_BYTES = 50_000;
/** Rounds in one request; a browser with more waiting sends them in turn. */
export const MAX_ROUNDS = 10;
/** Questions in one round: ten in every quiz (buildRound in src/lib/quiz.ts). */
const MAX_QUESTIONS = 10;
/**
 * Rounds counted per account in a day (by their ids): a learner plays a few dozen at most; each adds
 * about 13 rows, so one account can't take much of the free plan's 100,000 row writes a day. Those
 * over it wait in the browser for the next day.
 */
export const DAILY_ROUNDS = 200;
/** How long a round's id is kept, against counting it twice. */
export const ROUND_IDS_DAYS = 30;

const QUIZZES: ReadonlySet<string> = new Set(Object.values(QUIZ_STORAGE).map((q) => q.storage));
const ROUND_ID = /^[\w-]{22}$/;

/** A finished round, as a browser sends it. */
export interface Round {
  /** Random, made by the browser for this round. */
  id: string;
  quiz: string;
  /** Its time limit (`limitKey` in src/lib/quiz-stats.ts). */
  limit: string;
  answers: RoundAnswer[];
}

export interface Upload {
  /** Quizzes whose results the learner cleared, applied before the rounds. */
  reset: string[];
  rounds: Round[];
  /** Rounds that can't be (an earlier version's, or changed by hand): never counted. */
  refused: string[];
}

export interface Answer {
  /** Each quiz the account has results of. */
  quizzes: Record<string, QuizStats>;
  /**
   * The request's rounds the browser forgets: counted now or before, or refused. Those left out
   * (over the rounds allowed a minute or a day) are sent again later.
   */
  counted: string[];
}

const field = (value: unknown, key: string): unknown =>
  value && typeof value === 'object' ? Reflect.get(value, key) : undefined;

/** An answer's id as quizzes name them: short text. */
const knownShape = (id: string) => id.length > 0 && id.length <= 64;

function parseRound(value: unknown): Round | null {
  const id = field(value, 'id');
  const quiz = field(value, 'quiz');
  const limit = field(value, 'limit');
  const answers = field(value, 'answers');
  if (typeof id !== 'string' || !ROUND_ID.test(id)) return null;
  if (typeof quiz !== 'string' || !QUIZZES.has(quiz)) return null;
  if (typeof limit !== 'string' || !LIMIT_KEYS.includes(limit)) return null;
  if (!Array.isArray(answers) || answers.length === 0 || answers.length > MAX_QUESTIONS) {
    return null;
  }
  const checked = answers.map((entry: unknown) => ({
    answer: field(entry, 'answer'),
    correct: field(entry, 'correct'),
  }));
  if (
    !checked.every(
      (entry): entry is RoundAnswer =>
        typeof entry.answer === 'string' &&
        knownShape(entry.answer) &&
        typeof entry.correct === 'boolean',
    )
  ) {
    return null;
  }
  return { id, quiz, limit, answers: checked };
}

/**
 * A request's body, checked: only the site's quizzes, rounds that can be. A round that can't is
 * named as refused (so the browser stops sending it), not counted.
 */
export function parseUpload(body: unknown): Upload | { error: string } {
  const rounds = field(body, 'rounds') ?? [];
  const reset = field(body, 'reset') ?? [];
  if (!Array.isArray(rounds) || rounds.length > MAX_ROUNDS) return { error: 'Bad rounds' };
  if (!Array.isArray(reset)) return { error: 'Bad reset' };
  const upload: Upload = {
    reset: [...new Set(reset.filter((q): q is string => QUIZZES.has(String(q))))],
    rounds: [],
    refused: [],
  };
  for (const value of rounds) {
    const round = parseRound(value);
    const id = field(value, 'id');
    if (round) upload.rounds.push(round);
    // Named back whatever its length: the request's size is limited (MAX_BODY_BYTES).
    else if (typeof id === 'string') upload.refused.push(id);
  }
  return upload;
}

interface Statement {
  bind(...values: unknown[]): Statement;
  // Mirrors D1's API: the caller states the row type it selected.
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters
  all<T>(): Promise<{ results: T[] }>;
}

/** The part of D1 used here. */
export interface ResultsDb {
  prepare(query: string): Statement;
  batch(statements: Statement[]): Promise<unknown>;
}

/** Only for a round not counted yet: its id is written after its sums, in the same batch. */
const NOT_COUNTED = 'WHERE NOT EXISTS (SELECT 1 FROM quiz_rounds WHERE user_id = ? AND id = ?)';

/** The statements that add one round to the account's sums, once. */
function addRound(db: ResultsDb, userId: string, round: Round, at: string): Statement[] {
  const stats = roundStats(round.answers, round.limit);
  const once = [userId, round.id];
  return [
    db
      .prepare(
        `INSERT INTO quiz_totals (user_id, quiz, time_limit, rounds, asked, correct, best)
         SELECT ?, ?, ?, 1, ?, ?, ? ${NOT_COUNTED}
         ON CONFLICT (user_id, quiz, time_limit) DO UPDATE SET rounds = rounds + 1,
           asked = asked + excluded.asked, correct = correct + excluded.correct,
           best = MAX(best, excluded.best)`,
      )
      .bind(userId, round.quiz, round.limit, stats.asked, stats.right, stats.best, ...once),
    ...Object.entries(stats.answers).map(([answer, { asked, missed }]) =>
      db
        .prepare(
          `INSERT INTO quiz_answers (user_id, quiz, answer, asked, missed)
           SELECT ?, ?, ?, ?, ? ${NOT_COUNTED}
           ON CONFLICT (user_id, quiz, answer) DO UPDATE SET asked = asked + excluded.asked,
             missed = missed + excluded.missed`,
        )
        .bind(userId, round.quiz, answer, asked, missed, ...once),
    ),
    db
      .prepare('INSERT OR IGNORE INTO quiz_rounds (user_id, id, counted_at) VALUES (?, ?, ?)')
      .bind(userId, round.id, at),
  ];
}

/**
 * Applies a browser's request for this account, in one batch (D1 runs it as one transaction):
 * resets first, then its rounds, each once; answers with the account's results, every quiz.
 */
export async function syncResults(
  db: ResultsDb,
  userId: string,
  upload: Upload,
  now: Date,
): Promise<Answer> {
  const at = now.toISOString();
  const dayBefore = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const [today] = (
    await db
      .prepare('SELECT COUNT(*) AS n FROM quiz_rounds WHERE user_id = ? AND counted_at > ?')
      .bind(userId, dayBefore)
      .all<{ n: number }>()
  ).results;
  const rounds = upload.rounds.slice(0, Math.max(0, DAILY_ROUNDS - (today?.n ?? 0)));
  const writes: Statement[] = [
    ...upload.reset.flatMap((quiz) =>
      ['quiz_totals', 'quiz_answers'].map((table) =>
        db.prepare(`DELETE FROM ${table} WHERE user_id = ? AND quiz = ?`).bind(userId, quiz),
      ),
    ),
    ...rounds.flatMap((round) => addRound(db, userId, round, at)),
  ];
  if (writes.length > 0) await db.batch(writes);

  const [{ results: totals }, { results: answers }] = await Promise.all([
    db
      .prepare(
        'SELECT quiz, time_limit, rounds, asked, correct, best FROM quiz_totals WHERE user_id = ?',
      )
      .bind(userId)
      .all<{
        quiz: string;
        time_limit: string;
        rounds: number;
        asked: number;
        correct: number;
        best: number;
      }>(),
    db
      .prepare('SELECT quiz, answer, asked, missed FROM quiz_answers WHERE user_id = ?')
      .bind(userId)
      .all<{ quiz: string; answer: string; asked: number; missed: number }>(),
  ]);
  const quizzes: Answer['quizzes'] = {};
  for (const quiz of new Set([...totals, ...answers].map((row) => row.quiz))) {
    // The overall tally is the sum of the time limits'.
    const byLimit = totals
      .filter((row) => row.quiz === quiz)
      .map((row): QuizStats => {
        const tally = { rounds: row.rounds, asked: row.asked, right: row.correct, best: row.best };
        return {
          rounds: row.rounds,
          asked: row.asked,
          right: row.correct,
          best: row.best,
          answers: {},
          byLimit: { [row.time_limit]: tally },
        };
      })
      .reduce(addStats, emptyStats());
    const counts = Object.fromEntries(
      answers
        .filter((row) => row.quiz === quiz)
        .map((row) => [row.answer, { asked: row.asked, missed: row.missed }]),
    );
    quizzes[quiz] = readStats({ ...byLimit, answers: counts }, knownShape);
  }
  return { quizzes, counted: [...rounds.map((round) => round.id), ...upload.refused] };
}

/** Round ids older than ROUND_IDS_DAYS: deleted by the daily run (src/worker.ts). */
export async function forgetOldRounds(db: ResultsDb, now: Date): Promise<void> {
  const before = new Date(now.getTime() - ROUND_IDS_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await db.prepare('DELETE FROM quiz_rounds WHERE counted_at < ?').bind(before).all();
}
