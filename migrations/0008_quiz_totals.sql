-- Quiz results kept in a learner's account as sums (src/server/quiz-results.ts; Arye, 2026-12-02:
-- a finished round's results are kept only on the server). Replaces 0007's one row per browser,
-- whose rows the browser sent whole: each round now adds to the sums in SQL (`x = x + ?`), so two
-- rounds arriving together can't overwrite each other.
--
-- quiz_totals: for each quiz and time limit (src/lib/quiz-stats.ts `limitKey`), the rounds, the
-- questions asked and answered right, and the best round.
-- quiz_answers: for each quiz and answer, how often it was asked and missed.
-- quiz_rounds: the rounds counted, by the random id the browser gave each, so a round sent again
-- (its first answer lost) isn't counted twice. Kept 30 days (forgetOldRounds in
-- src/server/quiz-results.ts, by the daily run).

CREATE TABLE quiz_totals (
  user_id TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  quiz TEXT NOT NULL,
  time_limit TEXT NOT NULL,
  rounds INTEGER NOT NULL,
  asked INTEGER NOT NULL,
  correct INTEGER NOT NULL,
  best INTEGER NOT NULL,
  PRIMARY KEY (user_id, quiz, time_limit)
);

CREATE TABLE quiz_answers (
  user_id TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  quiz TEXT NOT NULL,
  answer TEXT NOT NULL,
  asked INTEGER NOT NULL,
  missed INTEGER NOT NULL,
  PRIMARY KEY (user_id, quiz, answer)
);

CREATE TABLE quiz_rounds (
  user_id TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  id TEXT NOT NULL,
  counted_at TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
);

-- The results kept so far, each browser's row added in.
INSERT INTO quiz_totals (user_id, quiz, time_limit, rounds, asked, correct, best)
SELECT p.user_id, p.quiz, l.key,
  SUM(COALESCE(json_extract(l.value, '$.rounds'), 0)),
  SUM(COALESCE(json_extract(l.value, '$.asked'), 0)),
  SUM(COALESCE(json_extract(l.value, '$.right'), 0)),
  MAX(COALESCE(json_extract(l.value, '$.best'), 0))
FROM quiz_progress p, json_each(p.stats, '$.byLimit') l
GROUP BY p.user_id, p.quiz, l.key;

INSERT INTO quiz_answers (user_id, quiz, answer, asked, missed)
SELECT p.user_id, p.quiz, a.key,
  SUM(COALESCE(json_extract(a.value, '$.asked'), 0)),
  SUM(COALESCE(json_extract(a.value, '$.missed'), 0))
FROM quiz_progress p, json_each(p.stats, '$.answers') a
GROUP BY p.user_id, p.quiz, a.key;

DROP TABLE quiz_progress;
DROP TABLE quiz_resets;
