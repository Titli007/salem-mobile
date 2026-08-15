import { useEffect, useMemo, useRef, useState } from "react";

export interface UseLiveCountdownResult {
  formatted: string | null;
  remainingMs: number;
  isReady: boolean;
}

export function useLiveCountdown(
  target: Date | string | null | undefined,
  enabled = true,
): UseLiveCountdownResult {
  const targetDate = useMemo(() => {
    if (!target) return null;
    const parsed = new Date(target);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }, [target]);

  // Always compute initial remaining time from target, regardless of enabled
  const initialRemaining = targetDate
    ? Math.max(0, targetDate.getTime() - Date.now())
    : 0;

  const [remainingMs, setRemainingMs] = useState(initialRemaining);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    // Only start the interval if enabled and we have a target
    if (!enabled || !targetDate) {
      clear();
      // Reset to initial remaining time when disabled
      setRemainingMs(initialRemaining);
      return;
    }

    const update = () => {
      const diff = targetDate.getTime() - Date.now();

      if (diff <= 0) {
        setRemainingMs(0);
        clear();
        return;
      }

      setRemainingMs(diff);
    };

    update(); // immediate calculation

    intervalRef.current = setInterval(update, 1000);

    return clear;
  }, [enabled, targetDate]);

  const clear = () => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  };

  const isReady = remainingMs <= 0;
  const formatted = targetDate ? formatFriendlyCountdown(remainingMs) : null;

  return {
    formatted,
    remainingMs,
    isReady,
  };
}

function formatFriendlyCountdown(ms: number): string {
  if (ms <= 0) return "";
  const DAY_MS = 24 * 60 * 60 * 1000;
  const HOUR_MS = 60 * 60 * 1000;

  if (ms >= DAY_MS) {
    const days = Math.ceil(ms / DAY_MS);
    return `${days} day${days === 1 ? "" : "s"}`;
  }

  if (ms >= HOUR_MS) {
    const hours = ms / HOUR_MS;
    const rounded = Math.round(hours * 10) / 10;
    const display = Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1);
    return `${display} hour${rounded === 1 ? "" : "s"}`;
  }

  const minutes = Math.ceil(ms / 60000);
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}