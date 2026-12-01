import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SIGNED_IN_KEY } from './account-badge.mjs';
import { forgetAccountResults, syncResults } from './quiz-sync';

/** The browser's storage, as quiz-sync.ts uses it. */
function memoryStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

const SEEN = 'quiz-resets-seen';
const OTHERS = 'trope-quiz-stats-others';
const RESET = '2026-12-01T10:00:00.000Z';
/** The account's answer: the trope quiz was reset on another device, which played 3 rounds. */
const answer = () =>
  new Response(
    JSON.stringify({ quizzes: { 'trope-quiz': { reset: RESET, others: { rounds: 3 } } } }),
  );

/**
 * A sync whose answer arrives only after `meanwhile` has run; any request after it is answered at
 * once.
 */
async function lateAnswer(meanwhile: () => void): Promise<void> {
  let respond: ((answered: Response) => void) | undefined;
  vi.stubGlobal('fetch', () =>
    respond
      ? Promise.resolve(answer())
      : new Promise<Response>((resolve) => {
          respond = resolve;
        }),
  );
  const sync = syncResults();
  meanwhile();
  expect(respond).toBeDefined();
  respond?.(answer());
  await sync;
}

describe('syncResults', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    vi.stubGlobal('document', new EventTarget());
    localStorage.setItem(SIGNED_IN_KEY, 'A');
    localStorage.setItem(SEEN, '{}');
  });
  afterEach(() => void vi.unstubAllGlobals());

  it('remembers what an answer to this sign-in says', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(answer()));
    await syncResults();
    expect(JSON.parse(localStorage.getItem(SEEN) ?? 'null')).toEqual({ 'trope-quiz': RESET });
    expect(localStorage.getItem(OTHERS)).toContain('"rounds":3');
  });

  it('keeps nothing of an answer that arrives after signing out and in again', async () => {
    await lateAnswer(() => {
      // In another tab.
      forgetAccountResults();
      localStorage.setItem(SIGNED_IN_KEY, 'B');
    });
    // As just signed in: the next sync takes this browser's row back from the account.
    expect(localStorage.getItem(SEEN)).toBeNull();
    expect(localStorage.getItem(OTHERS)).toBeNull();
  });

  it('nor after the new sign-in has synced', async () => {
    await lateAnswer(() => {
      // In another tab, which synced since: under a new name, nothing reset yet.
      forgetAccountResults();
      localStorage.setItem(SIGNED_IN_KEY, 'B');
      localStorage.setItem('device', JSON.stringify('b'.repeat(22)));
      localStorage.setItem(SEEN, '{}');
    });
    expect(localStorage.getItem(SEEN)).toBe('{}');
    expect(localStorage.getItem(OTHERS)).toBeNull();
  });
});
