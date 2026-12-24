// Builds data/catalogue.json, the games semantic search can return, from IGDB.
// Run from backend/ with the usual .env:  node scripts/build-catalogue.js
// One game per line, so a rebuild gives a readable diff.
import { writeFileSync } from 'node:fs';
import igdb from '../src/lib/igdb.js';
import { mapIGDBGame } from '../src/lib/mappers.js';
import { buildCatalogueQuery } from '../src/services/igdbQuery.js';
import { fetchTimes } from '../src/services/timeToBeat.service.js';

const SIZE = 3000;
const PAGE = 500;
const OUT = new URL('../data/catalogue.json', import.meta.url);

// IGDB keywords about shops, awards and technology rather than the game itself.
const NOISE =
    /steam|playstation|xbox|nintendo|kinect|achievement|trophies|trading card|award|e3 |pax |gamescom|digital distribution|bink|soundtrack release|cloud|downloadable|greatest hits|games on demand|backwards compat|60 fps|dolby|high definition|available on|ea app|been here before|protagonist.s name|platform exclusive|wasd|controller support|video game characters|polygonal|voice acting|difficulty level|instant kill|licensed game|easter egg|leaderboard|auto-sav|luna|google|metacritic|ps\d|unlockable|pegi|esrb|popular/i;

const names = (rows) => (rows ?? []).map((r) => r.name);

const rows = [];
for (let offset = 0; offset < SIZE; offset += PAGE) {
    const { data } = await igdb.post('/games', buildCatalogueQuery({ limit: PAGE, offset }));
    rows.push(...data);
}

// Rating counts tie, so a game can appear on two pages.
const unique = [...new Map(rows.map((r) => [r.id, r])).values()];
const hours = await fetchTimes(unique.map((r) => r.id));

const games = unique.map((row) => {
    const game = mapIGDBGame(row);
    return {
        id: game.igdbId,
        title: game.title,
        year: new Date(game.releaseDate).getUTCFullYear(),
        cover: game.coverImage,
        rating: Math.round(row.total_rating ?? 0),
        hours: hours.get(row.id) ?? null,
        genres: game.genre,
        themes: names(row.themes),
        keywords: names(row.keywords).filter((k) => !NOISE.test(k)),
        modes: names(row.game_modes),
        views: names(row.player_perspectives),
        summary: row.summary.replace(/\s+/g, ' ').trim(),
    };
});

writeFileSync(OUT, `[\n${games.map((g) => JSON.stringify(g)).join(',\n')}\n]\n`);
console.log(`${games.length} games, ${games.filter((g) => g.hours !== null).length} with hours to beat`);
