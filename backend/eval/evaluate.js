// Scores search rankers against the graded answers. Used by run.js, and by a test that fails if the published
// numbers no longer match the code.
import { readFileSync } from 'node:fs';
import { getSearchIndex } from '../src/services/searchIndex.js';
import { parseQuery } from '../src/services/searchQuery.js';

const read = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
const K = 10;

// nDCG@10: 1 means the ten best graded answers in the best order, 0 means nothing useful. A 3 is worth 7 points,
// a 2 is worth 3 and a 1 is worth 1, and each counts for less the further down it appears.
const dcg = (grades) => grades.slice(0, K).reduce((sum, g, i) => sum + (2 ** g - 1) / Math.log2(i + 2), 0);
export const ndcg = (ids, labels) => {
    const best = dcg(Object.values(labels).sort((a, b) => b - a));
    return best === 0 ? 0 : dcg(ids.map((id) => labels[id] ?? 0)) / best;
};

const index = getSearchIndex();
const topKeywords = (text, keep = () => true) =>
    [...index.keywordScores(text)]
        .map((score, i) => ({ score, game: index.games[i] }))
        .filter(({ score, game }) => score > 0 && keep(game))
        .sort((a, b) => b.score - a.score || index.position.get(a.game.id) - index.position.get(b.game.id))
        .slice(0, K)
        .map(({ game }) => game.id);

export const RANKERS = {
    // BM25 on the query as typed.
    keyword: (q) => topKeywords(q),
    // The same BM25 with everything rules can add: the hour limit is enforced and the named game left out.
    // The gap from here to `semantic` is what comparing by meaning adds.
    keywordWithRules: (q) => {
        const { like, text, maxHours, minHours } = parseQuery(q, index.games);
        const title = like?.title.toLowerCase();
        return topKeywords(`${text} ${like?.title ?? ''}`, (g) => {
            if (title && g.title.toLowerCase().startsWith(title)) return false;
            if (maxHours !== null && !(g.hours !== null && g.hours <= maxHours)) return false;
            return minHours === null || (g.hours !== null && g.hours >= minHours);
        });
    },
    semantic: (q) => index.search(q, { limit: K }).results.map(({ game }) => game.id),
};

const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
const round = (n) => Math.round(n * 1000) / 1000;

// 95% range for the mean gain over the baseline: resample the queries many times. Seeded, so it never changes.
const gainRange = (gains) => {
    let seed = 1;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const means = Array.from({ length: 5000 }, () =>
        mean(gains.map(() => gains[Math.floor(random() * gains.length)])),
    ).sort((a, b) => a - b);
    return [round(means[125]), round(means[4874])];
};

export const evaluate = () => {
    const queries = read('queries.json');
    const labels = read('labels.json');
    let ungraded = 0;
    const scored = queries.map((query) => {
        const scores = {};
        for (const [name, ranker] of Object.entries(RANKERS)) {
            const ids = ranker(query.q);
            ungraded += ids.filter((id) => !(id in labels[query.id])).length;
            scores[name] = ndcg(ids, labels[query.id]);
        }
        return { ...query, scores };
    });

    const summary = (rows) => ({
        queries: rows.length,
        ...Object.fromEntries(Object.keys(RANKERS).map((name) => [name, round(mean(rows.map((r) => r.scores[name])))])),
    });
    const test = scored.filter((r) => r.split === 'test');
    const gains = test.map((r) => r.scores.semantic - r.scores.keyword);
    return {
        results: {
            games: index.games.length,
            grades: Object.values(labels).reduce((sum, l) => sum + Object.keys(l).length, 0),
            test: summary(test),
            tune: summary(scored.filter((r) => r.split === 'tune')),
            byType: Object.fromEntries(
                ['like', 'twist', 'describe', 'time'].map((type) => [type, summary(test.filter((r) => r.type === type))]),
            ),
            gainRange: gainRange(gains),
            better: gains.filter((g) => g > 0.001).length,
            worse: gains.filter((g) => g < -0.001).length,
        },
        ungraded,
        scored,
    };
};
