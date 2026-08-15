/**
 * useHomeState Hook
 *
 * Determines the home screen state based on user's reflection status.
 * Implements 3-day lock logic: after receiving a reflection, user must wait 3 days before sharing again.
 * Supports queued sharings: when user shares during lock, it's stored for later processing.
 *
 * Uses stale-while-revalidate caching:
 * - Returns cached data immediately for instant UI
 * - Background syncs from server when data is stale (>5 min)
 * - Persists to AsyncStorage for offline support
 *
 * States:
 * - new_user: No reflections exist OR 3+ days since last reflection (can share)
 * - preparing: Check-in submitted, reflection being generated (async processing)
 * - ready: Reflection exists and ready to view
 * - locked: Within 3-day cooldown period (has queued sharings or not)
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import { useState, useEffect, useCallback, useRef } from "react";
import { router } from "expo-router";
import { useIsFocused } from "@react-navigation/native";
import { checkInService } from "@/services";
import { useBoostStatus } from "@/hooks/useBoostStatus";
import { FEATURE_FLAGS } from "@/constants/featureFlags";
import { homeStateMessageService } from "@/services/homeStateMessageService";
import { useUserStore } from "@/stores/userStore";
import { useReflectionStore } from "@/stores/reflectionStore";
import { useSharingStore } from "@/stores/sharingStore";
import type { Reflection } from "@/types";
import type { HomeStateMessage } from "@/services/homeStateMessageService";
import { useAuthContext } from "@/components/providers/AuthProvider";
import { PostgrestError } from "@supabase/supabase-js";

export type HomeState = "new_user" | "preparing" | "ready" | "locked";

const NETWORK_ERROR_MESSAGE = "We couldn't reach our servers. Please check your internet connection and try again.";
const GENERIC_ERROR_MESSAGE = "Something went wrong while loading your home screen. Tap retry to try again.";

function describeErrorForLogging(error: unknown): string {
  if (error instanceof PostgrestError) {
    const status =
      (error as any).status ??
      (error as any).statusCode ??
      (error as any).code ??
      "?";
    return `Postgrest [${status}]: ${error.message}`;
  }

  if (error instanceof Error) {
    const status = (error as any).status ?? (error as any).statusCode ?? "?";
    return `[${status}] ${error.message}`;
  }

  if (error && typeof error === "object") {
    try {
      return JSON.stringify(error);
    } catch {
      return String(error);
    }
  }

  return String(error);
}

function getFriendlyErrorMessage(error: unknown): string {
  const normalizedMessage =
    typeof error === "string"
      ? error
      : error instanceof Error
        ? error.message
        : "";

  if (normalizedMessage.toLowerCase().includes("network request failed")) {
    return NETWORK_ERROR_MESSAGE;
  }

  return GENERIC_ERROR_MESSAGE;
}

interface UseHomeStateReturn {
  homeState: HomeState;
  stateMessage: HomeStateMessage | null; // Message from database
  isLoading: boolean;
  error: string | null;
  daysUntilNext: number;
  latestReflection: Reflection | null;
  queuedCount: number;
  isSyncing: boolean;

  // Navigation helpers
  navigateToCheckIn: () => void;
  navigateToSharing: () => void;
  navigateToReflection: () => void;
  navigateToProfile: () => void;

  // Data refresh
  refresh: () => Promise<void>;
}

export function useHomeState(): UseHomeStateReturn {
  const { user } = useUserStore();
  const isFocused = useIsFocused();
  const { isLoading: isAuthLoading } = useAuthContext();

  // Use reflection store for cached data
  const {
    reflections,
    currentReflection,
    isSyncing,
    syncError,
    syncFromServer,
    isStale,
  } = useReflectionStore();

  // Check if actively generating a reflection in real-time
  const { isProcessing, backgroundProcessingStarted } = useSharingStore();
  const isCurrentlyGenerating = isProcessing || backgroundProcessingStarted;

  const [homeState, setHomeState] = useState<HomeState>("new_user");
  const [stateMessage, setStateMessage] = useState<HomeStateMessage | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [daysUntilNext, setDaysUntilNext] = useState(0);
  const [queuedCount, setQueuedCount] = useState(0);
  const { boostStatus, isLoading: isBoostLoading } = useBoostStatus(user?.id);
  const isBoostActive = Boolean(boostStatus?.isActive);
  const isPollingRef = useRef(false);


  const computeDynamicDaysRemaining = useCallback(
    (lastReflectionAt: string | null, cadenceHours: number) => {
      if (!lastReflectionAt) {
        return Math.max(0, Math.ceil(cadenceHours / 24));
      }

      const unlockDate =
        new Date(lastReflectionAt).getTime() + cadenceHours * 60 * 60 * 1000;
      const remainingMs = unlockDate - Date.now();

      if (remainingMs <= 0) {
        return 0;
      }

      return Math.max(1, Math.ceil(remainingMs / (1000 * 60 * 60 * 24)));
    },
    []
  );

  // Get the latest reflection from store (first item, already sorted by date)
  const latestReflection = currentReflection || reflections[0] || null;

  // Compute home state based on share status and reflections
  const computeHomeState = useCallback(
    async (
      userId: string,
      options?: { reportErrorsToUI?: boolean },
    ) => {
      const reportErrorsToUI = options?.reportErrorsToUI ?? false;
      try {
        // Always need to check share status from server (has live lock period logic)
        const shareStatus = await checkInService.canUserShare(userId);

        // Compute state based on server-side calculations
        let state: HomeState;

        // "preparing" shown ONLY when actively generating a reflection in real-time (15-20 seconds)
        // Queue is completely invisible to home page - it doesn't affect state

        if (isCurrentlyGenerating || shareStatus.isPreparing) {
          // 1. Actively generating bridge/audio (15-20s window) OR background processing
          state = "preparing";
        } else {
          // Compare with server's knowledge to bridge sync gap
          // shareStatus.lastReflectionAt is the server's timestamp for newest READY reflection
          const lastRefAt = shareStatus.lastReflectionAt ? new Date(shareStatus.lastReflectionAt).getTime() : 0;
          const localRefAt = (latestReflection && latestReflection.created_at) ? new Date(latestReflection.created_at).getTime() : 0;

          // If server has a NEWER reflection than our local store, or our newest local one is unread
          const hasNewCloudReflection = lastRefAt > localRefAt + 1000; // 1s buffer for safety
          const newestIsUnread = latestReflection && !latestReflection.is_viewed;

          if (hasNewCloudReflection || newestIsUnread) {
            // 2. Priority: User has a reflection they haven't seen yet (or it's still being synced)
            state = "ready";

            // If we detected a new reflection on the server that we don't have locally,
            // trigger a background sync to get it into the store immediately
            if (hasNewCloudReflection && !isSyncing) {
              console.log("[useHomeState] New cloud reflection detected, triggering sync...");
              syncFromServer(userId).catch(err => console.warn("[useHomeState] Proactive sync failed:", err));
            }
          } else if (shareStatus.canShare) {
            // 3. User is eligible to start a new sharing
            state = "new_user";
          } else {
            // 4. Everything viewed, but within 3-day lock period
            state = "locked";
          }
        }

        // Only update state if it's different to prevent glitching
        setHomeState((prevState: HomeState) => {
          if (prevState !== state) {
            console.log(`[useHomeState] State changing from "${prevState}" to "${state}"`);
            return state;
          }
          return prevState;
        });

        const dynamicDaysRemaining = shareStatus.canShare
          ? 0
          : isBoostActive && shareStatus.queuedCount > 0
            ? 1
            : computeDynamicDaysRemaining(
              shareStatus.lastReflectionAt,
              72, // Always use 72h for non-boost or boost without queue
            );

        // Fetch message for this state from database
        let message = await homeStateMessageService.getMessageForState(state);

        // For locked state, interpolate daysUntilNext into the message
        if (state === "locked" && message) {
          const pluralSuffix = dynamicDaysRemaining === 1 ? "" : "s";
          const dynamicValue = String(dynamicDaysRemaining);
          const template = message.message;

          const interpolated = template.includes("{daysUntilNext}")
            ? template
              .replace("{daysUntilNext}", dynamicValue)
              .replace("{pluralSuffix}", pluralSuffix)
            : `Your next reflection will be available in ${dynamicValue} day${pluralSuffix}.`;

          message = {
            ...message,
            message: interpolated,
          };
        }

        setStateMessage(message || null);
        setDaysUntilNext(dynamicDaysRemaining);
        setQueuedCount(shareStatus.queuedCount);
        setError(null);
      } catch (err: unknown) {
        const logMessage = describeErrorForLogging(err) || err;
        // Network/auth blip during compute (e.g. can_user_share RPC). The
        // fallback state below keeps the UI sensible; the next focus / sync
        // will retry. Not a Sentry-worthy error.
        console.warn(`[useHomeState] Failed to compute state: ${logMessage}`);
        // Keep current home state based on cached reflections to avoid glitching
        setHomeState((prevState: HomeState) => {
          // Only change to fallback if we're in an invalid state
          if (prevState === "new_user" || prevState === "ready") {
            return prevState;
          }
          return latestReflection ? "ready" : "new_user";
        });
        if (reportErrorsToUI) {
          setError(getFriendlyErrorMessage(err));
        }
      }
    },
    [latestReflection, isCurrentlyGenerating, isBoostActive, computeDynamicDaysRemaining, isBoostLoading]
  );

  // Initial load and background sync
  useEffect(() => {
    if (isAuthLoading) {
      setIsLoading(true);
      return;
    }

    // Capture userId to prevent race conditions during async operations
    const userId = user?.id;
    if (!userId) {
      setIsLoading(false);
      setHomeState("new_user");
      setQueuedCount(0);
      return;
    }

    let cancelled = false;

    const initializeState = async () => {
      setIsLoading(true);

      // If we have cached data, show it immediately and compute state
      if (latestReflection) {
        setIsLoading(false);
        if (cancelled) return;
        await computeHomeState(userId);
      }

      // Background sync if stale
      if (isStale()) {
        try {
          if (cancelled) return;
          await syncFromServer(userId);
        } catch (err) {
          // Recoverable — next focus tick or pull-to-refresh will retry.
          console.warn("[useHomeState] Background sync failed:", err);
        }
      }

      // Compute final state after sync (if we didn't have cached data)
      if (!latestReflection && !cancelled) {
        await computeHomeState(userId);
      }

      if (!cancelled) {
        setIsLoading(false);
      }
    };

    initializeState();

    return () => {
      cancelled = true;
    };
  }, [user?.id, isAuthLoading]); // Only run when user or auth loading changes

  // Start/stop realtime subscription for reflections when user is present
  useEffect(() => {
    const userId = user?.id;
    if (!userId) return;

    const { startRealtime, stopRealtime } = useReflectionStore.getState();
    startRealtime(userId);
    return () => {
      stopRealtime();
    };
  }, [user?.id]);

  // REFRESH ON FOCUS: Ensure state is accurate when user returns to Home
  useEffect(() => {
    const userId = user?.id;
    if (userId && isFocused) {
      computeHomeState(userId);
    }
  }, [user?.id, isFocused, latestReflection?.is_viewed]);

  // POLL: Check for updates every 10s if we are waiting for a reflection
  // useEffect(() => {
  //   let interval: ReturnType<typeof setInterval>;
  //   const userId = user?.id;

  //   if (homeState === "preparing" && userId) {
  //     console.log("[useHomeState] Starting polling for reflection...");
  //     interval = setInterval(async () => {
  //       // We just need to check if a new reflection exists
  //       // Calling syncFromServer handles this by fetching latest
  //       await syncFromServer(userId);
  //       await computeHomeState(userId); // Re-evaluate state after sync
  //     }, 10000); // 10 seconds
  //   }

  //   return () => {
  //     if (interval) clearInterval(interval);
  //   };
  // }, [homeState, user?.id, syncFromServer, computeHomeState]);
  useEffect(() => {
    const userId = user?.id;
    if (homeState !== "preparing" || !userId) return;

    console.log("[useHomeState] Starting controlled polling...");

    let cancelled = false;

    const poll = async () => {
      while (!cancelled) {
        try {
          await syncFromServer(userId);
          await computeHomeState(userId);
        } catch (err) {
          console.warn("[useHomeState] Polling error:", err);
        }

        // Sleep AFTER work finishes
        await new Promise((resolve) => setTimeout(resolve, 10000));
      }
    };

    poll();

    return () => {
      console.log("[useHomeState] Stopping polling...");
      cancelled = true;
    };
  }, [homeState, user?.id, syncFromServer, computeHomeState]);

  // Update home state when reflections change
  useEffect(() => {
    const userId = user?.id;
    if (userId && !isLoading) {
      computeHomeState(userId);
    }
  }, [reflections, user?.id, isLoading, isCurrentlyGenerating, computeHomeState]);

  // Recompute when boost status flips to ensure cadence updates immediately
  useEffect(() => {
    const userId = user?.id;
    if (!userId) return;
    computeHomeState(userId);
  }, [user?.id, boostStatus?.isActive, computeHomeState]);

  // Set error from sync
  useEffect(() => {
    if (syncError) {
      setError(syncError);
    }
  }, [syncError]);

  // Full refresh (force sync + recompute)
  const refresh = useCallback(async () => {
    const userId = user?.id;
    if (!userId) return;

    setIsLoading(true);
    setError(null);

    try {
      await syncFromServer(userId);
      await computeHomeState(userId);
    } catch (err: unknown) {
      const logMessage = describeErrorForLogging(err);
      // Refresh failure is already surfaced to UI via setError; no Sentry.
      console.warn(`[useHomeState] Refresh failed: ${logMessage}`);
      setError(getFriendlyErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }, [user?.id, syncFromServer, computeHomeState]);

  // Navigation helpers
  const navigateToCheckIn = useCallback(() => {
    router.push("/(main)/checkin");
  }, []);

  const navigateToSharing = useCallback(() => {
    router.push("/(sharing)/recording");
  }, []);

  const navigateToReflection = useCallback(() => {
    // Smart Navigation: 
    // If user has exactly 1 reflection (New User), go straight to Detail View.
    // If user has multiple (Returning User), go to List View.
    if (reflections.length === 1 && latestReflection) {
      router.push(`/(screens)/reflection/${latestReflection.id}` as any);
    } else {
      router.push("/(main)/reflection");
    }
  }, [latestReflection, reflections.length]);

  const navigateToProfile = useCallback(() => {
    router.push("/(main)/profile");
  }, []);

  return {
    homeState,
    stateMessage,
    isLoading,
    error,
    daysUntilNext,
    latestReflection,
    queuedCount,
    isSyncing,
    navigateToCheckIn,
    navigateToSharing,
    navigateToReflection,
    navigateToProfile,
    refresh,
  };
}
