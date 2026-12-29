import { definePluginSettings } from "@api/Settings";
import { OptionType } from "@utils/types";

import type { MbtiType, Session, Tally, TokenResponse } from "./types";

// The browser extension can't listen on a port, so there the login returns to Discord itself
const REDIRECT_URL = IS_WEB ? `${location.origin}/app?mbtidb=1` : "http://localhost:54545/mbtidb-callback";
const TALLY_TTL = 5 * 60_000;
const ERROR_TTL = 30_000;
const BATCH_DELAY = 50;
const BATCH_SIZE = 100;

export const settings = definePluginSettings({
    supabaseUrl: {
        type: OptionType.STRING,
        description: "Supabase project URL",
        default: "https://ufszjazvqbvkcdnfbxjy.supabase.co",
        onChange: resetProject
    },
    anonKey: {
        type: OptionType.STRING,
        description: "Supabase publishable (anon) key",
        default: "sb_publishable_YIwM03d8wsJOHDJ3D-d3_w_ApupFvfd",
        onChange: resetProject
    }
}).withPrivateSettings<{ session?: Session; codeVerifier?: string; }>();

// ---------- HTTP ----------

class ApiError extends Error {
    constructor(public status: number, message: string) {
        super(message);
    }
}

async function request<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set("apikey", settings.store.anonKey);
    if (token) headers.set("Authorization", `Bearer ${token}`);
    if (init.body) headers.set("Content-Type", "application/json");

    const base = settings.store.supabaseUrl.replace(/\/+$/, "");
    const res = await fetch(base + path, { ...init, headers });
    const text = await res.text();

    if (!res.ok) {
        let message = text;
        try {
            const body = JSON.parse(text);
            message = body.message ?? body.msg ?? body.error_description ?? text;
        } catch { /* not JSON */ }
        throw new ApiError(res.status, message || `HTTP ${res.status}`);
    }

    return (text ? JSON.parse(text) : undefined) as T;
}

// ---------- Auth (PKCE) ----------

const base64Url = (bytes: Uint8Array) =>
    btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

function saveSession(res: TokenResponse): Session {
    return settings.store.session = {
        access_token: res.access_token,
        refresh_token: res.refresh_token,
        expires_at: Math.floor(Date.now() / 1000) + res.expires_in
    };
}

const requestToken = (grant: "pkce" | "refresh_token", body: object) =>
    request<TokenResponse>(`/auth/v1/token?grant_type=${grant}`, { method: "POST", body: JSON.stringify(body) });

/** Returns the URL to open in the browser */
export async function startLogin(): Promise<string> {
    const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
    settings.store.codeVerifier = verifier;

    const params = new URLSearchParams({
        provider: "discord",
        redirect_to: REDIRECT_URL,
        code_challenge: base64Url(new Uint8Array(hash)),
        code_challenge_method: "s256"
    });
    return `${settings.store.supabaseUrl.replace(/\/+$/, "")}/auth/v1/authorize?${params}`;
}

const CHANNEL = "mbtidb-login";

// Runs in the login tab: hand the code to the tab that started the login, then close.
// The navigation entry keeps the original URL even if Discord has already rewritten it.
if (IS_WEB) {
    const landed = performance.getEntriesByType("navigation")[0]?.name ?? location.href;
    if (new URL(landed).searchParams.has("mbtidb")) {
        const channel = new BroadcastChannel(CHANNEL);
        channel.postMessage(landed);
        channel.close();
        window.close();
    }
}

/** Browser only: resolves with the URL the login tab landed on */
export function waitForWebRedirect(): Promise<string> {
    return new Promise((resolve, reject) => {
        const channel = new BroadcastChannel(CHANNEL);
        const timer = setTimeout(() => {
            channel.close();
            reject(new Error("Login timed out, try again"));
        }, 5 * 60_000);

        channel.onmessage = ({ data }) => {
            clearTimeout(timer);
            channel.close();
            resolve(data);
        };
    });
}

/** Takes the URL Supabase redirected to */
export async function finishLogin(pastedUrl: string): Promise<void> {
    const params = new URL(pastedUrl.trim()).searchParams;
    const code = params.get("code");
    if (!code) throw new Error(params.get("error_description") ?? "No code in that URL");

    const verifier = settings.store.codeVerifier;
    if (!verifier) throw new Error("Press the login button first");

    saveSession(await requestToken("pkce", { auth_code: code, code_verifier: verifier }));
    delete settings.store.codeVerifier;
}

