import axios from 'axios';
import { trackRequest } from './pendingRequests';
import { RETRY_DELAYS_MS, jitter, serverAnswered, shouldRetry, wait } from './retry';

const api = axios.create({
    baseURL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api', // Fallback to local for dev if safely needed, but env file should handle it.
    headers: {
        'Content-Type': 'application/json',
    },
});

// Interceptor to add token to requests
api.interceptors.request.use(
    (config) => {
        if (typeof window !== 'undefined') {
            const token = localStorage.getItem('token');
            if (token) {
                config.headers['x-auth-token'] = token;
            }
        }
        // Start timing the request; the response interceptors below stop it. A retry keeps the original
        // timer, so the "server is waking up" notice covers the whole wait.
        if (!config.background) config.finishTracking ??= trackRequest();
        return config;
    },
    (error) => Promise.reject(error)
);

api.interceptors.response.use(
    (response) => {
        response.config.finishTracking?.();
        serverAnswered();
        return response;
    },
    async (error) => {
        const { config } = error;
        const attempt = config?.retryAttempt ?? 0;
        if (shouldRetry(error) && attempt < RETRY_DELAYS_MS.length) {
            const released = await wait(jitter(RETRY_DELAYS_MS[attempt]), config.signal);
            // Going early because the server answered another request doesn't use up an attempt.
            return api.request({ ...config, retryAttempt: released ? attempt : attempt + 1 });
        }
        config?.finishTracking?.();
        return Promise.reject(error);
    }
);

export default api;
