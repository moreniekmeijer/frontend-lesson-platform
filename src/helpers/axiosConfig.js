import axios from "axios";

export const refreshAxios = axios.create({
    baseURL: import.meta.env?.VITE_API_URL,
    withCredentials: true
});

let refreshPromise = null;

function setAuthorizationHeader(config, token) {
    if (!config.headers) {
        config.headers = {};
    }
    if (typeof config.headers.set === "function") {
        config.headers.set("Authorization", `Bearer ${token}`);
    } else {
        config.headers.Authorization = `Bearer ${token}`;
    }
}

function isAuthEndpoint(url = "") {
    return (
        url.includes("/auth/refresh") ||
        url.includes("/auth/authenticate") ||
        url.includes("/auth/logout")
    );
}

/**
 * Deduplicates concurrent refresh calls so only one /auth/refresh request is
 * in flight at a time, preventing refresh-token-rotation race conditions.
 */
export function refreshAccessToken() {
    if (!refreshPromise) {
        refreshPromise = refreshAxios
            .post("/auth/refresh", {})
            .then(response => {
                const newToken = response.data?.jwt;
                if (!newToken) {
                    const err = new Error("Missing jwt in refresh response");
                    err.isInvalidRefreshResponse = true;
                    throw err;
                }
                return newToken;
            })
            .finally(() => {
                refreshPromise = null;
            });
    }
    return refreshPromise;
}

export function setupAxiosInterceptors(getAccessToken, setAccessToken, clearAuth) {
    const requestInterceptor = axios.interceptors.request.use(config => {
        if (!config._retry) {
            const token = getAccessToken();
            if (token) {
                setAuthorizationHeader(config, token);
            }
        }

        config.withCredentials = true;
        return config;
    });

    const responseInterceptor = axios.interceptors.response.use(
        response => response,
        async error => {
            const originalRequest = error.config;

            if (originalRequest?.url?.includes("/auth/refresh")) {
                clearAuth();
                return Promise.reject(error);
            }

            if (
                error.response?.status === 401 &&
                originalRequest &&
                !originalRequest._retry &&
                !isAuthEndpoint(originalRequest.url)
            ) {
                originalRequest._retry = true;

                try {
                    const newToken = await refreshAccessToken();
                    setAccessToken(newToken);
                    setAuthorizationHeader(originalRequest, newToken);
                    return axios(originalRequest);
                } catch (refreshError) {
                    const status = refreshError?.response?.status;
                    if (
                        refreshError?.isInvalidRefreshResponse ||
                        status === 400 ||
                        status === 401 ||
                        status === 403
                    ) {
                        clearAuth();
                    }
                    return Promise.reject(refreshError);
                }
            }

            return Promise.reject(error);
        }
    );

    return () => {
        axios.interceptors.request.eject(requestInterceptor);
        axios.interceptors.response.eject(responseInterceptor);
    };
}