export function logout() {
    delete settings.store.session;
}

export const isLoggedIn = () => settings.store.session != null;

// Refresh tokens are single-use, so concurrent callers must share one refresh
let refreshing: Promise<string> | null = null;

async function getAccessToken(): Promise<string> {
    const { session } = settings.store;
    if (!session) throw new Error("Not logged in");
    if (session.expires_at - Date.now() / 1000 > 60) return session.access_token;

    refreshing ??= requestToken("refresh_token", { refresh_token: session.refresh_token })
        .then(res => saveSession(res).access_token)
        .catch(e => {
            // Only drop the session if Supabase rejected it, not on network errors or rate limits
            if (e instanceof ApiError && [400, 401, 403].includes(e.status)) logout();
            throw e;
        })
        .finally(() => refreshing = null);

    return refreshing;
}

// ---------- Tallies (cached and batched) ----------

const cache = new Map<string, { tally: Tally | null; expires: number; }>();
const inflight = new Map<string, Promise<Tally | null>>();
const listeners = new Set<(userId: string) => void>();
let batch: { ids: string[]; rows: Promise<Map<string, Tally>>; } | null = null;

function joinBatch(userId: string) {
    if (!batch || batch.ids.length >= BATCH_SIZE) {
        const ids: string[] = [];
        const rows = new Promise(resolve => setTimeout(resolve, BATCH_DELAY)).then(async () => {
            if (batch?.ids === ids) batch = null;
            const data = await request<Tally[]>(`/rest/v1/mbti_tallies?target_id=in.(${ids.join(",")})`);
            return new Map(data.map(t => [t.target_id, t]));
        });
        batch = { ids, rows };
    }
    batch.ids.push(userId);
    return batch.rows;
}

/** Synchronous cache read. undefined means not loaded yet, null means no votes */
export const peekTally = (userId: string) => cache.get(userId)?.tally;

export function getTally(userId: string): Promise<Tally | null> {
    const hit = cache.get(userId);
    if (hit && hit.expires > Date.now()) return Promise.resolve(hit.tally);

    const pending = inflight.get(userId);
    if (pending) return pending;

    const settle = (tally: Tally | null, ttl: number): Tally | null | Promise<Tally | null> => {
        // Invalidated while loading (e.g. a vote was cast): fetch again
        if (inflight.get(userId) !== load) return getTally(userId);

        inflight.delete(userId);
        cache.set(userId, { tally, expires: Date.now() + ttl });
        listeners.forEach(listener => listener(userId));
        return tally;
    };

    const load: Promise<Tally | null> = joinBatch(userId).then(
        rows => settle(rows.get(userId) ?? null, TALLY_TTL),
        e => {
            console.error("[mbtiDB] Failed to load tallies", e);
            return settle(hit?.tally ?? null, ERROR_TTL);
        }
    );
    inflight.set(userId, load);
    return load;
}

/** Called whenever a tally is (re)loaded. Returns an unsubscribe function */
export function subscribe(listener: (userId: string) => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
}

export function clearCache() {
    cache.clear();
    inflight.clear();
}

function resetProject() {
    logout();
    clearCache();
}

// ---------- Votes ----------

export async function getMyVote(targetId: string): Promise<MbtiType | null> {
    const token = await getAccessToken();
    const rows = await request<{ mbti_type: MbtiType; }[]>(
        `/rest/v1/mbti_votes?select=mbti_type&target_id=eq.${encodeURIComponent(targetId)}`, {}, token
    );
    return rows[0]?.mbti_type ?? null;
}

/** Casts or changes your vote and returns the fresh tally */
export async function castVote(targetId: string, type: MbtiType): Promise<Tally | null> {
    const token = await getAccessToken();
    await request<void>("/rest/v1/mbti_votes?on_conflict=voter_id,target_id", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({ target_id: targetId, mbti_type: type })
    }, token);

    // Expire but keep the old value, so badges don't flicker while reloading
    const old = cache.get(targetId);
    if (old) old.expires = 0;
    inflight.delete(targetId);
    return getTally(targetId);
}
