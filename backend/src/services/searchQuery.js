// Reads a plain-English game request with fixed rules: "something like Stardew but with combat, under 20 hours"
// becomes { like: <Stardew Valley>, text: "with combat", maxHours: 20, minHours: null }.
// Anything the rules don't recognise stays in `text`, which is what gets compared by meaning.
import { words } from './keywordSearch.js';

const ROMAN = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9' };
const SHORT_NAMES = { gta: 'grand theft auto', botw: 'breath of the wild', civ: 'civilization', cod: 'call of duty' };

export const titleWords = (title) => words(title).map((w) => ROMAN[w] ?? w);

const NUMBER = String.raw`(\d+(?:\.\d+)?)`;
const HOURS = String.raw`\s*(?:h|hrs?|hours?)\b(?:\s+long)?`;
const MAX = new RegExp(
    String.raw`(?:that (?:takes?|is|are)\s+)?(?:under|less than|below|at most|up to|within|max(?:imum)?|shorter than|no more than)\s+${NUMBER}${HOURS}`,
    'i',
);
const MIN = new RegExp(
    String.raw`(?:that (?:takes?|is|are)\s+)?(?:over|more than|above|at least|longer than|min(?:imum)?)\s+${NUMBER}${HOURS}`,
    'i',
);
const LIKE =
    /\b(?:(?:something|anything|games?|a game)\s+)?(?:like|similar to)\s+(.+?)(?=\s*(?:\bbut\b|\bwith\b|\bexcept\b|\bon\b|\bset in\b|\bwhere\b|\bwithout\b|$))/i;

// The game whose title contains the words in order, side by side. An exact title wins, then the best-known game
// (the catalogue is ordered by how many people rated each game).
// titles: titleWords(game.title).join(' ') for each game, worked out once by the caller because this runs per search.
export const findByTitle = (name, games, titles = games.map((g) => titleWords(g.title).join(' '))) => {
    const wanted = words(name).flatMap((w) => (SHORT_NAMES[w] ?? ROMAN[w] ?? w).split(' '));
    if (wanted.length === 0) return null;
    const needle = ` ${wanted.join(' ')} `;
    let best = null;
    let bestRank = 0;
    for (const [i, game] of games.entries()) {
        const title = ` ${titles[i]} `;
        const rank = title === needle ? 2 : title.includes(needle) ? 1 : 0;
        if (rank > bestRank) [best, bestRank] = [game, rank];
    }
    return best;
};

export const parseQuery = (q, games, titles) => {
    let text = q;
    const take = (pattern) => {
        const match = text.match(pattern);
        if (match) text = text.replace(match[0], ' ');
        return match ? Number(match[1]) : null;
    };
    const maxHours = take(MAX);
    const minHours = take(MIN);

    let like = null;
    const mention = text.match(LIKE);
    if (mention) {
        // Some titles contain a comma ("Papers, Please"), so try the whole phrase before stopping at one.
        const name = [mention[1], mention[1].split(',')[0]].find((n) => (like = findByTitle(n, games, titles)));
        if (name) {
            const lead = mention[0].slice(0, mention[0].length - mention[1].length);
            text = text.replace(lead + name, ' ').replace(/\bbut\b/i, ' ');
        }
    }
    text = text
        .replace(/\s+/g, ' ')
        .replace(/^[\s,.]+|[\s,.]+$/g, '')
        .replace(/\s+,/g, ',');
    return { like, text, maxHours, minHours };
};
