# 7. Search by meaning uses a lookup table, not a transformer or a paid API

## Context
Search should understand "something like Stardew but with combat, under 20 hours". The API runs on a free 512 MB server. Hitbox's own database holds only the few games members have saved, far too few to search.

## Decision
- A committed catalogue of the 3,000 most-rated IGDB games (adult games excluded), with tags, summary and hours.
- Meaning comes from [potion-base-8M](https://huggingface.co/minishlab/potion-base-8M) (MIT), a *static* embedding model: each word piece has one fixed vector and a text is their average. That is a 7.7 MB table and about 60 lines of JavaScript, with no new dependency.
- Fixed rules read "like X" and "under N hours". Hour limits are strict; games of unknown length are listed apart.
- Personal taste reuses `genreAffinity` (recommendations) and `fitScore` (backlog planner).
- Reasons are assembled from IGDB tags and the member's own ratings. No text is generated.

## Alternatives
On the 40 tuning queries, with the same ranking formula around each model:

| Model | nDCG@10 | Cost |
|---|---|---|
| potion-base-8M (chosen) | 0.580 | 7.7 MB of data |
| potion-retrieval-32M | 0.588 | about 32 MB of data |
| all-MiniLM-L6-v2, a transformer | 0.554 | 486 MB dependency |
| bge-small-en-v1.5, a transformer | 0.605 | 486 MB dependency |

The best transformer's lead of 0.025 is too small to trust on 40 queries, and not worth that install. A paid embedding or chat API would cost money per search and add a key and an outage to handle.

## Consequences
- Held-back nDCG@10 is 0.550, against 0.330 for keyword search (`backend/eval`). About half of the gain comes from the rules and half from the new ranking.
- A static model ignores word order, so "with no weapons" looks like "with weapons". Requests of the form "like X but Y" remain the weakest kind (0.315).
- New releases appear only when `scripts/build-catalogue.js` and `scripts/build-embeddings.js` are run again.
