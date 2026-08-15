/**
 * Apple identity persistence.
 *
 * Apple only returns the user's email / full name on the FIRST authorization
 * per Apple ID per app. If that first response is ever discarded (e.g. a login
 * attempt is rejected because the account doesn't exist yet, then the user
 * signs up), Apple sends nothing the second time and we'd persist an empty
 * email.
 *
 * To avoid that we:
 *   1. Decode the identity-token JWT — its `email` claim is present on most
 *      sign-ins, not just the first — as the primary source.
 *   2. Cache whatever email/name we ever see in the iOS Keychain, keyed by the
 *      stable Apple identifier (`credential.user`). Keychain entries survive
 *      app uninstalls, so the value is recoverable even on a fresh install.
 */

import * as SecureStore from "expo-secure-store";

export interface StoredAppleIdentity {
    email: string | null;
    name: string | null;
}

// Defensive cap. If the native module isn't present in the running binary
// (e.g. JS reloaded but the app wasn't rebuilt after adding expo-secure-store),
// the SecureStore promise can hang forever. These calls are best-effort
// persistence and must NEVER stall the auth flow, so we race them against a
// short timeout and fall back to the provided value.
const SECURE_STORE_TIMEOUT_MS = 2000;

function withTimeout<T>(
    promise: Promise<T>,
    fallback: T,
): Promise<T> {
    return Promise.race([
        promise.catch(() => fallback),
        new Promise<T>(resolve =>
            setTimeout(
                () => resolve(fallback),
                SECURE_STORE_TIMEOUT_MS,
            ),
        ),
    ]);
}

interface AppleIdentityTokenClaims {
    email?: string;
    email_verified?: boolean | string;
    is_private_email?: boolean | string;
    sub?: string;
    [key: string]: unknown;
}

// SecureStore keys must match [A-Za-z0-9._-]; the Apple identifier already does,
// but hash-free namespacing keeps it readable and collision-free.
function storageKey(appleIdentifier: string): string {
    return `apple_identity.${appleIdentifier.trim()}`;
}

/**
 * Decode the payload of an Apple identity token (JWT). Returns null on any
 * malformed input — callers treat that as "no claims available".
 */
export function decodeAppleIdentityToken(
    identityToken: string | null | undefined,
): AppleIdentityTokenClaims | null {
    if (!identityToken) return null;

    try {
        const payload = identityToken.split(".")[1];
        if (!payload) return null;

        const normalized = payload
            .replace(/-/g, "+")
            .replace(/_/g, "/");

        const padded = normalized.padEnd(
            normalized.length +
                ((4 - (normalized.length % 4)) % 4),
            "=",
        );

        return JSON.parse(atob(padded)) as AppleIdentityTokenClaims;
    } catch (error) {
        console.warn(
            "[appleIdentityStore] Failed to decode identity token:",
            error,
        );
        return null;
    }
}

/** Read the cached identity for an Apple identifier, or null if none/unavailable. */
export async function getStoredAppleIdentity(
    appleIdentifier: string,
): Promise<StoredAppleIdentity | null> {
    if (!appleIdentifier?.trim()) return null;

    try {
        const raw = await withTimeout(
            SecureStore.getItemAsync(
                storageKey(appleIdentifier),
            ),
            null,
        );
        if (!raw) return null;

        const parsed = JSON.parse(raw) as StoredAppleIdentity;
        return {
            email: parsed.email ?? null,
            name: parsed.name ?? null,
        };
    } catch (error) {
        console.warn(
            "[appleIdentityStore] Failed to read stored identity:",
            error,
        );
        return null;
    }
}

/**
 * Persist email/name for an Apple identifier. Merges with any existing entry so
 * a later sign-in that only carries one field doesn't wipe the other. Never
 * throws — persistence is best-effort and must not break the auth flow.
 */
export async function saveAppleIdentity(
    appleIdentifier: string,
    identity: StoredAppleIdentity,
): Promise<void> {
    if (!appleIdentifier?.trim()) return;

    // Nothing useful to store.
    if (!identity.email && !identity.name) return;

    try {
        const existing = await getStoredAppleIdentity(appleIdentifier);

        const merged: StoredAppleIdentity = {
            email: identity.email ?? existing?.email ?? null,
            name: identity.name ?? existing?.name ?? null,
        };

        await withTimeout(
            SecureStore.setItemAsync(
                storageKey(appleIdentifier),
                JSON.stringify(merged),
            ),
            undefined,
        );
    } catch (error) {
        console.warn(
            "[appleIdentityStore] Failed to persist identity:",
            error,
        );
    }
}
