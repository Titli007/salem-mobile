/**
 * usePracticesInfinite Hook
 *
 * Paginated counterpart to usePractices, used by the Practices list screen.
 * Each journey maps 1:1 to a reflection, so we can page reflections newest-first
 * (keyset on created_at via the get-practices edge function) and derive journeys
 * per page without breaking grouping.
 *
 * The shared usePractices hook is intentionally left non-paginated — the
 * practice detail screen looks up a practice by id across the full set, so it
 * still needs everything. This hook is scoped to the list only.
 */

import { useCallback, useEffect, useMemo, useRef } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { practicesService } from "@/services/practicesService";
import { useUserStore } from "@/stores/userStore";
import { useBoostStatus } from "@/hooks/useBoostStatus";
import { enhancePractices, type EnhancedPractice } from "@/hooks/usePractices";

const PRACTICES_INFINITE_KEY = "practices-infinite";
const PRACTICES_KEY = "practices";

// Reflections per page. Each yields up to one journey (3 practices) on screen.
const PAGE_SIZE = 10;

export function usePracticesInfinite() {
  const { user } = useUserStore();
  const userId = user?.id;
  const queryClient = useQueryClient();
  const { boostStatus } = useBoostStatus(userId);
  const isBoostActive = Boolean(boostStatus?.isActive);

  const query = useInfiniteQuery({
    queryKey: [PRACTICES_INFINITE_KEY, userId, isBoostActive],
    queryFn: ({ pageParam }) => {
      if (!userId) throw new Error("User ID required");
      return practicesService.getPractices(userId, isBoostActive, {
        limit: PAGE_SIZE,
        cursor: pageParam as string | null,
      });
    },
    enabled: Boolean(userId),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) =>
      lastPage.hasMore ? lastPage.nextCursor : undefined,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  // Flatten loaded pages and de-duplicate by id. Keyset pages shouldn't
  // overlap, but a created_at tie at a page boundary could repeat a row — the
  // dedupe guarantees the rendered list never shows the same item twice.
  const basePractices = useMemo(() => {
    const pages = query.data?.pages ?? [];
    const seen = new Set<string>();
    const result = [] as (typeof pages)[number]["practices"];
    for (const page of pages) {
      for (const practice of page.practices) {
        if (seen.has(practice.id)) continue;
        seen.add(practice.id);
        result.push(practice);
      }
    }
    return result;
  }, [query.data?.pages]);

  const practices: EnhancedPractice[] = useMemo(
    () => enhancePractices(basePractices, isBoostActive),
    [basePractices, isBoostActive],
  );

  // Persist release state for any practice the user has now reached (no longer
  // future). Mirrors usePractices so visiting the list keeps releases durable.
  const releaseAttemptedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!userId || practices.length === 0) return;

    const toRelease = practices.filter(
      (practice) =>
        !practice.isFuture &&
        !practice.isReleased &&
        !releaseAttemptedRef.current.has(practice.id),
    );

    if (toRelease.length === 0) return;

    let isCancelled = false;

    const persistReleases = async () => {
      for (const practice of toRelease) {
        releaseAttemptedRef.current.add(practice.id);
        try {
          await practicesService.releasePractice(
            userId,
            practice.reflectionId,
            practice.dayNumber,
          );
        } catch (error) {
          console.error(
            "[usePracticesInfinite] Failed to persist practice release",
            error,
          );
        }
        if (isCancelled) return;
      }

      if (!isCancelled) {
        queryClient.invalidateQueries({
          queryKey: [PRACTICES_INFINITE_KEY, userId],
        });
        queryClient.invalidateQueries({ queryKey: [PRACTICES_KEY, userId] });
      }
    };

    persistReleases();

    return () => {
      isCancelled = true;
    };
  }, [practices, userId, queryClient]);

  // react-query recreates the `query` object every render, but `refetch` and
  // `fetchNextPage` are stable references — depend on those so these callbacks
  // stay stable and don't retrigger focus effects (infinite render loop).
  const { refetch, fetchNextPage, hasNextPage, isFetchingNextPage } = query;

  const refresh = useCallback(async (): Promise<void> => {
    if (!userId) return;
    // Refetches all currently-loaded pages, preserving scroll depth.
    await refetch();
  }, [refetch, userId]);

  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) {
      void fetchNextPage();
    }
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const retryLoadMore = useCallback(() => {
    void fetchNextPage();
  }, [fetchNextPage]);

  const loadMoreError = query.isFetchNextPageError
    ? (query.error as Error)?.message || "Failed to load more practices"
    : null;

  return {
    practices,
    // Only treat as a full-screen error/loading when nothing has loaded yet;
    // page-level failures surface at the bottom via loadMoreError.
    isLoading: query.isLoading,
    error: basePractices.length === 0 ? query.error : null,
    refresh,
    isBoostActive,
    // Pagination
    hasMore: Boolean(query.hasNextPage),
    isLoadingMore: query.isFetchingNextPage,
    loadMore,
    retryLoadMore,
    loadMoreError,
  };
}
