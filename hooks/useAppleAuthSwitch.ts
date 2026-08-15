/**
 * useAppleAuthFlow — single switch between the two Apple Sign-In implementations.
 *
 *   - "native": expo-apple-authentication (useAppleAuth) — the production default,
 *     and the supported/fastest path on iOS.
 *   - "web":    Supabase OAuth in an in-app browser (useAppleAuthWeb) — useful for
 *     comparison and for Android later.
 *
 * Flip APPLE_AUTH_MODE to switch everywhere (login + signup) at once. Both hooks
 * are always invoked to satisfy the rules of hooks; only the selected one's
 * `signInWithApple` is ever called, so the other is inert.
 */

import { useAppleAuth } from "./useAppleAuth";
import { useAppleAuthWeb } from "./useAppleAuthWeb";

export type AppleAuthMode = "native" | "web";

// 👇 The switch. Change to "web" to test the Supabase OAuth flow in dev.
export const APPLE_AUTH_MODE: AppleAuthMode = "native";

export function useAppleAuthFlow() {
  const native = useAppleAuth();
  const web = useAppleAuthWeb();

  return APPLE_AUTH_MODE === "web" ? web : native;
}
