/**
 * useNotificationToken Hook
 *
 * Manages push notification token lifecycle:
 * - Registers push token when session is established (login OR signup)
 * - Handles token refresh on app foreground
 * - Clears token from Supabase on logout
 *
 * This hook should be called from AppStateProvider when auth state changes.
 */

import { useEffect, useRef, useCallback } from "react";
import { AppState, AppStateStatus } from "react-native";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { notificationService } from "@/services/notificationService";
import { authService } from "@/services/authService";
import { useUserStore, useHasHydrated } from "@/stores/userStore";

interface UseNotificationTokenOptions {
  userId: string | null;
  isAuthenticated: boolean;
  isReady?: boolean;
}

export function useNotificationToken({
  userId,
  isAuthenticated,
  isReady = true, // Default to true for backward compatibility
}: UseNotificationTokenOptions) {
  // Wait for hydration before making decisions
  const hasHydrated = useHasHydrated();
  const { hasCompletedOnboarding } = useUserStore();

  // Track last registered token to detect changes
  const lastTokenRef = useRef<string | null>(null);
  // Track if registration is in progress
  const isRegisteringRef = useRef(false);
  // Track if we've already registered for this session
  const hasRegisteredThisSessionRef = useRef(false);

  /**
   * Register for push notifications and save token to Supabase
   * Called on session establishment (login or signup) and app foreground
   * ONLY if user has already granted notification permission
   */
  const registerAndSaveToken = useCallback(async () => {
    console.log("[useNotificationToken] registerAndSaveToken called", {
      userId,
      isAuthenticated,
      hasHydrated,
      isReady,
      hasCompletedOnboarding,
      isDevice: Device.isDevice,
    });

    if (!userId || !isAuthenticated) {
      console.log("[useNotificationToken] Skipping - not authenticated");
      return;
    }

    if (!hasHydrated) {
      console.log("[useNotificationToken] Skipping - store not hydrated yet");
      return;
    }

    if (!isReady) {
      console.log("[useNotificationToken] Skipping - app not ready (splash screen still visible)");
      return;
    }

    if (isRegisteringRef.current) {
      console.log("[useNotificationToken] Skipping - already registering");
      return;
    }

    // Push notifications only work on physical devices
    if (!Device.isDevice) {
      console.log("[useNotificationToken] Skipping - not a physical device (simulator/emulator)");
      return;
    }

    console.log("[useNotificationToken] Proceeding with token registration");

    isRegisteringRef.current = true;
    try {
      // 0. CHECK PERMISSIONS FIRST - Only proceed if already granted
      const { status: existingStatus, canAskAgain } = await Notifications.getPermissionsAsync();
      console.log("[useNotificationToken] current permission status:", existingStatus, "canAskAgain:", canAskAgain);

      if (existingStatus !== "granted") {
        console.log("[useNotificationToken] Skipping - permission not granted yet (user will be asked later on welcome/notification screen)");
        return;
      }

      // Register and get token
      const token = await notificationService.registerForPushNotifications(true); // Skip permission request - we already checked
      if (!token) {
        console.log(
          "[useNotificationToken] registerForPushNotifications returned null (could be missing projectId or internal error)"
        );
        return;
      }

      console.log("[useNotificationToken] Got push token:", token);

      // Only save if token changed (avoid unnecessary API calls)
      if (token !== lastTokenRef.current) {
        console.log(
          "[useNotificationToken] Saving push token to Supabase for user:",
          userId
        );
        // Use updatePushToken instead of savePushToken for better performance/reliability
        // (we know the user exists because we have userId and are authenticated)
        await authService.updatePushToken(userId, token);
        lastTokenRef.current = token;
        hasRegisteredThisSessionRef.current = true;
        console.log("[useNotificationToken] Push token saved successfully: " + token);
      } else {
        console.log("[useNotificationToken] Token unchanged, skipping save: " + token);
      }
    } catch (error) {
      console.error("[useNotificationToken] Error registering:", error);
    } finally {
      isRegisteringRef.current = false;
    }
  }, [userId, isAuthenticated, hasHydrated, isReady, hasCompletedOnboarding]);

  /**
   * Clear push token from Supabase on logout
   */
  const clearToken = useCallback(async (userIdToClear: string) => {
    try {
      console.log("[useNotificationToken] Clearing push token from Supabase");
      await authService.removePushToken(userIdToClear);
      lastTokenRef.current = null;
    } catch (error) {
      console.error("[useNotificationToken] Error clearing token:", error);
    }
  }, []);

  // Track previous state to detect changes
  const prevStateRef = useRef<{
    userId: string | null;
    isAuthenticated: boolean;
    hasCompletedOnboarding: boolean;
    hasHydrated: boolean;
  }>({
    userId: null,
    isAuthenticated: false,
    hasCompletedOnboarding: false,
    hasHydrated: false,
  });

  // Main effect: register on session establishment, clear on logout
  useEffect(() => {
    // Holds the case-3 (new-user) deferred registration timer so it can be
    // cleared on re-run/unmount — otherwise a stale timer could fire after the
    // effect's inputs changed and trigger a duplicate registration.
    let newUserRegisterTimer: ReturnType<typeof setTimeout> | undefined;

    const prev = prevStateRef.current;

    // Update previous state for next comparison
    prevStateRef.current = { userId, isAuthenticated, hasCompletedOnboarding, hasHydrated };

    // Wait for hydration and readiness check
    if (!hasHydrated || !isReady) {
      console.log(`[useNotificationToken] Waiting... hydrated:${hasHydrated} ready:${isReady}`);
      return;
    }

    // Case 1: User just logged out (was authenticated, now not)
    if (!isAuthenticated && prev.isAuthenticated && prev.userId) {
      console.log("[useNotificationToken] User logged out, clearing token");
      clearToken(prev.userId);
      hasRegisteredThisSessionRef.current = false;
      return;
    }

    // Skip if already registered this session
    if (hasRegisteredThisSessionRef.current) {
      return;
    }

    // Case 2: Existing user just logged in (hasCompletedOnboarding already true)
    if (isAuthenticated && userId && hasCompletedOnboarding && !prev.isAuthenticated) {
      console.log("[useNotificationToken] Existing user logged in, registering token");
      registerAndSaveToken();
      return;
    }

    // Case 3: New user just completed signup (hasCompletedOnboarding became true)
    if (isAuthenticated && userId && hasCompletedOnboarding && !prev.hasCompletedOnboarding) {
      console.log("[useNotificationToken] New user completed onboarding, registering token");
      // Small delay to let completeOnboarding finish its own token save attempt
      newUserRegisterTimer = setTimeout(() => {
        registerAndSaveToken();
      }, 1000);
      // Cleanup: clear the pending timer if the effect re-runs or unmounts
      // before it fires, so it can't trigger a duplicate registration.
      return () => {
        if (newUserRegisterTimer) clearTimeout(newUserRegisterTimer);
      };
    }

    // Case 4: Hydration/Readiness just completed while authenticated with completed onboarding
    if (isAuthenticated && userId && hasCompletedOnboarding && hasHydrated && isReady && (!prev.hasHydrated || !isReady)) {
      console.log("[useNotificationToken] App ready & hydrated, registering token");
      registerAndSaveToken();
      return;
    }
  }, [userId, isAuthenticated, hasCompletedOnboarding, hasHydrated, isReady, registerAndSaveToken, clearToken]);

  // Re-register when app comes to foreground (token may have changed)
  useEffect(() => {
    if (!isAuthenticated || !userId) return;

    const subscription = AppState.addEventListener(
      "change",
      async (nextAppState: AppStateStatus) => {
        if (nextAppState === "active") {
          // Check and refresh token in background
          registerAndSaveToken();
        }
      }
    );

    return () => {
      subscription.remove();
    };
  }, [isAuthenticated, userId, registerAndSaveToken]);

  // Return function for manual registration (e.g., after onboarding grants permission)
  return {
    registerToken: registerAndSaveToken,
    clearToken,
  };
}
