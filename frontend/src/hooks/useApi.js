'use client';

import { useEffect, useState } from 'react';
import api from '@/utils/api';

// GET a path and track loading and error state. Changing `path` or `params`, or calling `reload()`,
// starts a new request, and a response that arrives after that is ignored, so a slow older request
// can't overwrite a newer one. Pass `enabled: false` to wait (for example until the user is known).
//
// - `loading` is true only until the first result for the current path and params arrives.
// - `reload()` keeps showing the previous data while it refetches (`refreshing` is true meanwhile),
//   so refreshing after an edit doesn't flash a skeleton or unmount the page.
//
// - `initialData` is data the page was already rendered with. It shows at once while a quiet refresh runs,
//   and stays if that refresh fails.
//
// Loading is derived from "the stored result belongs to a different request", rather than being set
// inside the effect, which keeps renders to a minimum.
export default function useApi(path, params, { enabled = true, initialData } = {}) {
    const [tick, setTick] = useState(0);
    const base = enabled && path ? `${path}?${JSON.stringify(params ?? {})}` : null;
    const key = base && `${base}#${tick}`;
    const [result, setResult] = useState(() =>
        initialData ? { base, key: null, data: initialData, error: null } : { base: null, key: null, data: null, error: null },
    );
    const hasInitialData = Boolean(initialData);

    useEffect(() => {
        if (!key) return;
        let cancelled = false;
        // Cancelling also stops the API client from retrying on behalf of a page the visitor has left.
        const controller = new AbortController();

        // `background` keeps the "server is waking up" notice away: the visitor isn't waiting for anything.
        api.get(path, { params, signal: controller.signal, background: hasInitialData })
            .then((res) => { if (!cancelled) setResult({ base, key, data: res.data, error: null }); })
            .catch((error) => {
                if (cancelled) return;
                setResult((previous) =>
                    hasInitialData && previous.base === base ? { ...previous, key } : { base, key, data: null, error },
                );
            });

        return () => { cancelled = true; controller.abort(); };
        // `params` is represented by `base`; listing the object itself would refetch on every render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);

    const hasResult = base !== null && result.base === base;
    return {
        data: hasResult ? result.data : null,
        error: hasResult ? result.error : null,
        loading: base !== null && !hasResult,
        refreshing: hasResult && result.key !== key,
        reload: () => setTick((t) => t + 1),
    };
}
