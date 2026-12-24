// Builds the three files semantic search loads besides the catalogue:
//   data/vocab.txt         the model's word pieces, one per line
//   data/embeddings.bin    the model's vectors, one byte per number instead of four
//   data/game-vectors.bin  two vectors per catalogue game (tags, summary), in catalogue order
// Download model.safetensors and tokenizer.json from https://huggingface.co/minishlab/potion-base-8M (MIT), then:
//   node scripts/build-embeddings.js path/to/model-folder
// Run it again after build-catalogue.js.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadEmbedder } from '../src/services/embedding.js';
import { embeddingTexts, packVector } from '../src/services/semanticRank.js';

const dir = process.argv[2];
if (!dir) throw new Error('Usage: node scripts/build-embeddings.js path/to/model-folder');
const data = (name) => new URL(`../data/${name}`, import.meta.url);

const pieces = Object.entries(JSON.parse(readFileSync(join(dir, 'tokenizer.json'), 'utf8')).model.vocab)
    .sort((a, b) => a[1] - b[1])
    .map(([piece]) => piece);

// safetensors: 8 bytes of header length, a JSON header, then the raw numbers.
const file = readFileSync(join(dir, 'model.safetensors'));
const start = 8 + Number(file.readBigUInt64LE(0));
const [rows, dims] = JSON.parse(file.subarray(8, start).toString()).embeddings.shape;
if (rows !== pieces.length) throw new Error(`${rows} vectors for ${pieces.length} word pieces`);
const values = new Float32Array(file.buffer.slice(file.byteOffset + start, file.byteOffset + start + rows * dims * 4));

const scales = new Float32Array(rows);
const table = new Int8Array(rows * dims);
for (let r = 0; r < rows; r++) {
    const row = values.subarray(r * dims, (r + 1) * dims);
    scales[r] = row.reduce((max, x) => Math.max(max, Math.abs(x)), 0) / 127;
    if (scales[r] > 0) for (let d = 0; d < dims; d++) table[r * dims + d] = Math.round(row[d] / scales[r]);
}
writeFileSync(data('vocab.txt'), pieces.join('\n'));
writeFileSync(data('embeddings.bin'), Buffer.concat([Buffer.from(scales.buffer), Buffer.from(table.buffer)]));

const embed = loadEmbedder();
const games = JSON.parse(readFileSync(data('catalogue.json'), 'utf8'));
const vectors = games.flatMap((g) => {
    const texts = embeddingTexts(g);
    return [texts.tags, texts.summary].map((t) => Buffer.from(packVector(embed(t)).buffer));
});
writeFileSync(data('game-vectors.bin'), Buffer.concat(vectors));
console.log(`${rows} word pieces, ${games.length} games, ${dims} dimensions`);
