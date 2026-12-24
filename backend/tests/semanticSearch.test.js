import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildKeywordIndex, terms } from '../src/services/keywordSearch.js';
import { findByTitle, parseQuery } from '../src/services/searchQuery.js';
import { createEmbedder, dot, tokenize } from '../src/services/embedding.js';
import { createReasons, tagName } from '../src/services/searchReasons.js';
import { evaluate } from '../eval/evaluate.js';
import { getSearchIndex } from '../src/services/searchIndex.js';

const games = [
    'The Legend of Zelda: Breath of the Wild',
    'Zelda II: The Adventure of Link',
    'Stardew Valley',
    "Baldur's Gate III",
    'Papers, Please',
    'Portal 2',
    'Portal',
    'Pokémon Red Version',
].map((title, id) => ({ id, title }));

describe('keyword search', () => {
    it('ignores filler words, accents and plurals', () => {
        expect(terms('A game like Pokémon with puzzles')).toEqual(['pokemon', 'puzzle']);
    });

    it('scores rare words above common ones and leaves non-matches at zero', () => {
        const score = buildKeywordIndex(['farming combat', 'combat racing', 'combat shooter', 'chess']);
        const [farming, racing, , chess] = score('farming combat');
        expect(farming).toBeGreaterThan(racing);
        expect(racing).toBeGreaterThan(0);
        expect(chess).toBe(0);
    });
});

describe('parseQuery', () => {
    const parse = (q) => {
        const { like, ...rest } = parseQuery(q, games);
        return { like: like?.title ?? null, ...rest };
    };

    it('splits the example from the brief into its parts', () => {
        expect(parse('something like Stardew but with combat, under 20 hours')).toEqual({
            like: 'Stardew Valley',
            text: 'with combat',
            maxHours: 20,
            minHours: null,
        });
    });

    it('reads other ways to give a length', () => {
        expect(parse('rpg over 50 hours')).toMatchObject({ text: 'rpg', minHours: 50, maxHours: null });
        expect(parse('puzzle game that takes less than 7.5 hrs')).toMatchObject({ text: 'puzzle game', maxHours: 7.5 });
        expect(parse('game about 2 brothers')).toMatchObject({ maxHours: null, minHours: null });
    });

    it('keeps a "like" it cannot place as ordinary text', () => {
        expect(parse('feels like flying')).toMatchObject({ like: null, text: 'feels like flying' });
    });

    it('handles commas and numerals in titles', () => {
        expect(parse('something like Papers, Please')).toMatchObject({ like: 'Papers, Please', text: '' });
        expect(parse("like Baldur's Gate 3")).toMatchObject({ like: "Baldur's Gate III" });
        expect(parse('games like Zelda, but short')).toMatchObject({ text: 'short' });
    });

    it('prefers an exact title, then the best-known game', () => {
        expect(findByTitle('Portal', games).title).toBe('Portal');
        expect(findByTitle('zelda', games).title).toBe('The Legend of Zelda: Breath of the Wild');
        expect(findByTitle('pokemon', games).title).toBe('Pokémon Red Version');
        expect(findByTitle('   ', games)).toBeNull();
    });
});

describe('embedding', () => {
    const vocab = new Map(['farm', '##ing', 'space', ','].map((p, i) => [p, i]));

    it('splits words into known pieces and skips words it cannot build', () => {
        expect(tokenize('Farming, spaceship farm', vocab)).toEqual([0, 1, 3, 0]);
    });

    it('averages the pieces into a unit vector, and gives zeros for nothing', () => {
        const embed = createEmbedder({
            vocab,
            table: Int8Array.from([100, 0, 0, 100, 0, 0, 0, 0]),
            scales: Float32Array.from([0.01, 0.01, 0, 0]),
            dims: 2,
        });
        const v = embed('farming');
        expect(v[0]).toBeCloseTo(Math.SQRT1_2);
        expect(v[1]).toBeCloseTo(Math.SQRT1_2);
        expect([...embed('???')]).toEqual([0, 0]);
    });
});

