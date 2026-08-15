/**
 * usePractices Hook
 *
 * Fetches and manages the current practice cycle from the latest reflection.
 * Practices are spread over 3 days:
 * - Day 0 (Echo): "Now — under 60 seconds"
 * - Day 1 (Naming): "Within 24 hours"
 * - Day 2 (Walking): "In the situation itself"
 *
 * Uses stale-while-revalidate caching:
 * - Returns cached data immediately for instant UI
 * - Background syncs from server when data is stale (>5 min)
 * - Persists to AsyncStorage for offline support
 */

import { useState, useEffect, useCallback, useMemo } from "react";
import { useUserStore } from "@/stores/userStore";
import { useReflectionStore } from "@/stores/reflectionStore";
import { supabase } from "@/lib/supabase";
import { reflectionService } from "@/services/reflectionService";
import { useBoostStatus } from "@/hooks/useBoostStatus";
import type { Reflection } from "@/types";
import type { PracticeProgress } from "@/types/reminders";

export interface Practice {
  id: string;
  name: "Echo" | "Naming" | "Walking";
  title: string;
  description: string;
  when: string;
  dayNumber: number;
  date: Date;
  dateLabel: string;
  isToday: boolean;
  isPast: boolean;
  isFuture: boolean;
  isReleased?: boolean;
  reflectionId: string;
  theme: string | null;
  tags: string[];
  completionCount: number;
  lastCompletedAt: string | null;
  reflectionDate: string;
}

interface UsePracticesReturn {
  practices: Practice[];
  currentPractice: Practice | null;
  isLoading: boolean;
  isSyncing: boolean;
  error: string | null;
  currentDayInCycle: number; // 0, 1, 2, or -1 if no active cycle
  hasActiveCycle: boolean;
  reflection: Reflection | null;
  refresh: () => Promise<void>;
  markComplete: (practiceId: string) => Promise<void>;
}

/**
 * Get the practice name titles
 */
const PRACTICE_NAMES: Record<number, { name: "Echo" | "Naming" | "Walking"; title: string; when_normal: string; when_boost: string }> = {
  0: { name: "Echo", title: "Echo Practice", when_normal: "Now — under 60 seconds", when_boost: "Now — under 60 seconds" },
  1: { name: "Naming", title: "Naming Practice", when_normal: "Within 24 hours", when_boost: "Within 6 hours" },
  2: { name: "Walking", title: "Walking Practice", when_normal: "In the situation itself", when_boost: "Within 12 hours" },
};

/**
 * Format date label for display
 */
function formatDateLabel(date: Date, today: Date): string {
  const diffDays = Math.floor(
    (date.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
  );

  if (diffDays === 0) return "TODAY";
  if (diffDays === 1) return "TOMORROW";
  if (diffDays === -1) return "YESTERDAY";

  // Format as "JANUARY 5" for other dates
  return date
    .toLocaleDateString("en-US", { month: "long", day: "numeric" })
    .toUpperCase();
}

/**
 * Calculate which day in the practice cycle we're on
 * Returns 0, 1, 2, or -1 if cycle is complete
 */
function calculateDayInCycle(reflectionDate: Date): number {
  const nowMs = Date.now();
  const reflectionMs = new Date(reflectionDate).getTime();
  const diffMs = nowMs - reflectionMs;
  const dayMs = 24 * 60 * 60 * 1000;

  if (diffMs >= 0 && diffMs < 3 * dayMs) {
    return Math.floor(diffMs / dayMs);
  }

  return -1;
}

/**
 * Build practices list from a reflection
 */
function buildPracticesFromReflection(
  reflection: Reflection,
  progressList: PracticeProgress[] = [],
  isBoostActive: boolean = false
): Practice[] {
  const reflectionDate = new Date(reflection.created_at || new Date().toISOString());
  const now = new Date();
  const nowMs = now.getTime();
  const dayMs = 24 * 60 * 60 * 1000;
  const hourMs = 60 * 60 * 1000;
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);

  const practicesList: Practice[] = [];

  // Boost timing: Echo=0h, Naming=6h, Walking=12h
  // Normal timing: Echo=0h, Naming=24h, Walking=48h
  const unlockOffsets = isBoostActive
    ? [0, 6 * hourMs, 12 * hourMs]
    : [0, dayMs, 2 * dayMs];

  for (let i = 0; i < 3; i++) {
    const progress = progressList.find(p => p.reflection_id === reflection.id && p.practice_index === i);
    const practiceStart = reflectionDate.getTime() + unlockOffsets[i];
    const practiceEnd = isBoostActive
      ? reflectionDate.getTime() + 12 * hourMs // All complete within 12h during boost
      : practiceStart + dayMs; // Normal 24h window

    const isFuture = nowMs < practiceStart;
    const isPast = nowMs >= practiceEnd;
    const isToday = !isFuture && !isPast;

    // For date label, use the unlock date
    const practiceDate = new Date(practiceStart);

    practicesList.push({
      id: `${reflection.id}-${i}`,
      name: PRACTICE_NAMES[i].name,
      title: PRACTICE_NAMES[i].title,
      description: (reflection as any)[`practice_day_${i}`] || "Complete this practice",
      when: isBoostActive ? PRACTICE_NAMES[i].when_boost : PRACTICE_NAMES[i].when_normal,
      dayNumber: i,
      date: practiceDate,
      dateLabel: formatDateLabel(practiceDate, today),
      isToday,
      isPast,
      isFuture,
      isReleased: Boolean(progress?.is_released),
      reflectionId: reflection.id,
      theme: reflection.practices_theme || null,
      tags: reflection.practices_theme ? reflection.practices_theme.split(',').map(t => t.trim()).filter(Boolean) : [],
      completionCount: progress?.completion_count || 0,
      lastCompletedAt: progress?.completed_at || null,
      reflectionDate: reflectionDate.toISOString(),
    });
  }

  return practicesList;
}

