/**
 * useReviewPrompt Hook
 *
 * Manages the review prompt trigger logic based on:
 * - 3+ reflections completed
 * - 7+ days since account creation
 * - Not previously dismissed (or 14+ days since dismiss)
 * - Not already reviewed
 */

import { useState, useEffect, useCallback } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import { useUserStore } from "@/stores/userStore";
import { useReflectionStore } from "@/stores/reflectionStore";

const REVIEW_STORAGE_KEY = "@neshama_review_state";
const MIN_REFLECTIONS = 3;
const MIN_DAYS_SINCE_SIGNUP = 7;
const DISMISS_COOLDOWN_DAYS = 14;

interface ReviewState {
  hasReviewed: boolean;
  lastDismissedAt: string | null;
  dismissCount: number;
}

interface UseReviewPromptReturn {
  shouldShowPrompt: boolean;
  isChecking: boolean;
  showReviewPrompt: () => void;
  checkAndShowPrompt: () => Promise<boolean>;
}

export function useReviewPrompt(): UseReviewPromptReturn {
  const [shouldShowPrompt, setShouldShowPrompt] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const { user } = useUserStore();

  // Use cached reflection count from store
  const { reflections } = useReflectionStore();

  const checkReviewConditions = useCallback(async (): Promise<boolean> => {
    if (!user?.id) {
      return false;
    }

    try {
      // 1. Check stored review state
      const stored = await AsyncStorage.getItem(REVIEW_STORAGE_KEY);
      const reviewState: ReviewState = stored
        ? JSON.parse(stored)
        : { hasReviewed: false, lastDismissedAt: null, dismissCount: 0 };

      // Already reviewed - don't show again
      if (reviewState.hasReviewed) {
        return false;
      }

      // Check if dismissed within cooldown period (14 days)
      if (reviewState.lastDismissedAt) {
        const lastDismissed = new Date(reviewState.lastDismissedAt);
        const daysSinceDismiss = Math.floor(
          (Date.now() - lastDismissed.getTime()) / (1000 * 60 * 60 * 24)
        );

        if (daysSinceDismiss < DISMISS_COOLDOWN_DAYS) {
          return false;
        }
      }

      // 2. Check account age (7+ days)
      if (user.createdAt) {
        const createdAt = new Date(user.createdAt);
        const daysSinceSignup = Math.floor(
          (Date.now() - createdAt.getTime()) / (1000 * 60 * 60 * 24)
        );

        if (daysSinceSignup < MIN_DAYS_SINCE_SIGNUP) {
          return false;
        }
      }

      // 3. Check reflection count (3+) - use cached data from store
      if (reflections.length < MIN_REFLECTIONS) {
        return false;
      }

      // All conditions met
      return true;
    } catch (error) {
      console.error("Failed to check review conditions:", error);
      return false;
    }
  }, [user?.id, user?.createdAt, reflections.length]);

  const checkAndShowPrompt = useCallback(async (): Promise<boolean> => {
    setIsChecking(true);
    try {
      const shouldShow = await checkReviewConditions();
      setShouldShowPrompt(shouldShow);

      if (shouldShow) {
        router.push("/(screens)/review" as any);
      }

      return shouldShow;
    } finally {
      setIsChecking(false);
    }
  }, [checkReviewConditions]);

  const showReviewPrompt = useCallback(() => {
    router.push("/(screens)/review" as any);
  }, []);

  // Check conditions on mount and when user changes
  useEffect(() => {
    const check = async () => {
      const shouldShow = await checkReviewConditions();
      setShouldShowPrompt(shouldShow);
    };

    if (user?.id) {
      check();
    }
  }, [user?.id, checkReviewConditions]);

  return {
    shouldShowPrompt,
    isChecking,
    showReviewPrompt,
    checkAndShowPrompt,
  };
}
