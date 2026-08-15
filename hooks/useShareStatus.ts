/**
 * useShareStatus
 *
 * Thin, typed wrapper over `useLockBoostStatus`. Converts the existing
 * server-driven `LockBoostStatus` into a discriminated `ShareStatus` union
 * that the new home view model can switch on without re-implementing the
 * legacy derivation rules.
 *
 * No behavior change vs. today: the rules implemented here exactly mirror
 * the inline `lockBoostCardContent` memo that lives in
 * `app/(main)/index.tsx`. They are extracted so the home logic can be
 * refactored without breaking the existing share UX.
 */

import { useMemo } from "react";

import { useLockBoostStatus } from "@/hooks/useLockBoostStatus";
import type { LockBoostStatus } from "@/services/lockBoostService";

/**
 * Discriminated share-flow state. Phase 2 only adds the typing — the
 * behavior is identical to the pre-Phase-1 home flow.
 */
export type ShareStatus =
  | { kind: "loading" }
  | { kind: "error" }
  | {
      kind: "ready_unread";
      reflectionId: string;
      message: string;
      iconName: string | null;
    }
  | {
      kind: "generating";
      message: string;
      iconName: string | null;
    }
  | {
      kind: "queued";
      message: string;
      iconName: string | null;
      queueCount: number;
      dueAt: string | null;
    }
  | {
      kind: "locked";
      message: string;
      iconName: string | null;
      remainingText: string | null;
    }
  | {
      kind: "idle";
      message: string;
      iconName: string | null;
    };

export interface UseShareStatusResult {
  status: ShareStatus;
  /** Raw payload kept for code that still needs unmapped fields. */
  raw: LockBoostStatus | null;
  isFetching: boolean;
  refetch: () => Promise<void>;
}

export function deriveShareStatus(
  raw: LockBoostStatus | null,
  isLoading: boolean,
  isError: boolean,
): ShareStatus {
  if (isLoading && !raw) return { kind: "loading" };
  if (isError && !raw) return { kind: "error" };
  if (!raw) return { kind: "loading" };

  // 1. An unviewed reflection always wins (matches current "Open reflection" branch).
  if (raw.unviewedReflectionId) {
    return {
      kind: "ready_unread",
      reflectionId: raw.unviewedReflectionId,
      message: raw.homeMessage,
      iconName: raw.iconName,
    };
  }

  // 2. Async generation in flight.
  if (raw.processingType === "loading" || raw.processingType === "realtime") {
    return {
      kind: "generating",
      message: raw.homeMessage,
      iconName: raw.iconName,
    };
  }

  // 3. Queued reflections waiting during the lock window.
  if (raw.processingType === "queued" && raw.queueCount > 0) {
    return {
      kind: "queued",
      message: raw.homeMessage,
      iconName: raw.iconName,
      queueCount: raw.queueCount,
      dueAt: raw.queuedReflectionDueAt ?? raw.lastReflectionAvailableIn ?? null,
    };
  }

  // 4. Locked / cooldown with no unread.
  if (raw.isLockInPeriod) {
    return {
      kind: "locked",
      message: raw.homeMessage,
      iconName: raw.iconName,
      remainingText:
        raw.remainingText || raw.lockInExpiresIn || raw.lastReflectionAvailableIn,
    };
  }

  // 5. Idle / new-user / can-share.
  return {
    kind: "idle",
    message: raw.homeMessage,
    iconName: raw.iconName,
  };
}

export function useShareStatus(): UseShareStatusResult {
  const {
    lockBoostStatus,
    isLoading,
    isFetching,
    isError,
    refetch,
  } = useLockBoostStatus();

  const status = useMemo(
    () => deriveShareStatus(lockBoostStatus, isLoading, isError),
    [lockBoostStatus, isLoading, isError],
  );

  return {
    status,
    raw: lockBoostStatus,
    isFetching,
    refetch,
  };
}
