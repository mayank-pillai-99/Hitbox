// Loads the search catalogue from data/ and builds the index, once, the first time it is needed.
// Loading at startup would slow every cold start for a page most visits don't open.
import { readFileSync } from 'node:fs';
import { loadEmbedder } from './embedding.js';
import { buildSearchIndex, unpackVector } from './semanticRank.js';

const data = (name) => new URL(`../../data/${name}`, import.meta.url);
let index;

export const getSearchIndex = () => {
    if (index) return index;
    const games = JSON.parse(readFileSync(data('catalogue.json'), 'utf8'));
    const file = readFileSync(data('game-vectors.bin'));
    const bytes = new Int8Array(file.buffer, file.byteOffset, file.length);
    const dims = bytes.length / games.length / 2;
    if (!Number.isInteger(dims)) throw new Error('game-vectors.bin does not match catalogue.json: rebuild it');
    const vectors = games.map((_, i) => ({
        tags: unpackVector(bytes.subarray(2 * i * dims, (2 * i + 1) * dims)),
        summary: unpackVector(bytes.subarray((2 * i + 1) * dims, (2 * i + 2) * dims)),
    }));
    index = buildSearchIndex({ games, vectors, embed: loadEmbedder() });
    return index;
};
