import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AxiosError } from 'axios';
import api from '@/utils/api';
import { oldestPendingSince, resetPendingRequests } from '@/utils/pendingRequests';
import { RETRY_DELAYS_MS } from '@/utils/retry';

// Answers each request with the next scripted reply; the last one repeats.
let replies;
let sent;
const adapter = async (config) => {
    const reply = replies[Math.min(sent++, replies.length - 1)];
    if (reply === 'network') throw new AxiosError('Network Error', 'ERR_NETWORK', config);
    const response = { status: 200, headers: {}, config, ...reply };
    if (response.status >= 400) throw new AxiosError('failed', 'ERR', config, null, response);
    return response;
};

const EDGE_429 = { status: 429, data: 'Too Many Requests' };
const OK = { data: { ok: true } };
const MAX_WAIT = RETRY_DELAYS_MS.reduce((a, b) => a + b, 0) * 1.2;

// Settles the promise while fake time runs, without an unhandled rejection in between.
const settle = async (promise, ms = MAX_WAIT) => {
    const outcome = promise.then((res) => ({ data: res.data }), (error) => ({ error }));
    await vi.advanceTimersByTimeAsync(ms);
    return outcome;
};

beforeEach(() => {
    vi.useFakeTimers();
    resetPendingRequests();
    sent = 0;
});
afterEach(() => vi.useRealTimers());

describe('retrying while the server wakes', () => {
    it.each([
        ['a 429 from the host', EDGE_429],
        ['a 503 from the host', { status: 503, data: '' }],
        ['a rejection the browser cannot read', 'network'],
    ])('recovers from %s', async (_name, failure) => {
        replies = [failure, failure, OK];
        expect(await settle(api.get('/x', { adapter }))).toEqual({ data: { ok: true } });
        expect(sent).toBe(3);
    });

    it('gives up after about 90 seconds and reports the error', async () => {
        replies = [EDGE_429];
        const { error } = await settle(api.get('/x', { adapter }));
        expect(error.response.status).toBe(429);
        expect(sent).toBe(RETRY_DELAYS_MS.length + 1);
        expect(oldestPendingSince()).toBeNull();
    });

    it('counts as one pending request throughout, so the waking notice shows', async () => {
        replies = [EDGE_429, EDGE_429, OK];
        const started = Date.now();
        const promise = api.get('/x', { adapter });
        await vi.advanceTimersByTimeAsync(5000);
        expect(oldestPendingSince()).toBe(started);
        await settle(promise);
        expect(oldestPendingSince()).toBeNull();
    });

    it.each([
        ["Hitbox's own rate limit", { status: 429, data: { message: 'Too many requests.' } }],
        ['a failure Hitbox explains', { status: 502, data: { message: 'Game data provider is unavailable.' } }],
        ['a missing page', { status: 404, data: { message: 'Not found' } }],
    ])('does not repeat %s', async (_name, reply) => {
        replies = [reply];
        const { error } = await settle(api.get('/x', { adapter }));
        expect(error.response.status).toBe(reply.status);
        expect(sent).toBe(1);
    });

    it('never repeats a write', async () => {
        replies = ['network', OK];
        const { error } = await settle(api.post('/reviews', {}, { adapter }));
        expect(error.code).toBe('ERR_NETWORK');
        expect(sent).toBe(1);
    });

    it('stops waiting as soon as the server answers another request', async () => {
        replies = [EDGE_429, OK];
        const first = api.get('/x', { adapter });
        await vi.advanceTimersByTimeAsync(100);
        await settle(api.get('/y', { adapter }), 0);
        expect(await settle(first, 0)).toEqual({ data: { ok: true } });
        expect(sent).toBe(3);
    });

    it('stops at once when the request is cancelled between attempts', async () => {
        replies = [EDGE_429, OK];
        const controller = new AbortController();
        const promise = api.get('/x', { adapter, signal: controller.signal });
        await vi.advanceTimersByTimeAsync(1000);
        controller.abort();
        const { error } = await settle(promise, 0);
        expect(error.code).toBe('ERR_CANCELED');
        expect(sent).toBe(1);
        expect(oldestPendingSince()).toBeNull();
    });
});
