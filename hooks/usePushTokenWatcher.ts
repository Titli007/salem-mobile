/**
 * usePushTokenWatcher
 *
 * Provides a secondary safety net for ensuring every fully onboarded user
 * ends up with a valid Expo push token persisted in Supabase.
 *
 * This is intentionally lightweight and attaches to the (main) layout so it
 * only runs once the user is in the authenticated shell. It keeps track of
 * missing server tokens, listens for token updates, and retries registration
 * whenever the app comes back to the foreground.
 */

import { useCallback, useEffect, useMemo, useRef } from "react";
import { AppState, AppStateStatus } from "react-native";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";

import { notificationService } from "@/services/notificationService";
import { authService } from "@/services/authService";
import { supabase } from "@/lib/supabase";

interface PushTokenWatcherOptions {
  userId: string | null;
  enabled: boolean;
}

interface NullablePushTokenRow {
  push_token: string | null;
  updated_at?: string | null;
}

const FOREGROUND_RECHECK_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes safety net

export function usePushTokenWatcher({ userId, enabled }: PushTokenWatcherOptions) {
  const isSyncingRef = useRef(false);
  const serverTokenRef = useRef<string | null>(null);
  const lastAuditReasonRef = useRef<string | null>(null);
  // Guards against the self-triggering refresh loop: fetching the Expo token
  // can re-fire the push-token listener with the same device token.
  const isRequestingRef = useRef(false);
  const lastSignalTokenRef = useRef<string | null>(null);

  const shouldRun = useMemo(() => enabled && !!userId, [enabled, userId]);

  const fetchServerToken = useCallback(async (): Promise<string | null> => {
    if (!userId) return null;

    try {
      const { data, error } = await supabase
        .from("users")
        .select("push_token, updated_at")
        .eq("id", userId)
        .maybeSingle<NullablePushTokenRow>();

      if (error) {
        // Network/auth blip — recoverable on next foreground tick; not a
        // Sentry-worthy error. The 15-min interval + foreground re-check
        // will retry. console.warn is a noop in production.
        console.warn("[PushTokenWatcher] Failed to fetch server token", error);
        return null;
      }

      const token = data?.push_token ?? null;
      serverTokenRef.current = token;
      return token;
    } catch (error) {
      console.warn("[PushTokenWatcher] Unexpected error reading server token", error);
      return null;
    }
  }, [userId]);

  const uploadToken = useCallback(
    async (token: string, context: string) => {
      if (!userId) return;

      try {
        await authService.updatePushToken(userId, token);
        serverTokenRef.current = token;
        console.log(`[PushTokenWatcher] ${context} → push token synced`);
      } catch (error) {
        // Token sync failure is retried by the watcher on next foreground /
        // interval tick. Not a Sentry-worthy event.
        console.warn(`[PushTokenWatcher] ${context} → failed to sync token`, error);
      }
    },
    [userId],
  );

  const requestFreshToken = useCallback(async (reason: string) => {
    if (!Device.isDevice) {
      console.log("[PushTokenWatcher] Skipping token request (simulator)");
      return;
    }

    // Re-entrancy guard: getExpoPushTokenAsync can re-fire the token listener,
    // so never let overlapping registrations stack up.
    if (isRequestingRef.current) {
      return;
    }
    isRequestingRef.current = true;

    try {
      const { status } = await Notifications.getPermissionsAsync();
      if (status !== "granted") {
        console.warn(
          `[PushTokenWatcher] ${reason} → Notification permission not granted (status=${status})`,
        );
        return;
      }

      const token = await notificationService.registerForPushNotifications(true); // Skip permission request - we already checked
      if (!token) {
        console.warn(`[PushTokenWatcher] ${reason} → registerForPushNotifications returned null`);
        return;
      }

      // Already in sync — skip the upload and the DB churn it causes.
      if (token === serverTokenRef.current) {
        console.log(`[PushTokenWatcher] ${reason} → Expo token unchanged, already synced`);
        return;
      }

      await uploadToken(token, `${reason} (fresh)`);
    } finally {
      isRequestingRef.current = false;
    }
  }, [uploadToken]);

  const ensureServerToken = useCallback(
    async (reason: string) => {
      if (!shouldRun) return;
      if (isSyncingRef.current) return;

      isSyncingRef.current = true;
      lastAuditReasonRef.current = reason;

      try {
        const serverToken = await fetchServerToken();
        if (serverToken) {
          console.log(`[PushTokenWatcher] ${reason} → Server already has token`);
          return;
        }

        console.warn(`[PushTokenWatcher] ${reason} → Missing server token, requesting fresh token`);
        await requestFreshToken(reason);
      } finally {
        isSyncingRef.current = false;
      }
    },
    [fetchServerToken, requestFreshToken, shouldRun],
  );

  const handleAppState = useCallback(
    async (nextState: AppStateStatus) => {
      if (nextState === "active") {
        await ensureServerToken("app_foreground");
      }
    },
    [ensureServerToken],
  );

  useEffect(() => {
    if (!shouldRun) return;

    void ensureServerToken("main_layout_mount");

    const appStateSubscription = AppState.addEventListener("change", handleAppState);

    const intervalId = setInterval(() => {
      void ensureServerToken("interval_check");
    }, FOREGROUND_RECHECK_INTERVAL_MS);

    return () => {
      appStateSubscription.remove();
      clearInterval(intervalId);
    };
  }, [shouldRun, ensureServerToken, handleAppState]);

  useEffect(() => {
    if (!shouldRun) return;

    // addPushTokenListener fires with the RAW native device token (APNs/FCM),
    // not an Expo push token. Use it as a signal to re-fetch the wrapped Expo
    // token via getExpoPushTokenAsync — uploading `data` directly would store
    // a raw token that Expo's push API rejects with DeviceNotRegistered.
    const expoSubscription = Notifications.addPushTokenListener((token) => {
      const signalToken =
        typeof token === "string" ? token : ((token as any)?.data ?? null);

      // getExpoPushTokenAsync (inside requestFreshToken) can itself re-fire this
      // listener with the SAME device token — which previously caused an
      // infinite refresh loop. Only react when the signalled token changes.
      if (signalToken && signalToken === lastSignalTokenRef.current) {
        return;
      }
      lastSignalTokenRef.current = signalToken;

      console.log("[PushTokenWatcher] Device push token changed, refreshing Expo token");
      void requestFreshToken("listener");
    });

    return () => {
      expoSubscription.remove();
    };
  }, [shouldRun, requestFreshToken]);

  useEffect(() => {
    if (shouldRun || !lastAuditReasonRef.current) return;

    console.log(
      `[PushTokenWatcher] Disabled watcher (last audit reason: ${lastAuditReasonRef.current})`,
    );
    lastAuditReasonRef.current = null;
  }, [shouldRun]);
}
