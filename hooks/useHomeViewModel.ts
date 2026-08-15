/**
 * useHomeViewModel
 *
 * Pure (no rendering, no side effects) combiner that takes `useShareStatus()`
 * and `usePath()` and applies the spec §8 priority order to decide:
 *   - which center-card variant to show
 *   - whether the Path strip should sit above the hero
 *   - which hero variant to render (default vs. PathActiveHero)
 *
 * The home screen consumes this and never branches on share/path state
 * directly — all decisions are made here in one place so the priority rules
 * are easy to inspect and unit-test.
 */

import { useMemo } from "react";

import { usePath } from "@/hooks/usePath";
import { useShareStatus, type ShareStatus } from "@/hooks/useShareStatus";
import type { Path } from "@/types/path";

export type HomeHeroVariant = "default" | "path_active";

export type HomeCenterCardDescriptor =
  | {
      variant: "share_generating";
      message: string;
      iconName: string | null;
    }
  | {
      /**
       * Path arc + Day 1 are still being generated server-side.
       * Visually identical to share_generating ("Your reflection is being
       * prepared") but driven by Path lifecycle rather than a share record.
       */
      variant: "path_preparing";
      pathId: string;
    }
  | {
      variant: "share_ready";
      reflectionId: string;
      message: string;
      iconName: string | null;
    }
  | {
      variant: "share_queued";
      message: string;
      iconName: string | null;
      queueCount: number;
      dueAt: string | null;
    }
  | {
      variant: "open_path_day";
      pathId: string;
      currentDay: number;
      reflectionId: string | null;
    }
  | {
      variant: "walk_another";
      path: Path;
    }
  | {
      variant: "when_youre_ready";
    }
  | {
      variant: "share_locked";
      message: string;
      iconName: string | null;
      remainingText: string | null;
    }
  | {
      variant: "begin_a_path";
    }
  | {
      variant: "loading";
    }
  | {
      variant: "error";
    };

export interface HomeViewModel {
  centerCard: HomeCenterCardDescriptor;
  heroVariant: HomeHeroVariant;
  /** When true, render `<PathStatusStrip />` above the hero. */
  pathStripVisible: boolean;
  /**
   * When true, share/reflection states may still show the bottom
   * "Or begin a 7-day Path" shortcut because no Path is active/recent/dismissed.
   */
  beginPathShortcutVisible: boolean;
  /** Pass-throughs for screens that still need the underlying inputs. */
  share: ShareStatus;
  activePath: Path | null;
}

function pickShareCenterCard(
  share: ShareStatus,
):
  | Extract<
      HomeCenterCardDescriptor,
      {
        variant:
          | "share_generating"
          | "share_ready"
          | "share_queued"
          | "share_locked"
          | "loading"
          | "error";
      }
    >
  | null {
  switch (share.kind) {
    case "loading":
      return { variant: "loading" };
    case "error":
      return { variant: "error" };
    case "generating":
      return {
        variant: "share_generating",
        message: share.message,
        iconName: share.iconName,
      };
    case "ready_unread":
      return {
        variant: "share_ready",
        reflectionId: share.reflectionId,
        message: share.message,
        iconName: share.iconName,
      };
    case "queued":
      return {
        variant: "share_queued",
        message: share.message,
        iconName: share.iconName,
        queueCount: share.queueCount,
        dueAt: share.dueAt,
      };
    case "locked":
      // Locked w/ no unread — lower priority than active path.
      return null;
    case "idle":
      return null;
  }
}

/**
 * Pure derivation of HomeViewModel — exported for unit tests.
 *
 * Priority hierarchy (top wins, unified across share + path):
 *
 *   1.  loading / error pass-through
 *   2.  READY tier        — share_ready, open_path_day  (actionable)
 *   3.  PROCESSING tier   — share_generating, share_queued, path_preparing
 *   4.  walk_another      — path completed or expired/failed (recency-windowed)
 *   5.  when_youre_ready  — recent dismissal
 *   6.  share_locked      — fallback "still in cool-down" message
 *   7.  begin_a_path      — default empty state
 *
 * Core rule: **ready/actionable beats processing**. If the user has a
 * reflection waiting to be opened OR a Path Day to read, that always
 * wins over a background job still rendering. This prevents the
 * onboarding bug where the Path takes ~25s to generate while the share
 * arrives in ~10s — without this ordering, the slow Path would hide the
 * already-ready share.
 *
 * Within each tier, share wins ties over path: share state usually
 * reflects an explicit user action ("I just submitted") whereas Path
 * state is more passive ("the cron delivered Day 3 overnight"). When
 * both fire simultaneously the user is more likely to be looking for
 * what they just did.
 *
 * Boost is rendered by `<HomeBoostIndicator />` outside of this view
 * model and does not participate in this priority — it never blocks a
 * ready action.
 */
