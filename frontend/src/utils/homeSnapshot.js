// The home page's data, loaded on the server so the page can be cached with it.

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api';
const DEADLINE_MS = 50_000;
const RETRY_WAIT_MS = 5_000;

// Shared with HomeView, so the snapshot answers exactly the requests the page makes.
export const HOME_REQUESTS = {
    trending: ['/games/trending', { limit: 6 }],
    lists: ['/lists/discover', { sort: 'popular', limit: 3 }],
    members: ['/users', { limit: 3, sort: 'reviews' }],
    reviews: ['/reviews/recent', { limit: 5 }],
    stats: ['/stats'],
};

// A sleeping host may reject requests while it wakes, so keep asking until the deadline.
async function load([path, params], signal) {
    const query = params ? `?${new URLSearchParams(params)}` : '';
    for (;;) {
        const res = await fetch(`${API_URL}${path}${query}`, { signal });
        if (res.ok) return res.json();
        if (![429, 502, 503, 504].includes(res.status)) throw new Error(`${path} answered ${res.status}`);
        await new Promise((resolve) => setTimeout(resolve, RETRY_WAIT_MS));
    }
}

// Everything or an error. On a rebuild the error is the point: Next.js then keeps serving the last good
// page instead of caching an empty one. There is no last page during a build, so a build goes ahead
// without a snapshot and the browser loads the data itself.
export async function loadHomeSnapshot() {
    const signal = AbortSignal.timeout(DEADLINE_MS);
    try {
        const names = Object.keys(HOME_REQUESTS);
        const data = await Promise.all(names.map((name) => load(HOME_REQUESTS[name], signal)));
        return Object.fromEntries(names.map((name, i) => [name, data[i]]));
    } catch (error) {
        if (process.env.NEXT_PHASE !== 'phase-production-build') throw error;
        console.warn('Building the home page without a data snapshot:', error.message);
        return {};
    }
}
