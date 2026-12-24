'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { SearchX, Sparkles } from 'lucide-react';
import PageShell from '@/components/ui/PageShell';
import SectionHeader from '@/components/ui/SectionHeader';
import EmptyState from '@/components/ui/EmptyState';
import ErrorState from '@/components/ui/ErrorState';
import GameCover from '@/components/ui/GameCover';
import { ListRowsSkeleton } from '@/components/ui/Skeleton';
import SearchScore from '@/components/SearchScore';
import { useAuth } from '@/context/AuthContext';
import useApi from '@/hooks/useApi';
import { formatHours } from '@/utils/format';
import scores from '@/data/searchEval.json';

const EXAMPLES = [
    'games like Slay the Spire',
    'something like Stardew but with combat, under 20 hours',
    'cozy farming game',
    'horror game under 8 hours',
];
const MIN_CHARS = 3;
const MAX_CHARS = 200;

// What the rules took from the request, so a misread one is easy to spot.
function Understood({ understood }) {
    const { like, text, minHours, maxHours } = understood;
    const parts = [
        like && `Like ${like.title}`,
        text && `"${text}"`,
        maxHours !== null && `Up to ${maxHours} hours`,
        minHours !== null && `At least ${minHours} hours`,
    ].filter(Boolean);
    return (
        <ul className="flex flex-wrap gap-2 mb-4" aria-label="How your request was read">
            {parts.map((part) => (
                <li key={part} className="label border border-line-strong px-2 py-1 text-fg break-words min-w-0">{part}</li>
            ))}
        </ul>
    );
}

function Result({ item, rank }) {
    const { game, hours, reason } = item;
    return (
        <li>
            <Link href={`/games/${game._id}`} className="panel panel-hover flex gap-4 p-3 group">
                {/* The title is right beside it, so screen readers skip the cover. */}
                <div className="w-16 sm:w-20 aspect-[3/4] shrink-0 self-start overflow-hidden" aria-hidden="true">
                    <GameCover src={game.coverImage} className="w-full h-full" />
                </div>
                <div className="min-w-0 flex-1">
                    <p className="label">
                        {rank && <span className="text-neon mr-2">#{rank}</span>}
                        {game.releaseYear} / {formatHours(hours)}
                    </p>
                    <h3 className="font-bold text-fg group-hover:text-neon mt-1 break-words">{game.title}</h3>
                    <p className="text-sm text-muted mt-1">{reason}</p>
                </div>
            </Link>
        </li>
    );
}

function Results({ q }) {
    const { user, loading: authLoading } = useAuth();
    // Waiting for the session avoids asking twice: once as a visitor, then again with the member's taste.
    const { data, loading, error, reload } = useApi('/search/describe', { q }, { enabled: !authLoading });

    if (error) return <ErrorState message="The search failed." onRetry={reload} />;
    if (authLoading || loading) return <ListRowsSkeleton count={5} />;

    return (
        <div>
            <Understood understood={data.understood} />
            <p className="text-sm text-muted mb-6">
                {data.personalized ? (
                    'Ranked with your ratings in mind.'
                ) : user ? (
                    'Rate a few games and this will take your taste into account.'
                ) : (
                    <><Link href="/login" className="text-fg underline hover:text-neon">Log in</Link> to have your ratings taken into account.</>
                )}
            </p>

            {data.results.length === 0 ? (
                <EmptyState icon={SearchX} title="Nothing fits">Try a longer time limit or describe the game differently.</EmptyState>
            ) : (
                <ol className="space-y-3">
                    {data.results.map((item, i) => <Result key={item.game.igdbId} item={item} rank={i + 1} />)}
                </ol>
            )}

            {data.unknownLength.length > 0 && (
                <section className="mt-10">
                    <SectionHeader tag="Not checked against your limit" title="Length unknown" />
                    <ul className="space-y-3">
                        {data.unknownLength.map((item) => <Result key={item.game.igdbId} item={item} />)}
                    </ul>
                </section>
            )}
        </div>
    );
}

export default function FindView() {
    const router = useRouter();
    const pathname = usePathname();
    const q = (useSearchParams().get('q') || '').trim().slice(0, MAX_CHARS);
    const valid = q.length >= MIN_CHARS;

    const search = (text) => router.push(`${pathname}?q=${encodeURIComponent(text)}`);

    return (
        <PageShell>
            <header className="mb-8 animate-fade-in-up">
                <p className="label text-neon">Search by description</p>
                <h1 className="display text-4xl sm:text-6xl mt-2">Describe your <span className="text-outline-lime">next game</span></h1>
                <p className="mt-4 text-lg text-muted max-w-2xl">
                    Name a game you like, a mood, a genre or how many hours you have. Searches 3,000 of the best-known games.
                </p>
            </header>

            <div className="grid lg:grid-cols-[minmax(0,1fr)_24rem] gap-8 items-start">
                <div className="min-w-0">
                    {/* Keyed by the query, so going back or picking an example also updates the box. */}
                    <SearchForm key={q} initial={q} onSearch={search} />
                    {/* On small screens the table is below the results, so its headline goes here. */}
                    <p className="mt-3 text-sm text-muted lg:hidden">
                        Scores {scores.test.semantic.toFixed(2)} against {scores.test.keyword.toFixed(2)} for keyword search.{' '}
                        <a href="#search-score" className="text-fg underline hover:text-neon">See the table</a>
                    </p>
                    {!valid && (
                        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Examples">
                            {EXAMPLES.map((example) => (
                                <li key={example}>
                                    <button
                                        onClick={() => search(example)}
                                        className="min-h-[44px] px-3 border border-line-strong text-sm text-left text-muted hover:border-neon hover:text-neon"
                                    >
                                        {example}
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                    {valid && <div className="mt-8"><Results key={q} q={q} /></div>}
                </div>
                <SearchScore />
            </div>
        </PageShell>
    );
}

function SearchForm({ initial, onSearch }) {
    const [value, setValue] = useState(initial);
    const typed = value.trim();
    return (
        <form
            role="search"
            aria-label="Describe a game"
            onSubmit={(e) => { e.preventDefault(); if (typed.length >= MIN_CHARS) onSearch(typed); }}
            className="flex flex-col sm:flex-row gap-3"
        >
            <label htmlFor="describe" className="sr-only">Describe the game you want</label>
            <input
                id="describe"
                type="text"
                value={value}
                maxLength={MAX_CHARS}
                onChange={(e) => setValue(e.target.value)}
                placeholder="Something like Hades but turn-based"
                className="field flex-1"
            />
            <button type="submit" disabled={typed.length < MIN_CHARS} className="btn-primary">
                <Sparkles className="w-4 h-4" aria-hidden="true" /> Find games
            </button>
        </form>
    );
}
