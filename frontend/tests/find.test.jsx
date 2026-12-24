import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';

const calls = [];
let impl;
vi.mock('@/utils/api', () => ({
    default: {
        get: (...args) => {
            calls.push(args);
            return impl(...args);
        },
    },
}));

const push = vi.fn();
let query = '';
vi.mock('next/navigation', () => ({
    useRouter: () => ({ push, replace: push }),
    usePathname: () => '/find',
    useSearchParams: () => new URLSearchParams(query),
}));
let auth;
vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth }));

const { default: FindView } = await import('@/app/find/FindView');
const { default: results } = await import('@/data/searchEval.json');

const item = (id, title, hours) => ({
    game: { _id: id, igdbId: id, title, releaseYear: 2020, coverImage: null },
    hours,
    reason: `Reason for ${title}.`,
});
const answer = {
    understood: { like: { igdbId: 1, title: 'Stardew Valley' }, text: 'with combat', minHours: null, maxHours: 20 },
    personalized: false,
    results: [item(1, 'Moonlighter', 17.5), item(2, 'Tunic', 18)],
    unknownLength: [item(3, 'Dark Cloud', null)],
};

describe('find page', () => {
    beforeEach(() => {
        calls.length = 0;
        push.mockClear();
        query = '';
        auth = { user: null, loading: false, logout: () => {} };
        impl = () => Promise.resolve({ data: answer });
    });

    it('asks nothing until there is a query, and shows the measured table', () => {
        render(<FindView />);
        expect(calls).toHaveLength(0);
        const row = screen.getByRole('row', { name: /all 60 queries/i });
        expect(within(row).getByText(results.test.semantic.toFixed(2))).toBeInTheDocument();
        expect(within(row).getByText(results.test.keyword.toFixed(2))).toBeInTheDocument();
    });

    it('puts the submitted request in the URL', () => {
        render(<FindView />);
        fireEvent.change(screen.getByLabelText('Describe the game you want'), { target: { value: ' like Hades & co ' } });
        fireEvent.click(screen.getByRole('button', { name: /find games/i }));
        expect(push).toHaveBeenCalledWith('/find?q=like%20Hades%20%26%20co');
    });

    it('shows ranked games with reasons, how the request was read, and unknown lengths apart', async () => {
        query = 'q=something like Stardew but with combat, under 20 hours';
        render(<FindView />);
        expect(await screen.findByText('Reason for Moonlighter.')).toBeInTheDocument();
        expect(screen.getByText('Up to 20 hours')).toBeInTheDocument();
        expect(screen.getByText('Like Stardew Valley')).toBeInTheDocument();
        const unknown = screen.getByRole('heading', { name: 'Length unknown' }).closest('section');
        expect(within(unknown).getByText('Dark Cloud')).toBeInTheDocument();
        expect(within(unknown).queryByText('Tunic')).toBeNull();
    });

    it('waits for the session, so a member is not searched for as a visitor first', () => {
        query = 'q=cozy farming game';
        auth = { user: null, loading: true, logout: () => {} };
        render(<FindView />);
        expect(calls).toHaveLength(0);
    });

    it('offers a retry when the search fails', async () => {
        query = 'q=cozy farming game';
        impl = () => Promise.reject(new Error('down'));
        render(<FindView />);
        expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    });
});
