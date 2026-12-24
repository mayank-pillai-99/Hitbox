// Prints nDCG@10 for each ranker and saves the numbers the search page shows.
//   npm run eval              summary
//   npm run eval -- --all     every query as well
import { writeFileSync } from 'node:fs';
import { evaluate } from './evaluate.js';

const { results, ungraded, scored } = evaluate();
if (process.argv.includes('--all')) {
    console.table(
        scored.map(({ id, split, q, scores }) => ({
            id,
            split,
            q: q.slice(0, 50),
            ...Object.fromEntries(Object.entries(scores).map(([k, v]) => [k, Number(v.toFixed(2))])),
        })),
    );
}
console.table({ 'HELD BACK': results.test, ...results.byType, tuning: results.tune });
console.log(`95% range for the gain over keyword search: +${results.gainRange.join(' to +')}`);
console.log(`Better on ${results.better} held-back queries, worse on ${results.worse}. Ungraded results: ${ungraded}`);

const json = `${JSON.stringify(results, null, 4)}\n`;
writeFileSync(new URL('results.json', import.meta.url), json);
// The frontend deploys from its own folder, so it needs its own copy.
writeFileSync(new URL('../../frontend/src/data/searchEval.json', import.meta.url), json);