export function usePractices(): UsePracticesReturn {
  const { user } = useUserStore();
  const [progress, setProgress] = useState<PracticeProgress[]>([]);
  const [isSyncingProgress, setIsSyncingProgress] = useState(false);
  const { boostStatus, isLoading: isBoostLoading } = useBoostStatus(user?.id);

  // Use reflection store for cached data
  const {
    reflections,
    currentReflection,
    isSyncing,
    syncError,
    syncFromServer,
    isStale,
    progressUpdatedAt,
    invalidateProgress,
  } = useReflectionStore();

  const fetchProgress = useCallback(async () => {
    if (!user?.id || reflections.length === 0) return;
    setIsSyncingProgress(true);
    try {
      // Fetch progress for all reflections currently in store
      // We can do this in parallel for speed
      const progressPromises = reflections.map(r =>
        reflectionService.getPracticeProgress(r.id, user.id)
      );
      const results = await Promise.all(progressPromises);
      setProgress(results.flat() as PracticeProgress[]);
    } catch (err) {
      console.error("[usePractices] Failed to fetch progress:", err);
    } finally {
      setIsSyncingProgress(false);
    }
  }, [user?.id, reflections]);

  // Stable reference to reflection IDs for dependency tracking
  const reflectionIds = useMemo(
    () => reflections.map(r => r.id).join(','),
    [reflections]
  );

  // Fetch progress when reflections change (based on IDs, not array reference)
  useEffect(() => {
    if (user?.id && reflections.length > 0) {
      fetchProgress();
    }
  }, [user?.id, reflectionIds]); // Use stable ID string instead of reflections array

  // Derive practices from ALL reflections
  const { practices, currentPractice, currentDayInCycle } = useMemo(() => {
    if (reflections.length === 0) {
      return {
        practices: [] as Practice[],
        currentPractice: null,
        currentDayInCycle: -1,
      };
    }

    // Use boostStatus if available, otherwise default to false (non-boost)
    const isBoostActive = Boolean(boostStatus?.isActive);
    const allPractices: Practice[] = [];
    // Build practices with progress info
    reflections.forEach((reflection) => {
      const reflectionPractices = buildPracticesFromReflection(reflection, progress, isBoostActive);
      allPractices.push(...reflectionPractices);
    });

    // Filter out future (unreleased) practices in production, but keep them in dev builds for testing
    const releasedPractices = allPractices.filter((p) => p.isReleased || !p.isFuture);

    // Latest reflection for current cycle info
    const latestReflection = currentReflection || reflections[0];
    const reflectionDate = new Date(latestReflection.created_at || new Date().toISOString());
    const dayInCycle = calculateDayInCycle(reflectionDate);

    // Find today's practice (from the latest reflection) - only if released
    const todayPractice = releasedPractices.find((p) =>
      p.reflectionId === latestReflection.id && p.isToday
    ) || null;

    return {
      practices: releasedPractices,
      currentPractice: todayPractice,
      currentDayInCycle: dayInCycle,
    };
  }, [reflections, currentReflection, progress, boostStatus]);

  useEffect(() => {
    if (!user?.id || practices.length === 0) return;

    const toRelease = practices.filter((practice) => !practice.isFuture && !practice.isReleased);
    if (toRelease.length === 0) return;

    let isCancelled = false;

    const persistReleases = async () => {
      await Promise.all(
        toRelease.map(async (practice) => {
          let retryCount = 0;
          const maxRetries = 3;
          
          while (retryCount < maxRetries) {
            try {
              const record = await reflectionService.markPracticeAsReleased(
                practice.reflectionId,
                user.id!,
                practice.dayNumber as 0 | 1 | 2
              );

              if (isCancelled || !record) return;

              setProgress((prev) => {
                const existingIndex = prev.findIndex(
                  (item) =>
                    item.reflection_id === practice.reflectionId &&
                    item.practice_index === practice.dayNumber
                );

                const updatedRecord = record as PracticeProgress;

                if (existingIndex >= 0) {
                  const next = [...prev];
                  next[existingIndex] = {
                    ...next[existingIndex],
                    ...updatedRecord,
                    is_released: true,
                  };
                  return next;
                }

                return [...prev, updatedRecord];
              });
              break; // Success, exit retry loop
              
            } catch (err: any) {
              // Handle SSL errors with retry
              if (err?.message?.includes('SSL handshake failed') || err?.message?.includes('525')) {
                retryCount++;
                if (retryCount < maxRetries) {
                  console.warn(`[usePractices] SSL error during practice release - retry ${retryCount}/${maxRetries}:`, err);
                  await new Promise(resolve => setTimeout(resolve, 1000 * retryCount)); // Exponential backoff
                  continue;
                } else {
                  console.error("[usePractices] SSL error after max retries - giving up:", err);
                  return;
                }
              }
              
              // Handle duplicate key errors gracefully
              if (err?.code === '23505' || err?.message?.includes('duplicate key')) {
                console.warn("[usePractices] Practice already released - skipping:", practice.reflectionId);
                return; // Skip duplicates
              }
              
              console.error("[usePractices] Failed to persist practice release:", err);
              return; // Exit on other errors
            }
          }
        })
      );
    };

    persistReleases();

    return () => {
      isCancelled = true;
    };
  }, [practices, user?.id]);

  // Determine if we're in initial loading state
  const isLoading = (reflections.length === 0 && isSyncing) || isSyncingProgress || isBoostLoading;

  // Load practices - triggers sync if stale
  const loadPractices = useCallback(async () => {
    if (!user?.id) return;

    // Background sync if stale
    if (isStale()) {
      await syncFromServer(user.id);
    }
  }, [user?.id, syncFromServer, isStale]);

  const markComplete = async (practiceId: string) => {
    if (!user?.id) return;
    const practice = practices.find(p => p.id === practiceId);
    if (!practice) return;

    try {
      await reflectionService.markPracticeAsComplete(
        practice.reflectionId,
        user.id,
        practice.dayNumber as 0 | 1 | 2
      );
      // Invalidate progress globally - triggers refetch in all usePractices consumers
      invalidateProgress();
      // Immediately refetch progress to update UI
      await fetchProgress();
    } catch (err) {
      console.error("[usePractices] Failed to mark complete:", err);
      throw err;
    }
  };

  // Force refresh - always syncs
  const refresh = useCallback(async () => {
    if (!user?.id) return;
    await Promise.all([
      syncFromServer(user.id),
      fetchProgress()
    ]);
  }, [user?.id, syncFromServer, fetchProgress]);

  // Initial load on mount
  useEffect(() => {
    if (user?.id) {
      loadPractices();
    }
  }, [user?.id, loadPractices]);

  // Refetch progress when invalidated (e.g., practice marked complete from another screen)
  useEffect(() => {
    if (progressUpdatedAt) {
      fetchProgress();
    }
  }, [progressUpdatedAt, fetchProgress]);

  return {
    practices,
    currentPractice,
    isLoading,
    isSyncing,
    error: syncError,
    currentDayInCycle,
    hasActiveCycle: currentDayInCycle >= 0 && currentDayInCycle <= 2,
    reflection: currentReflection || reflections[0] || null,
    refresh,
    markComplete,
  };
}