describe('semantic ranking over the real catalogue', () => {
    const index = getSearchIndex();
    const titles = (r) => r.map(({ game }) => game.title);

    it('finds meaning, not just shared words', () => {
        const { embed } = index;
        const closer = dot(embed('scary'), embed('horror')) - dot(embed('scary'), embed('racing'));
        expect(closer).toBeGreaterThan(0);
        expect(titles(index.search('games like Stardew Valley').results)).toContain('Graveyard Keeper');
    });

    it('never breaks an hour limit, and lists games of unknown length apart', () => {
        const { results, unknownLength } = index.search('rpg under 20 hours');
        expect(results).toHaveLength(10);
        expect(results.every(({ game }) => game.hours <= 20)).toBe(true);
        expect(unknownLength.length).toBeGreaterThan(0);
        expect(unknownLength.every(({ game }) => game.hours === null)).toBe(true);
    });

    it('leaves out the named game in every edition', () => {
        const { results } = index.search('something like Dark Souls');
        expect(titles(results).filter((t) => t.startsWith('Dark Souls'))).toEqual([]);
    });

    it("moves games of a member's favourite genre up", () => {
        const rpgs = (r) => r.filter(({ game }) => game.genres.includes('Role-playing (RPG)')).length;
        const plain = index.search('game with a great story').results;
        const personal = index.search('game with a great story', {
            affinity: new Map([['Role-playing (RPG)', 1]]),
        }).results;
        expect(rpgs(personal)).toBeGreaterThan(rpgs(plain));
    });
});

describe('reasons', () => {
    const index = getSearchIndex();
    const reasonFor = createReasons(index);
    const byTitle = (title) => index.games.find((g) => g.title === title);

    it('names the shared tags with the game asked about', () => {
        const { request } = index.search('games like Slay the Spire');
        const reason = reasonFor(byTitle('Monster Train'), request);
        expect(reason).toMatch(/^Shares .*deck-building.* with Slay the Spire\.$/);
    });

    it('cites a game the member rated highly, never one they disliked', () => {
        const { request } = index.search('games like Slay the Spire');
        const hades = { id: byTitle('Hades').id, title: 'Hades' };
        const taste = (rating) => ({ rated: [{ ...hades, rating }] });
        expect(reasonFor(byTitle('Dicey Dungeons'), request, taste(5))).toContain('You rated Hades 5/5: also');
        expect(reasonFor(byTitle('Dicey Dungeons'), request, taste(2))).not.toContain('Hades');
    });

    it('says so when the member already rated the game', () => {
        const game = byTitle('Hades');
        const { request } = index.search('roguelike');
        const rated = [{ id: game.id, title: 'Hades', rating: 3 }];
        expect(reasonFor(game, request, { rated })).toContain('You rated it 3/5');
    });

    it('only claims tags the game really has, for every result of every kind of query', () => {
        for (const q of ['cozy farming game', 'like Hades but turn-based', 'rhythm game with combat']) {
            const { request, results } = index.search(q);
            for (const { game } of results) {
                const own = new Set(index.tags[index.position.get(game.id)].map(tagName));
                const claimed =
                    reasonFor(game, request)
                        .match(/^Tagged (.+?)\./)?.[1]
                        .split(/, | and /) ?? [];
                const text = [...own].join(' | ');
                claimed.forEach((tag) => expect(text).toContain(tag));
            }
        }
    });

    it('shortens the genre names IGDB uses', () => {
        expect(tagName('Role-playing (RPG)')).toBe('RPG');
        expect(tagName("Hack and slash/Beat 'em up")).toBe('hack and slash');
        expect(tagName('MOBA')).toBe('MOBA');
    });
});

describe('published evaluation', () => {
    const { results, ungraded } = evaluate();
    const saved = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));

    it('matches what the code scores now (run `npm run eval` after changing the ranker)', () => {
        expect(saved('../eval/results.json')).toEqual(results);
        expect(saved('../../frontend/src/data/searchEval.json')).toEqual(results);
    });

    it('has a grade for every result it counts', () => {
        expect(ungraded).toBe(0);
        expect(results.test.queries).toBe(60);
    });
});
