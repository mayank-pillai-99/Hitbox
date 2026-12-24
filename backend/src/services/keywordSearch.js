// Plain keyword ranking (Okapi BM25) over the search catalogue. It is one ingredient of semantic search and,
// on its own, the baseline that eval/run.js compares against. Pure: no database, no network.

const K1 = 1.2;
const B = 0.75;

// Words that say nothing about the game being asked for.
const STOP = new Set(
    (
        'a an and are as at be but by can for from game games go has have i in into is it its like me more my no not of ' +
        'on one or play playing similar so some something than that the their them there these they this to under up ' +
        'over less want was we what when where which who will with without would you your hour hours about'
    ).split(' '),
);

const PLAIN = /^[\x20-\x7e]*$/;
// Plain ASCII, which is most text here, has nothing to fold; skipping it halves the time to build the index.
export const foldAccents = (text) => (PLAIN.test(text) ? text : text.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));

// Folds accents, case and simple plurals, so "Pokémon" matches "pokemon" and "puzzles" matches "puzzle".
export const words = (text) =>
    foldAccents(text)
        .toLowerCase()
        .replace(/['’]/g, '')
        .match(/[a-z0-9]+/g) ?? [];

const stem = (word) => (word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word);

export const terms = (text) =>
    words(text)
        .filter((w) => !STOP.has(w))
        .map(stem);

// docs: strings. Returns a function: query -> Float64Array of scores, one per doc.
export const buildKeywordIndex = (docs) => {
    const postings = new Map(); // term -> [[doc, count], ...]
    const lengths = docs.map((doc, i) => {
        const counts = new Map();
        const list = terms(doc);
        for (const t of list) counts.set(t, (counts.get(t) ?? 0) + 1);
        for (const [t, n] of counts) {
            if (!postings.has(t)) postings.set(t, []);
            postings.get(t).push([i, n]);
        }
        return list.length;
    });
    const average = lengths.reduce((a, b) => a + b, 0) / Math.max(1, docs.length);

    return (query) => {
        const scores = new Float64Array(docs.length);
        for (const t of new Set(terms(query))) {
            const list = postings.get(t);
            if (!list) continue;
            const idf = Math.log(1 + (docs.length - list.length + 0.5) / (list.length + 0.5));
            for (const [i, n] of list) {
                scores[i] += (idf * n * (K1 + 1)) / (n + K1 * (1 - B + (B * lengths[i]) / average));
            }
        }
        return scores;
    };
};
