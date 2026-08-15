/**
 * usePathPolling
 *
 * Polls `pathService.getPathStatus(pathId)` every 3 seconds (per spec §6
 * Phase 5) until the response reports `day1Ready: true` or the timeout
 * window closes. Used by the post-create confirmation screen.
 *
 * Stops polling automatically when:
 *   - Day 1 is ready (success), OR
 *   - The status flips to "failed" (error), OR
 *   - The component unmounts.
 *
 * Returns a stable shape so the UI can present "preparing → ready → fail"
 * without keeping its own timers.
 */

import { useEffect, useRef, useState } from "react";

import { pathService } from "@/services/pathService";
import type { PathStatusResponse } from "@/types/path";

const POLL_INTERVAL_MS = 3000;
const DEFAULT_TIMEOUT_MS = 90_000;

export type PathPollingPhase = "idle" | "polling" | "ready" | "failed" | "timeout";

export interface UsePathPollingOptions {
  /** Path id returned from `createPath`. Polling is disabled while null. */
  pathId: string | null;
  /** When false, polling is paused — useful when the screen is unfocused. */
  enabled?: boolean;
  /** Override the 90s default; pass 0 to disable timeout. */
  timeoutMs?: number;
}

export interface UsePathPollingResult {
  phase: PathPollingPhase;
  status: PathStatusResponse | null;
  reflectionId: string | null;
  /** Number of poll attempts made; primarily for logging / debugging. */
  attempts: number;
}

export function usePathPolling({
  pathId,
  enabled = true,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}: UsePathPollingOptions): UsePathPollingResult {
  const [phase, setPhase] = useState<PathPollingPhase>(
    pathId && enabled ? "polling" : "idle",
  );
  const [status, setStatus] = useState<PathStatusResponse | null>(null);
  const [attempts, setAttempts] = useState(0);
  const startedAtRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);

  useEffect(() => {
    if (!pathId || !enabled) {
      setPhase("idle");
      return;
    }

    cancelledRef.current = false;
    startedAtRef.current = Date.now();
    setPhase("polling");

    const poll = async () => {
      try {
        const next = await pathService.getPathStatus(pathId);
        if (cancelledRef.current) return;

        setStatus(next);
        setAttempts((n) => n + 1);

        if (next.status === "failed") {
          setPhase("failed");
          return;
        }

        if (next.day1Ready) {
          setPhase("ready");
          return;
        }

        // Timeout guard before the next tick.
        if (
          timeoutMs > 0 &&
          startedAtRef.current !== null &&
          Date.now() - startedAtRef.current >= timeoutMs
        ) {
          setPhase("timeout");
          return;
        }

        timer = setTimeout(poll, POLL_INTERVAL_MS);
      } catch (err) {
        if (cancelledRef.current) return;
        console.warn("[usePathPolling] poll failed", err);
        // Transient errors retry on the next tick rather than crash the UI.
        timer = setTimeout(poll, POLL_INTERVAL_MS);
      }
    };

    let timer: ReturnType<typeof setTimeout> | null = null;
    void poll();

    return () => {
      cancelledRef.current = true;
      if (timer) clearTimeout(timer);
    };
  }, [pathId, enabled, timeoutMs]);

  return {
    phase,
    status,
    reflectionId: status?.reflectionId ?? null,
    attempts,
  };
}
