// Deciding when to repeat an API request. The free-tier host sleeps when quiet, and while it wakes its
// edge can reject requests outright (429 or 5xx) instead of holding them, so a failure in the first
// minute or so often only means "not yet".

// Waits between attempts, about 90 seconds in all. They grow because the host throttles wake-ups, and
// asking more often can prolong that.
export const RETRY_DELAYS_MS = [3000, 6000, 12000, 20000, 25000, 25000];

export function shouldRetry(error) {
    const { config, response, code } = error;
    // Only GETs: repeating a write whose answer was lost could apply it twice.
    if (config?.method?.toLowerCase() !== 'get' || code === 'ERR_CANCELED') return false;
    // No readable response. The edge's rejections carry no CORS headers, so browsers may report them this way.
    if (!response) return true;
    // Hitbox's own errors are JSON with a message (its rate limit, or IGDB being down). Those are real
    // answers, and repeating a rate-limited request would make it worse. The edge's have no message.
    return [429, 502, 503, 504].includes(response.status) && !response.data?.message;
}

// Spreads each wait over 80% to 120%, so a page's requests don't all come back at the same instant.
export const jitter = (ms) => ms * (0.8 + Math.random() * 0.4);

const waiting = new Set();

// Call when the server has answered: requests still waiting to retry go now instead of sitting out their delay.
export const serverAnswered = () => [...waiting].forEach((release) => release(true));

// Resolves after `ms`, or sooner if the request is cancelled or the server answers someone else.
// The value is true only in that last case.
export const wait = (ms, signal) =>
    new Promise((resolve) => {
        if (signal?.aborted) return resolve(false);
        const finish = (answered) => {
            clearTimeout(timer);
            signal?.removeEventListener('abort', cancel);
            waiting.delete(finish);
            resolve(answered);
        };
        const cancel = () => finish(false);
        const timer = setTimeout(cancel, ms);
        signal?.addEventListener('abort', cancel);
        waiting.add(finish);
    });
