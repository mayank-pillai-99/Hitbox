// Turns text into a vector with a "static" embedding model: every word piece has a fixed vector, and a text is the
// average of its pieces. That is a table lookup, so it needs no ML runtime, unlike a transformer.
// The table is minishlab/potion-base-8M (MIT), shrunk to one byte per number by scripts/build-embeddings.js.
import { readFileSync } from 'node:fs';
import { foldAccents } from './keywordSearch.js';

const PIECE = /[a-z0-9]+|[^\sa-z0-9]/g; // words, and each punctuation mark on its own
const MAX_WORD = 100;

// The model's own WordPiece rules: lower-case, strip accents, then the longest known piece from the left.
export const tokenize = (text, vocab) => {
    const ids = [];
    const clean = foldAccents(text).toLowerCase();
    for (const word of clean.match(PIECE) ?? []) {
        const found = [];
        let start = 0;
        while (start < word.length && word.length <= MAX_WORD) {
            let end = word.length;
            let id;
            while (end > start && (id = vocab.get((start ? '##' : '') + word.slice(start, end))) === undefined) end--;
            if (id === undefined) break;
            found.push(id);
            start = end;
        }
        if (start === word.length) ids.push(...found); // a word with an unknown part is skipped whole
    }
    return ids;
};

export const dot = (a, b) => {
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
    return sum;
};

export const normalize = (v) => {
    const length = Math.sqrt(dot(v, v));
    return length ? v.map((x) => x / length) : v;
};

// table: Int8Array of vocab.size rows. scale: what one step of each row is worth.
export const createEmbedder =
    ({ vocab, table, scales, dims }) =>
    (text) => {
        const sum = new Float32Array(dims);
        for (const id of tokenize(text, vocab)) {
            for (let d = 0; d < dims; d++) sum[d] += table[id * dims + d] * scales[id];
        }
        return normalize(sum);
    };

export const loadEmbedder = (dir = new URL('../../data/', import.meta.url)) => {
    const pieces = readFileSync(new URL('vocab.txt', dir), 'utf8').split('\n');
    const file = readFileSync(new URL('embeddings.bin', dir));
    const rows = pieces.length;
    const dims = file.length / rows - 4; // each row: a 4-byte scale, then one byte per dimension
    const scales = new Float32Array(file.buffer.slice(file.byteOffset, file.byteOffset + rows * 4));
    const table = new Int8Array(file.buffer, file.byteOffset + rows * 4, rows * dims);
    return createEmbedder({ vocab: new Map(pieces.map((p, i) => [p, i])), table, scales, dims });
};
