/**
 * usePath
 *
 * Phase 1 hook surface for the Path v0.1 feature. Returns the active Path
 * (from `pathStore`) and a derived home center-card state. Reads from mock
 * fixtures while the backend is being built; Phase 3 will swap the read path
 * to a real `pathService.getHomeState()` call without changing this API.
 */

import { useCallback, useMemo } from "react";

import {
  isCompletedRecent,
  isDismissedRecent,
  usePathStore,
} from "@/stores/pathStore";
import type { HomeCardState, Path } from "@/types/path";

interface UsePathResult {
  /** The user's currently active Path, if any. */
  activePath: Path | null;
  /** Most recently completed Path within the "walk another" window. */
  recentCompletedPath: Path | null;
  /** ISO timestamp of the last dismiss action; null if none / expired. */
  dismissedAt: string | null;
  /**
   * Computed home center-card variant, applying spec §8 priority order
   * (share > active path > recently completed > recently dismissed > begin).
   */
  homeCardState: HomeCardState;
  /** True until `pathStore` has rehydrated from AsyncStorage. */
  isLoading: boolean;
  /** Convenience: derived from `activePath?.currentDay`. */
  currentDay: number;
  /** Convenience: derived from `activePath?.intention`. */
  intention: string | null;
  setActivePath: (path: Path | null) => void;
  /** Sets the walk_another candidate without touching activePath. */
  setRecentCompletedPath: (path: Path | null) => void;
  dismiss: () => void;
  clearDismissed: () => void;
  markCompleted: (path: Path) => void;
}

export function usePath(): UsePathResult {
  const activePath = usePathStore((s) => s.activePath);
  const dismissedAt = usePathStore((s) => s.dismissedAt);
  const recentlyCompletedPath = usePathStore((s) => s.recentlyCompletedPath);
  const mockOverride = usePathStore((s) => s.mockHomeCardOverride);
  const hasHydrated = usePathStore((s) => s._hasHydrated);

  const setActivePath = usePathStore((s) => s.setActivePath);
  const setRecentCompletedPath = usePathStore((s) => s.setRecentCompletedPath);
  const markDismissed = usePathStore((s) => s.markDismissed);
  const clearDismissed = usePathStore((s) => s.clearDismissed);
  const markCompleted = usePathStore((s) => s.markCompleted);

  const dismissedRecent = isDismissedRecent(dismissedAt);
  const completedRecent = isCompletedRecent(recentlyCompletedPath);

  const homeCardState = useMemo<HomeCardState>(() => {
    if (mockOverride) return mockOverride;
    if (activePath) return "open_path_day";
    if (completedRecent) return "walk_another";
    if (dismissedRecent) return "when_youre_ready";
    return "begin_a_path";
  }, [mockOverride, activePath, completedRecent, dismissedRecent]);

  const dismiss = useCallback(() => {
    markDismissed();
  }, [markDismissed]);

  return {
    activePath,
    recentCompletedPath: completedRecent ? recentlyCompletedPath : null,
    dismissedAt: dismissedRecent ? dismissedAt : null,
    homeCardState,
    isLoading: !hasHydrated,
    currentDay: activePath?.currentDay ?? 0,
    intention: activePath?.intention ?? null,
    setActivePath,
    setRecentCompletedPath,
    dismiss,
    clearDismissed,
    markCompleted,
  };
}
