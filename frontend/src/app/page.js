import HomeView from './HomeView';
import { loadHomeSnapshot } from '@/utils/homeSnapshot';

// Vercel keeps the rendered page and serves it at once, then rebuilds it in the background when it is
// older than this. So the home page shows real data even while the API server sleeps.
export const revalidate = 300;
export const maxDuration = 60; // a sleeping API can take most of a minute to answer the rebuild

export default async function Page() {
    return <HomeView snapshot={await loadHomeSnapshot()} />;
}
