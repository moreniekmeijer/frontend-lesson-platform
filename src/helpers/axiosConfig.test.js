import test from "node:test";
import assert from "node:assert/strict";
import axios from "axios";
import { refreshAccessToken, refreshAxios, setupAxiosInterceptors } from "./axiosConfig.js";

function makeAxiosResponse(config, status, data = {}) {
    return {
        data,
        status,
        statusText: String(status),
        headers: {},
        config,
    };
}

function makeAxiosError(config, status, data = {}) {
    const error = new Error(`Request failed with status code ${status}`);
    error.config = config;
    error.response = makeAxiosResponse(config, status, data);
    error.isAxiosError = true;
    return error;
}

test("concurrent 401 responses trigger only one /auth/refresh and retry all requests with new token", async () => {
    let currentToken = "expired-token";
    let clearAuthCount = 0;
    let refreshCalls = 0;

    const originalAxiosAdapter = axios.defaults.adapter;
    const originalRefreshAdapter = refreshAxios.defaults.adapter;

    refreshAxios.defaults.adapter = async (config) => {
        refreshCalls += 1;
        await new Promise(resolve => setTimeout(resolve, 20));
        return makeAxiosResponse(config, 200, { jwt: "fresh-token" });
    };

    axios.defaults.adapter = async (config) => {
        const authHeader = typeof config.headers?.get === "function"
            ? config.headers.get("Authorization")
            : config.headers?.Authorization;

        if (authHeader !== "Bearer fresh-token") {
            throw makeAxiosError(config, 401);
        }

        return makeAxiosResponse(config, 200, { url: config.url, ok: true });
    };

    const cleanup = setupAxiosInterceptors(
        () => currentToken,
        (token) => { currentToken = token; },
        () => { clearAuthCount += 1; }
    );

    try {
        const results = await Promise.all([
            axios.get("/lessons/next"),
            axios.get("/styles"),
            axios.get("/styles/1"),
            axios.get("/styles/2"),
        ]);

        assert.equal(refreshCalls, 1);
        assert.equal(clearAuthCount, 0);
        assert.equal(currentToken, "fresh-token");
        assert.deepEqual(
            results.map(r => r.data.url),
            ["/lessons/next", "/styles", "/styles/1", "/styles/2"]
        );

        // Follow-up request uses updated token immediately without another refresh
        const followUp = await axios.get("/users/1");
        assert.equal(followUp.data.ok, true);
        assert.equal(refreshCalls, 1);
    } finally {
        cleanup();
        axios.defaults.adapter = originalAxiosAdapter;
        refreshAxios.defaults.adapter = originalRefreshAdapter;
    }
});

test("expired refresh token (401) calls clearAuth and rejects retried requests", async () => {
    let currentToken = "expired-token";
    let clearAuthCount = 0;

    const originalAxiosAdapter = axios.defaults.adapter;
    const originalRefreshAdapter = refreshAxios.defaults.adapter;

    refreshAxios.defaults.adapter = async (config) => {
        throw makeAxiosError(config, 401);
    };

    axios.defaults.adapter = async (config) => {
        throw makeAxiosError(config, 401);
    };

    const cleanup = setupAxiosInterceptors(
        () => currentToken,
        (token) => { currentToken = token; },
        () => { clearAuthCount += 1; }
    );

    try {
        await assert.rejects(axios.get("/lessons/next"));
        assert.equal(clearAuthCount, 1);
    } finally {
        cleanup();
        axios.defaults.adapter = originalAxiosAdapter;
        refreshAxios.defaults.adapter = originalRefreshAdapter;
    }
});

test("transient 500 on /auth/refresh does not call clearAuth", async () => {
    let currentToken = "expired-token";
    let clearAuthCount = 0;

    const originalAxiosAdapter = axios.defaults.adapter;
    const originalRefreshAdapter = refreshAxios.defaults.adapter;

    refreshAxios.defaults.adapter = async (config) => {
        throw makeAxiosError(config, 500);
    };

    axios.defaults.adapter = async (config) => {
        throw makeAxiosError(config, 401);
    };

    const cleanup = setupAxiosInterceptors(
        () => currentToken,
        (token) => { currentToken = token; },
        () => { clearAuthCount += 1; }
    );

    try {
        await assert.rejects(axios.get("/lessons/next"));
        assert.equal(clearAuthCount, 0);
    } finally {
        cleanup();
        axios.defaults.adapter = originalAxiosAdapter;
        refreshAxios.defaults.adapter = originalRefreshAdapter;
    }
});

test("401 on /auth/authenticate does not trigger token refresh or clearAuth", async () => {
    let clearAuthCount = 0;
    let refreshCalls = 0;

    const originalAxiosAdapter = axios.defaults.adapter;
    const originalRefreshAdapter = refreshAxios.defaults.adapter;

    refreshAxios.defaults.adapter = async (config) => {
        refreshCalls += 1;
        return makeAxiosResponse(config, 200, { jwt: "unexpected" });
    };

    axios.defaults.adapter = async (config) => {
        throw makeAxiosError(config, 401);
    };

    const cleanup = setupAxiosInterceptors(
        () => null,
        () => {},
        () => { clearAuthCount += 1; }
    );

    try {
        await assert.rejects(axios.post("/auth/authenticate", { email: "a@b.c", password: "wrong" }));
        assert.equal(refreshCalls, 0);
        assert.equal(clearAuthCount, 0);
    } finally {
        cleanup();
        axios.defaults.adapter = originalAxiosAdapter;
        refreshAxios.defaults.adapter = originalRefreshAdapter;
    }
});

test("concurrent refreshAccessToken calls share a single /auth/refresh request", async () => {
    let refreshCalls = 0;
    const originalRefreshAdapter = refreshAxios.defaults.adapter;

    refreshAxios.defaults.adapter = async (config) => {
        refreshCalls += 1;
        await new Promise(resolve => setTimeout(resolve, 15));
        return makeAxiosResponse(config, 200, { jwt: "silent-token" });
    };

    try {
        const [t1, t2] = await Promise.all([refreshAccessToken(), refreshAccessToken()]);
        assert.equal(refreshCalls, 1);
        assert.equal(t1, "silent-token");
        assert.equal(t2, "silent-token");
    } finally {
        refreshAxios.defaults.adapter = originalRefreshAdapter;
    }
});
