/**
 * Path v0.1 — compressed test-timing constants for local E2E testing.
 *
 * ⚠️  DEV/TEST USE ONLY.  Production timing is the default. Compressed
 * timing activates only when both:
 *   1. The Expo env var `EXPO_PUBLIC_PATH_TEST_TIMING` is set to "true"
 *      at build time.
 *   2. The backend env var `PATH_TEST_TIMING` is also "true" on the
 *      `create-path` deploy.
 *
 * Why two env vars: the backend controls when *days* unlock; the
 * frontend controls how *practices within a day* unlock. Both must be
 * flipped together for a coherent local E2E run.
 *
 * Compressed practice cadence:
 *   Echo unlocked immediately (same as production)
 *   Naming  → +30s (compresses 6h boost / 24h normal)
 *   Walking → +60s (compresses 12h boost / 48h normal)
 *
 * Compressed auto-complete window: 90s (compresses 12h boost / 72h normal).
 */

import Constants from "expo-constants";

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;

/**
 * Reads the EXPO_PUBLIC_PATH_TEST_TIMING flag. We check both `process.env`
 * (works at build time + most runtimes) and `Constants.expoConfig.extra`
 * (works at runtime via `app.config.js`) so the flag is picked up in any
 * standard Expo configuration.
 */
export function isPathTestTimingActive(): boolean {
  if (process.env.EXPO_PUBLIC_PATH_TEST_TIMING?.toLowerCase() === "true") {
    return true;
  }
  // deno-lint-ignore no-explicit-any
  const extra = (Constants as unknown as { expoConfig?: { extra?: any } })
    .expoConfig?.extra;
  return extra?.EXPO_PUBLIC_PATH_TEST_TIMING === "true" ||
    extra?.EXPO_PUBLIC_PATH_TEST_TIMING === true;
}

/** Compressed Day-N → offset-from-now schedule (matches backend). */
export const TEST_DAY_OFFSET_MS: readonly number[] = [
  0,
  2 * MINUTE_MS,
  4 * MINUTE_MS,
  6 * MINUTE_MS,
  8 * MINUTE_MS,
  10 * MINUTE_MS,
  12 * MINUTE_MS,
];

/** Compressed practice unlock interval (Echo→Naming, Naming→Walking). */
export const TEST_PRACTICE_INTERVAL_MS = 30 * SECOND_MS;

/** Compressed auto-complete window (used by callers that consume it). */
export const TEST_AUTO_COMPLETE_WINDOW_MS = 90 * SECOND_MS;
