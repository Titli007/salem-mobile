/**
 * Path Store
 *
 * Holds client-side state for the Path v0.1 feature:
 *   - the active Path object (or null)
 *   - the most-recent dismissed timestamp (for the "When you're ready" home card)
 *   - the most-recent completed Path metadata (for the "Walk another" home card)
 *
 * Phase 1 reads/writes here against mock fixtures. Phase 3 will populate
 * `setActivePath` from the `get-home-state` edge function and the cron-driven
 * push-notification handler.
 */

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  PATH_COMPLETED_RECENT_WINDOW_MS,
  PATH_DISMISSED_RECENT_WINDOW_MS,
} from "@/constants/path";
import type { HomeCardState, Path } from "@/types/path";

interface PathState {
  activePath: Path | null;
  /** ISO timestamp of when the user last tapped "Maybe later" / "Not yet". */
  dismissedAt: string | null;
  /**
   * Snapshot of the most recently completed Path. Used to drive the
   * "Walk another" center card without re-fetching.
   */
  recentlyCompletedPath: Path | null;
  /**
   * Path id returned from `createPath` while we wait for Day 1 to be
   * generated. Only populated between intake submit and the confirm
   * screen's polling completion.
   */
  pendingPathId: string | null;
  /**
   * Dev-only override for the home center card; lets QA / design walk
   * through every state without setting up real data. Always `null` outside
   * of debug builds.
   */
  mockHomeCardOverride: HomeCardState | null;
  /** Tracks whether `pathStore` has rehydrated from disk. */
  _hasHydrated: boolean;

  setActivePath: (path: Path | null) => void;
  markDismissed: () => void;
  clearDismissed: () => void;
  markCompleted: (path: Path) => void;
  /**
   * Sets the recentlyCompletedPath slot without touching activePath.
   * Used by server hydration / realtime when we discover a recently
   * completed-or-expired Path that should drive the walk_another card.
   */
  setRecentCompletedPath: (path: Path | null) => void;
  clearRecentCompleted: () => void;
  setPendingPathId: (pathId: string | null) => void;
  setMockHomeCardOverride: (state: HomeCardState | null) => void;
  reset: () => void;
  setHasHydrated: (value: boolean) => void;
}

type PersistedPathState = Pick<
  PathState,
  "activePath" | "dismissedAt" | "recentlyCompletedPath" | "pendingPathId"
>;

export const usePathStore = create<PathState>()(
  persist(
    (set) => ({
      activePath: null,
      dismissedAt: null,
      recentlyCompletedPath: null,
      pendingPathId: null,
      mockHomeCardOverride: null,
      _hasHydrated: false,

      setActivePath: (path) => set({ activePath: path }),

      markDismissed: () =>
        set({ dismissedAt: new Date().toISOString() }),

      clearDismissed: () => set({ dismissedAt: null }),

      markCompleted: (path) =>
        set({
          activePath: null,
          recentlyCompletedPath: path,
        }),

      setRecentCompletedPath: (path) =>
        set({ recentlyCompletedPath: path }),

      clearRecentCompleted: () => set({ recentlyCompletedPath: null }),

      setPendingPathId: (pathId) => set({ pendingPathId: pathId }),

      setMockHomeCardOverride: (state) =>
        set({ mockHomeCardOverride: state }),

      reset: () =>
        set({
          activePath: null,
          dismissedAt: null,
          recentlyCompletedPath: null,
          pendingPathId: null,
          mockHomeCardOverride: null,
        }),

      setHasHydrated: (value) => set({ _hasHydrated: value }),
    }),
    {
      name: "shalem-path-store",
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state): PersistedPathState => ({
        activePath: state.activePath,
        dismissedAt: state.dismissedAt,
        recentlyCompletedPath: state.recentlyCompletedPath,
        pendingPathId: state.pendingPathId,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    },
  ),
);

/** Returns true when the dismissedAt timestamp is still within the recent window. */
export function isDismissedRecent(dismissedAt: string | null): boolean {
  if (!dismissedAt) return false;
  const ts = Date.parse(dismissedAt);
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts < PATH_DISMISSED_RECENT_WINDOW_MS;
}

/** Returns true when the completed path is still within the "walk another" window. */
export function isCompletedRecent(path: Path | null): boolean {
  if (!path?.completedAt) return false;
  const ts = Date.parse(path.completedAt);
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts < PATH_COMPLETED_RECENT_WINDOW_MS;
}
