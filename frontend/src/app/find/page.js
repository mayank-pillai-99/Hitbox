import { Suspense } from 'react';
import PageShell from '@/components/ui/PageShell';
import { ListRowsSkeleton } from '@/components/ui/Skeleton';
import FindView from './FindView';

export const metadata = {
    title: 'Find a game',
    description: 'Describe the game you want in plain English and get ranked matches, each with a reason.',
};

export default function FindPage() {
    return (
        <Suspense fallback={<PageShell><ListRowsSkeleton /></PageShell>}>
            <FindView />
        </Suspense>
    );
}
