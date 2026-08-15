/**
 * Path practice unlock-timing helpers.
 *
 * Mirrors the boost-aware schedule used by regular practice journeys
 * (see `constants/journey.ts` and `app/(main)/practices/index.tsx`):
 *
 *   Boost ACTIVE   → Echo at +0, Naming at +6h, Walking at +12h
 *   Boost INACTIVE → Echo at +0, Naming at +24h, Walking at +48h
 *
 * Path days reuse the same timing because the practice cadence is the
 * same experience inside or outside a Path — only the framing differs.
 *
 * Auto-complete window mirrors the existing logic too (12h boosted,
 * 72h otherwise) but is not consumed by the Path UI in v0.1; it's
 * exported here so future flows can opt in.
 */

import {
  isPathTestTimingActive,
  TEST_AUTO_COMPLETE_WINDOW_MS,
  TEST_PRACTICE_INTERVAL_MS,
} from "@/constants/pathTestTiming";
import type { PathPractice, PathPracticeDay } from "@/types/path";

const SECOND_MS = 1000;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Interval between consecutive practices (Echo→Naming, Naming→Walking).
 *
 * Production:
 *   Boost ACTIVE   → 6h
 *   Boost INACTIVE → 24h
 *
 * Test mode (`EXPO_PUBLIC_PATH_TEST_TIMING=true`):
 *   Both boost states → 30s (compressed for local E2E).
 */
export function getPracticeIntervalMs(isBoostActive: boolean): number {
  if (isPathTestTimingActive()) return TEST_PRACTICE_INTERVAL_MS;
  return isBoostActive ? 6 * HOUR_MS : 24 * HOUR_MS;
}

/**
 * Window after the reflection lands before unfinished practices auto-complete.
 * Compressed to 90s in test mode.
 */
export function getAutoCompleteWindowMs(isBoostActive: boolean): number {
  if (isPathTestTimingActive()) return TEST_AUTO_COMPLETE_WINDOW_MS;
  return isBoostActive ? 12 * HOUR_MS : 72 * HOUR_MS;
}

/**
 * One reflection row from the database (post Path-day delivery).
 */
export interface PathPracticeReflectionRow {
  id: string;
  journey_day: number | null;
  practice_day_0: string | null;
  practice_day_1: string | null;
  practice_day_2: string | null;
  practices_theme: string | null;
  status: string | null;
  created_at: string | null;
}

/** Practice progress row for completion-tracking. */
export interface PracticeProgressRow {
  reflection_id: string;
  practice_index: number; // 0 = Echo, 1 = Naming, 2 = Walking
  first_completed_at: string;
  completion_count: number;
}

const PRACTICE_NAMES: PathPractice["name"][] = ["Echo", "Naming", "Walking"];

/**
 * Format a milliseconds duration as a short "in N seconds / minutes /
 * hours / days" label. Seconds resolution is reached only under compressed
 * test timing — production deltas are always ≥ 1 hour.
 */
export function formatRelativeUnlock(deltaMs: number): string {
  if (deltaMs <= 0) return "any moment";
  if (deltaMs < 60 * SECOND_MS) {
    const seconds = Math.max(1, Math.ceil(deltaMs / SECOND_MS));
    return `in ${seconds} second${seconds === 1 ? "" : "s"}`;
  }
  if (deltaMs >= DAY_MS) {
    const days = Math.ceil(deltaMs / DAY_MS);
    return `in ${days} day${days === 1 ? "" : "s"}`;
  }
  if (deltaMs >= HOUR_MS) {
    const hours = Math.ceil(deltaMs / HOUR_MS);
    return `in ${hours} hour${hours === 1 ? "" : "s"}`;
  }
  const minutes = Math.max(1, Math.ceil(deltaMs / (60 * 1000)));
  return `in ${minutes} minute${minutes === 1 ? "" : "s"}`;
}