export function deriveHomeViewModel(
  share: ShareStatus,
  pathInputs: {
    activePath: Path | null;
    recentCompletedPath: Path | null;
    dismissedAt: string | null;
    isPathLoading?: boolean;
  },
): HomeViewModel {
  const {
    activePath,
    recentCompletedPath,
    dismissedAt,
    isPathLoading = false,
  } = pathInputs;
  const sharePicked = pickShareCenterCard(share);
  const canBeginPath =
    !isPathLoading && !activePath && !recentCompletedPath && !dismissedAt;

  // 1. Loading / error pass-through.
  if (
    sharePicked &&
    (sharePicked.variant === "loading" || sharePicked.variant === "error")
  ) {
    return {
      centerCard: sharePicked,
      heroVariant: activePath ? "path_active" : "default",
      pathStripVisible: Boolean(activePath),
      beginPathShortcutVisible: canBeginPath,
      share,
      activePath,
    };
  }

  // A path is in the "preparing" phase when it exists but Day 1 hasn't
  // been delivered yet. We key off currentDay rather than days[].status
  // so a placeholder row (arc_plan = {"days":{}}) still resolves as
  // preparing rather than crashing the days lookup.
  const pathIsPreparing = Boolean(activePath) && (activePath?.currentDay ?? 0) < 1;
  const pathHasUnreadDay =
    Boolean(activePath) && (activePath?.currentDay ?? 0) >= 1;

  // 2. READY tier — share wins ties (user's just-submitted reflection
  //    typically came from a recent explicit action; path day deliveries
  //    are passive). Both are surfaced as primary actionable CTAs.
  if (sharePicked?.variant === "share_ready") {
    return {
      centerCard: sharePicked,
      heroVariant: activePath ? "path_active" : "default",
      pathStripVisible: Boolean(activePath),
      beginPathShortcutVisible: canBeginPath,
      share,
      activePath,
    };
  }
  if (pathHasUnreadDay && activePath) {
    const dayEntry = activePath.days.find(
      (d) => d.day === Math.max(activePath.currentDay, 1),
    );
    return {
      centerCard: {
        variant: "open_path_day",
        pathId: activePath.id,
        currentDay: Math.max(activePath.currentDay, 1),
        reflectionId: dayEntry?.reflectionId ?? null,
      },
      heroVariant: "path_active",
      pathStripVisible: false,
      beginPathShortcutVisible: false,
      share,
      activePath,
    };
  }

  // 3. PROCESSING tier — fires only when no ready/actionable item is
  //    waiting. Share-first within the tier. share_queued is a "waiting
  //    for batch" state, semantically the same family as generating.
  if (
    sharePicked?.variant === "share_generating" ||
    sharePicked?.variant === "share_queued"
  ) {
    return {
      centerCard: sharePicked,
      heroVariant: activePath ? "path_active" : "default",
      pathStripVisible: Boolean(activePath),
      beginPathShortcutVisible: canBeginPath,
      share,
      activePath,
    };
  }
  if (pathIsPreparing && activePath) {
    return {
      centerCard: { variant: "path_preparing", pathId: activePath.id },
      heroVariant: "path_active",
      // Hide the strip while preparing — the strip names "Day N" which
      // doesn't exist yet during arc generation.
      pathStripVisible: false,
      beginPathShortcutVisible: false,
      share,
      activePath,
    };
  }

  // 4. walk_another — path concluded (completed or expired/failed).
  if (recentCompletedPath) {
    return {
      centerCard: { variant: "walk_another", path: recentCompletedPath },
      heroVariant: "default",
      pathStripVisible: false,
      beginPathShortcutVisible: false,
      share,
      activePath: null,
    };
  }

  // 6. when_youre_ready (recent dismissal).
  if (dismissedAt) {
    return {
      centerCard: { variant: "when_youre_ready" },
      heroVariant: "default",
      pathStripVisible: false,
      beginPathShortcutVisible: false,
      share,
      activePath: null,
    };
  }

  // 7. share_locked — fallback lock copy.
  if (share.kind === "locked") {
    return {
      centerCard: {
        variant: "share_locked",
        message: share.message,
        iconName: share.iconName,
        remainingText: share.remainingText,
      },
      heroVariant: "default",
      pathStripVisible: false,
      beginPathShortcutVisible: canBeginPath,
      share,
      activePath: null,
    };
  }

  // 8. begin_a_path.
  return {
    centerCard: { variant: "begin_a_path" },
    heroVariant: "default",
    pathStripVisible: false,
    beginPathShortcutVisible: false,
    share,
    activePath: null,
  };
}

export function useHomeViewModel(): HomeViewModel {
  const { status: share } = useShareStatus();
  const { activePath, recentCompletedPath, dismissedAt, isLoading } = usePath();

  // `share` (the `status` returned by useShareStatus) is already a stable
  // reference: useShareStatus memoizes it via useMemo keyed on
  // [lockBoostStatus, isLoading, isError], so it only changes identity when
  // its inputs change. Depending on the whole object here is therefore safe —
  // this memo hits as expected.
  return useMemo<HomeViewModel>(
    () =>
      deriveHomeViewModel(share, {
        activePath,
        recentCompletedPath,
        dismissedAt,
        isPathLoading: isLoading,
      }),
    [share, activePath, recentCompletedPath, dismissedAt, isLoading],
  );
}
