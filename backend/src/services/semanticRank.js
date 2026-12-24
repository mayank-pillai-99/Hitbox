// Ranks the search catalogue for a plain-English request. Pure: semanticSearch.service.js loads the data, and
// eval/run.js measures exactly this code.
//
// A game's score adds up:
//   1. what was asked for: meaning (its tags and summary against the text) plus keyword matches
//   2. likeness to the game named in "like X": tags, summary, shared rare tags, shared genres
//   3. fitScore from the backlog planner: the member's genre taste and the game's rating
// Hour limits are strict. The weights were tuned on the 40 "tune" queries in eval/ only.
import { fitScore } from './backlog.js';
import { dot, normalize } from './embedding.js';
import { buildKeywordIndex, words } from './keywordSearch.js';
import { parseQuery, titleWords } from './searchQuery.js';

export const WEIGHTS = {
    text: { tags: 0.75, summary: 0.5, keywords: 0.8 },
    like: { tags: 0.2, summary: 0.3, rareTags: 0.3, genres: 0.3 },
    sameSeries: 2, // someone who names a game wants something else, not its sequels
    balance: 0.6, // with both parts present: 1 averages them, 0 takes the weaker one
    fit: 5,
};
const KEYWORD_CAP = 6; // one very rare word can't outweigh everything else

const tagsOf = (g) => [...new Set([...g.genres, ...g.themes, ...g.keywords, ...g.views])];
const kindsOf = (g) => [...new Set([...g.genres, ...g.themes, ...g.views])];

export const searchText = (g) => [g.title, ...tagsOf(g), ...g.modes, g.summary].join(' ');

// What gets embedded for each game. The title's words are left out of the summary: otherwise "Monument Valley"
// looks like "Stardew Valley".
export const embeddingTexts = (g) => {
    const title = new Set(words(g.title).filter((w) => w.length > 3));
    return {
        tags: [...g.genres, ...g.themes, ...g.keywords.slice(0, 40)].join(', '),
        summary: g.summary.replace(/[\p{L}\p{N}]+/gu, (w) => (title.has(words(w)[0]) ? ' ' : w)),
    };
};

// Puts signals with different ranges on one scale: how many standard deviations above the average game.
const standardize = (values) => {
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    const spread = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length) || 1;
    return values.map((v) => (v - mean) / spread);
};

// Both take a title as a list of words.
const isEdition = (title, named) => named.every((w, i) => title[i] === w);

const isSameSeries = (a, b) => {
    const [x, y] = [a, b].map((title) => title.filter((w) => w !== 'the'));
    if (x[0] !== y[0]) return false;
    return x.length < 2 || y.length < 2 || x[1] === y[1] || x[0].length > 6;
};

const fitsHours = (hours, { minHours, maxHours }) =>
    (maxHours === null || hours <= maxHours) && (minHours === null || hours >= minHours);

// games: catalogue entries, best-known first. vectors: [{ tags, summary }] in the same order.
export const buildSearchIndex = ({ games, vectors, embed }) => {
    const keywordScores = buildKeywordIndex(games.map(searchText));
    const tags = games.map(tagsOf);
    const titles = games.map((g) => titleWords(g.title));
    const joinedTitles = titles.map((t) => t.join(' '));
    const uses = new Map();
    for (const list of tags) for (const t of list) uses.set(t, (uses.get(t) ?? 0) + 1);
    const rarity = (t) => Math.log(games.length / uses.get(t));
    // Searches compare every game, so tags are numbered and their weights worked out here, once.
    const tagIds = new Map([...uses.keys()].map((t, i) => [t, i]));
    const squared = Float64Array.from(uses.keys(), (t) => rarity(t) ** 2);
    const numbered = tags.map((list) => list.map((t) => tagIds.get(t)));
    const kindIds = games.map((g) => kindsOf(g).map((t) => tagIds.get(t)));
    const tagWeight = numbered.map((list) => Math.sqrt(list.reduce((sum, t) => sum + squared[t], 0)) + 8);
    const flags = (list) => {
        const on = new Uint8Array(uses.size);
        for (const t of list) on[t] = 1;
        return on;
    };
    const position = new Map(games.map((g, i) => [g.id, i]));

    const textScores = (text) => {
        const wanted = embed(text);
        const w = WEIGHTS.text;
        const byTags = standardize(vectors.map((v) => dot(v.tags, wanted)));
        const bySummary = standardize(vectors.map((v) => dot(v.summary, wanted)));
        const byKeywords = standardize([...keywordScores(text)]);
        return games.map(
            (_, i) => w.tags * byTags[i] + w.summary * bySummary[i] + w.keywords * Math.min(byKeywords[i], KEYWORD_CAP),
        );
    };

    const likeScores = (named) => {
        const n = position.get(named.id);
        const w = WEIGHTS.like;
        const namedTags = flags(numbered[n]);
        const namedKinds = flags(kindIds[n]);
        const byTags = standardize(vectors.map((v) => dot(v.tags, vectors[n].tags)));
        const bySummary = standardize(vectors.map((v) => dot(v.summary, vectors[n].summary)));
        const byRareTags = standardize(
            numbered.map((list, i) => list.reduce((sum, t) => sum + namedTags[t] * squared[t], 0) / tagWeight[i]),
        );
        const byGenres = standardize(
            kindIds.map((list) => {
                const shared = list.reduce((sum, t) => sum + namedKinds[t], 0);
                return shared / (list.length + kindIds[n].length - shared || 1);
            }),
        );
        return games.map(
            (_, i) =>
                w.tags * byTags[i] +
                w.summary * bySummary[i] +
                w.rareTags * byRareTags[i] +
                w.genres * byGenres[i] -
                (isSameSeries(titles[i], titles[n]) ? WEIGHTS.sameSeries : 0),
        );
    };

    // affinity: the member's genre taste from recommend.js; empty for visitors.
    const search = (q, { affinity = new Map(), limit = 10 } = {}) => {
        const request = parseQuery(q, games, joinedTitles);
        const text = request.text && textScores(request.text);
        const like = request.like && likeScores(request.like);
        const timed = request.maxHours !== null || request.minHours !== null;

        const scored = games.map((game, i) => {
            const [t, l] = [text ? text[i] : 0, like ? like[i] : 0];
            const relevance =
                text && like ? (WEIGHTS.balance * (t + l)) / 2 + (1 - WEIGHTS.balance) * Math.min(t, l) : t + l;
            const fit = fitScore({ genre: game.genres, averageRating: game.rating / 20 }, affinity);
            return { game, score: relevance + WEIGHTS.fit * fit };
        });
        scored.sort((a, b) => b.score - a.score || a.game.id - b.game.id);

        const named = request.like && titles[position.get(request.like.id)];
        const others = request.like
            ? scored.filter(({ game }) => !isEdition(titles[position.get(game.id)], named))
            : scored;
        return {
            request,
            results: others
                .filter(({ game }) => !timed || (game.hours !== null && fitsHours(game.hours, request)))
                .slice(0, limit),
            // Never mixed into the ranking: we can't tell whether these meet the limit.
            unknownLength: timed ? others.filter(({ game }) => game.hours === null).slice(0, 5) : [],
        };
    };

    return { search, keywordScores, games, tags, rarity, uses, position, embed };
};

export const packVector = (v) => Int8Array.from(v, (x) => Math.round(Math.max(-1, Math.min(1, x)) * 127));
export const unpackVector = (bytes) => normalize(Float32Array.from(bytes));