/**
 * Derive the full per-practice state for a single Path day. Pure: takes the
 * reflection row + completion progress + boost flag + current time and
 * returns the typed `PathPracticeDay`.
 *
 * All three practices (Echo / Naming / Walking) unlock the moment the
 * Path day's reflection lands — there is NO Echo→Naming→Walking stagger
 * for Path practices, per client direction. Regular share practices in
 * `usePractices.ts` keep the original boost-aware stagger (6h/12h boosted,
 * 24h/48h otherwise) — this change is Path-only.
 *
 * `isBoostActive` is still accepted for signature compatibility (callers
 * pass it through) and remains relevant for the auto-complete window
 * downstream.
 */
export function derivePathPracticeDay(
  reflection: PathPracticeReflectionRow,
  progressByIndex: Map<number, PracticeProgressRow>,
  isBoostActive: boolean,
  now: number = Date.now(),
): PathPracticeDay {
  // `isBoostActive` is intentionally unused in Path unlock-time math
  // (all three practices unlock together at `created`). Reserved for the
  // auto-complete window callers compute via getAutoCompleteWindowMs.
  void isBoostActive;
  const day = reflection.journey_day ?? 0;
  const ready = reflection.status === "ready" && Boolean(reflection.created_at);
  const created = reflection.created_at
    ? new Date(reflection.created_at).getTime()
    : null;
  const subtitles: (string | null)[] = [
    reflection.practice_day_0,
    reflection.practice_day_1,
    reflection.practice_day_2,
  ];

  if (!ready || created === null) {
    return {
      day,
      delivered: false,
      relative: "still ahead",
      status: "to come",
      practices: [],
    };
  }

  const practices: PathPractice[] = PRACTICE_NAMES.map((name, i) => {
    // All three practices unlock together when the day's reflection lands.
    const unlockAtMs = created;
    const unlockAt = new Date(unlockAtMs).toISOString();
    const progress = progressByIndex.get(i);
    const completedAt = progress?.first_completed_at ?? null;
    const isCompleted =
      Boolean(progress?.completion_count && progress.completion_count > 0);
    const isUnlocked = now >= unlockAtMs;

    let status: PathPractice["status"];
    let lockedLabel: string | undefined;
    if (isCompleted) {
      status = "completed";
    } else if (isUnlocked) {
      status = "ready";
    } else {
      status = "locked";
      lockedLabel = `${name} — ${formatRelativeUnlock(unlockAtMs - now)}`;
    }

    return {
      name,
      status,
      reflectionId: reflection.id,
      practiceIndex: i,
      subtitle: subtitles[i] ?? undefined,
      lockedLabel,
      unlockAt,
      completedAt,
    };
  });

  // Derive the day-group status row label.
  const anyReady = practices.some((p) => p.status === "ready");
  const allCompleted = practices.every((p) => p.status === "completed");
  const anyLocked = practices.some((p) => p.status === "locked");
  const dayStatus: PathPracticeDay["status"] = allCompleted
    ? "all done"
    : anyReady && anyLocked
      ? "unlocking"
      : anyReady
        ? "ready"
        : "to come";

  return {
    day,
    reflectionId: reflection.id,
    delivered: true,
    relative: "today",
    status: dayStatus,
    practices,
  };
}

/**
 * Convenience: derive an array of practice days from raw reflection +
 * progress rows.
 */
export function derivePathPracticeDays(
  reflections: PathPracticeReflectionRow[],
  progress: PracticeProgressRow[],
  isBoostActive: boolean,
  now: number = Date.now(),
): PathPracticeDay[] {
  const byReflection = new Map<string, Map<number, PracticeProgressRow>>();
  for (const p of progress) {
    const inner = byReflection.get(p.reflection_id) ?? new Map();
    inner.set(p.practice_index, p);
    byReflection.set(p.reflection_id, inner);
  }
  return reflections
    .filter((r) => Number.isFinite(r.journey_day ?? null))
    .map((r) =>
      derivePathPracticeDay(
        r,
        byReflection.get(r.id) ?? new Map(),
        isBoostActive,
        now,
      ),
    )
    .sort((a, b) => a.day - b.day);
}
