import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOME_REQUESTS, loadHomeSnapshot } from '@/utils/homeSnapshot';

const ok = (data) => ({ ok: true, status: 200, json: async () => data });
const failed = (status) => ({ ok: false, status });

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
});

describe('loadHomeSnapshot', () => {
    it('loads every section, waiting out a server that is waking', async () => {
        let asleep = true;
        vi.stubGlobal('fetch', async (url) => (asleep ? failed(429) : ok(new URL(url).pathname)));
        const snapshot = loadHomeSnapshot();
        await vi.advanceTimersByTimeAsync(4000);
        asleep = false;
        await vi.advanceTimersByTimeAsync(5000);
        expect(Object.keys(await snapshot)).toEqual(Object.keys(HOME_REQUESTS));
        expect((await snapshot).stats).toBe('/api/stats');
    });

    it('throws when any section fails, so the last good page is kept', async () => {
        vi.stubGlobal('fetch', async (url) => (url.includes('/stats') ? failed(500) : ok({})));
        await expect(loadHomeSnapshot()).rejects.toThrow('/stats answered 500');
    });

    it('does not fail a build', async () => {
        vi.stubEnv('NEXT_PHASE', 'phase-production-build');
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.stubGlobal('fetch', async () => failed(500));
        expect(await loadHomeSnapshot()).toEqual({});
    });
});
