import results from '@/data/searchEval.json';

const REPO = 'https://github.com/mayank-pillai-99/Hitbox/tree/main/backend/eval';
const ROWS = [
    ['All 60 queries', results.test],
    ['"Like X"', results.byType.like],
    ['"Like X, but Y"', results.byType.twist],
    ['A description', results.byType.describe],
    ['With an hour limit', results.byType.time],
];
const COLUMNS = [
    ['keyword', 'Keywords'],
    ['keywordWithRules', 'Keywords + rules'],
    ['semantic', 'This search'],
];

// How well the search does against plain keyword search, from the same numbers the backend's evaluation saved.
export default function SearchScore() {
    return (
        <section className="panel p-5" aria-labelledby="search-score">
            <h2 id="search-score" className="label text-neon scroll-mt-24">Does it work?</h2>
            <p className="mt-2 text-sm text-muted">
                Score from 0 to 1 for how good the top 10 results are (nDCG@10). Higher is better.
            </p>
            <div className="mt-4 overflow-x-auto">
                <table className="w-full text-sm">
                    <caption className="sr-only">nDCG@10 by kind of query for three ways of searching</caption>
                    <thead>
                        <tr className="border-b border-line-strong text-left align-bottom">
                            <th scope="col" className="label py-2 pr-2">Query</th>
                            {COLUMNS.map(([key, label]) => (
                                <th key={key} scope="col" className={`label py-2 pl-2 text-right ${key === 'semantic' ? 'text-neon' : ''}`}>{label}</th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {ROWS.map(([label, row], i) => (
                            <tr key={label} className={`border-b border-line ${i === 0 ? 'font-bold' : ''}`}>
                                <th scope="row" className="py-2 pr-2 text-left font-[inherit] text-fg">{label}</th>
                                {COLUMNS.map(([key]) => (
                                    <td key={key} className={`py-2 pl-2 text-right tabular-nums ${key === 'semantic' ? 'text-neon' : 'text-muted'}`}>
                                        {row[key].toFixed(2)}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <p className="mt-4 text-xs text-muted leading-relaxed">
                Measured on {results.test.queries} queries kept out of tuning: better than keywords on {results.better}, worse on{' '}
                {results.worse}. &ldquo;Rules&rdquo; adds the hour limit and leaves out the game you named. The answers were graded by an AI
                (Claude), not by players, without seeing which search found them. Your own taste isn&rsquo;t part of the score.{' '}
                <a href={REPO} target="_blank" rel="noreferrer" className="text-fg underline hover:text-neon">Queries, grades and script</a>
            </p>
        </section>
    );
}
