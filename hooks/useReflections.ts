/**
 * useReflections Hook
 *
 * Data access hook for reflection list operations.
 * Handles loading reflections and formatting for display.
 * Reflections are read-only here (created via Sharing flow).
 *
 * Uses stale-while-revalidate caching:
 * - Returns cached data immediately for instant UI
 * - Background syncs from server when data is stale (>5 min)
 * - Persists to AsyncStorage for offline support
 */

import { useMemo, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { useUserStore } from "@/stores/userStore";
import { useReflectionStore } from "@/stores/reflectionStore";
import type { Reflection } from "@/types";

const REFLECTIONS_KEY = ["reflections"] as const;

/**
 * Display-formatted reflection for the list screen
 */
export interface ReflectionDisplay {
  id: string;
  title: string;
  dateLabel: string;
  preview: string;
  createdAt: string;
  pathId?: string | null;
}

interface UseReflectionsReturn {
  // State
  reflections: ReflectionDisplay[];
  isLoading: boolean;
  isSyncing: boolean;
  error: string | null;
  hasReflections: boolean;

  // Pagination
  hasMore: boolean;
  isLoadingMore: boolean;
  loadMoreError: string | null;

  // Actions
  loadReflections: () => Promise<Reflection[] | undefined>;
  loadMore: () => void;
  retryLoadMore: () => void;
  clearError: () => void;
}

/**
 * Format a date string into a display label
 * Returns: "TODAY", "YESTERDAY", or formatted date like "DECEMBER 5"
 */
function formatDateLabel(dateString: string): string {
  const date = new Date(dateString);
  const now = new Date();

  // Reset to start of day for comparison
  const dateStart = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const nowStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const diffDays = Math.floor(
    (nowStart.getTime() - dateStart.getTime()) / (1000 * 60 * 60 * 24)
  );

  if (diffDays === 0) return "TODAY";
  if (diffDays === 1) return "YESTERDAY";

  // Format as "DECEMBER 5"
  return date
    .toLocaleDateString("en-US", { month: "long", day: "numeric" })
    .toUpperCase();
}

/**
 * Format a reflection for display in the list
 */
function formatReflectionForDisplay(
  reflection: Reflection,
  index: number
): ReflectionDisplay {
  // Use story title or canonical ref as title, fallback to "Reflection N"
  const title =
    reflection.story_title ||
    reflection.canonical_ref ||
    `Reflection ${index + 1}`;

  // Create a preview from bridge text (first 100 chars)
  const preview =
    reflection.bridge_text?.substring(0, 100) + "..." || "No content";

  return {
    id: reflection.id,
    title,
    dateLabel: formatDateLabel(reflection.created_at),
    preview,
    createdAt: reflection.created_at,
    pathId: (reflection as { path_id?: string | null }).path_id ?? null,
  };
}

export function useReflections(): UseReflectionsReturn {
  const { user } = useUserStore();

  // Use reflection store for cached data
  const {
    reflections: rawReflections,
    isSyncing,
    syncError,
    syncFromServer,
    isStale,
    hasMore,
    isLoadingMore,
    loadMoreError,
    loadMore: loadMoreFromStore,
  } = useReflectionStore();

  const query = useQuery({
    queryKey: [...REFLECTIONS_KEY, user?.id ?? ""],
    queryFn: async () => {
      if (!user?.id) throw new Error("User ID required");

      if (isStale()) {
        await syncFromServer(user.id);
      }

      return useReflectionStore.getState().reflections;
    },
    enabled: Boolean(user?.id),
    staleTime: 60 * 1000,
    gcTime: 10 * 60 * 1000,
    retry: 2,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    // Calmer polling cadence: 60s instead of 10s, and no background polling.
    // Reflections change rarely (created only via the Sharing flow), so a tight
    // 10s interval that also ran while backgrounded burned battery/network with
    // little benefit. Focus/reconnect/mount refetches still keep data fresh.
    refetchInterval: 60 * 1000,
    refetchIntervalInBackground: false,
  });

  // Format reflections for display (memoized for performance)
  const reflections = useMemo(() => {
    const totalCount = rawReflections.length;
    return rawReflections
      .filter((reflection) => !(reflection as { path_id?: string | null }).path_id)
      .map((reflection, index) =>
        formatReflectionForDisplay(reflection, totalCount - index - 1)
      );
  }, [rawReflections]);

  // Determine if we're in initial loading state
  const isLoading = query.isLoading || (rawReflections.length === 0 && isSyncing);
  const error = query.error instanceof Error
    ? query.error.message
    : query.error
      ? "Failed to load reflections. Please try again."
      : syncError;

  // Load reflections - triggers sync if stale.
  // Depend on the stable `query.refetch` reference (not the whole `query`
  // object, which react-query recreates every render) so this callback stays
  // stable — otherwise focus effects that list it as a dep re-run on every
  // render and loop.
  const { refetch } = query;
  const loadReflections = useCallback(async () => {
    if (!user?.id) return [];

    await refetch();

    // Return current reflections for immediate use
    return useReflectionStore.getState().reflections;
  }, [user?.id, refetch]);

  const clearError = useCallback(() => {
    // Sync error is managed by store, but we can trigger a new sync to clear it
  }, []);

  // Fetch the next page of older reflections. No-op while a page is in flight,
  // exhausted, or a full sync is running (guarded inside the store).
  const loadMore = useCallback(() => {
    if (!user?.id) return;
    void loadMoreFromStore(user.id);
  }, [user?.id, loadMoreFromStore]);

  // Retry after a failed loadMore — same call, the store clears loadMoreError.
  const retryLoadMore = useCallback(() => {
    if (!user?.id) return;
    void loadMoreFromStore(user.id);
  }, [user?.id, loadMoreFromStore]);

  return {
    reflections,
    isLoading,
    isSyncing,
    error,
    hasReflections: reflections.length > 0,
    hasMore,
    isLoadingMore,
    loadMoreError,
    loadReflections,
    loadMore,
    retryLoadMore,
    clearError,
  };
}
