# Search evaluation

`queries.json` holds 100 plain-English queries, split into 40 for tuning and 60 held back. The split was committed
before the ranker was written.

`labels.json` holds the graded answers: for each query, IGDB game id -> grade. The grader was Claude (an AI), not a
panel of players. For each query the top 10 of every ranker was pooled, shuffled and graded without showing which
ranker found which game. Good answers the grader knew of that no ranker found were added too, which lowers every
ranker's score. The 60 held-back queries were pooled and graded after the ranker's weights were committed (0eb7711).

| Grade | Meaning |
|---|---|
| 3 | Exactly what was asked for |
| 2 | A good answer that misses something small |
| 1 | Related, but you'd notice it isn't what was asked for. The most another entry in the named game's own series can get |
| 0 | Wrong; breaks an hour limit according to the catalogue; or is the named game itself, in any edition |

A game whose length is unknown gets at most 1 when the query has an hour limit.

Hours are IGDB's, rounded to the half hour. A game listed at exactly the limit counts as meeting it.

## Run it

```bash
npm run eval             # from backend/: prints the table, saves results.json and the copy the site shows
npm run eval -- --all    # the score of every query
```

It needs no database, network or API key. A test fails if the saved numbers stop matching the code. Changing the
ranker can bring up games nobody has graded; the script counts them and the test insists on zero.

## What the numbers don't say

- They measure search as a visitor sees it. The part that uses a member's own ratings isn't scored, because nobody
  can label someone else's taste.
- One grader, one pass. Another grader would disagree on some of the 3,944 grades.
- Tuning again after looking at the held-back score would make that score meaningless. New queries would be needed.
