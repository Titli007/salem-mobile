import { useCallback, useEffect, useRef } from "react";
import { AppState, AppStateStatus } from "react-native";

import { activityService } from "@/services";

interface UseActivityTrackingOptions {
  userId: string | null;
  enabled: boolean;
}

const MIN_WRITE_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
const PASSIVE_REFRESH_INTERVAL_MS = 60 * 60 * 1000; // 1 hour safety refresh

export function useActivityTracking({ userId, enabled }: UseActivityTrackingOptions) {
  const lastMarkedRef = useRef<number>(0);
  const pendingRef = useRef(false);

  const markActivity = useCallback(
    async (reason: string) => {
      if (!enabled || !userId) return;
      if (pendingRef.current) return;

      const now = Date.now();
      const shouldThrottle =
        lastMarkedRef.current > 0 && now - lastMarkedRef.current < MIN_WRITE_INTERVAL_MS;

      if (shouldThrottle) {
        return;
      }

      pendingRef.current = true;
      try {
        await activityService.markLastActive(userId, reason);
        lastMarkedRef.current = now;
        console.log(`[useActivityTracking] Marked activity (${reason})`);
      } catch (error) {
        console.warn(`[useActivityTracking] Failed to mark activity (${reason})`, error);
      } finally {
        pendingRef.current = false;
      }
    },
    [enabled, userId],
  );

  useEffect(() => {
    if (!enabled || !userId) {
      lastMarkedRef.current = 0;
      return;
    }

    markActivity("initial");
  }, [enabled, userId, markActivity]);

  useEffect(() => {
    if (!enabled || !userId) return;

    const handleAppStateChange = (nextState: AppStateStatus) => {
      if (nextState === "active") {
        void markActivity("app_foreground");
      }
    };

    const subscription = AppState.addEventListener("change", handleAppStateChange);

    return () => {
      subscription.remove();
    };
  }, [enabled, userId, markActivity]);

  useEffect(() => {
    if (!enabled || !userId) return;

    const intervalId = setInterval(() => {
      void markActivity("interval_refresh");
    }, PASSIVE_REFRESH_INTERVAL_MS);

    return () => clearInterval(intervalId);
  }, [enabled, userId, markActivity]);
}
