/**
 * Tests for deriveHomeViewModel — the pure derivation function backing the
 * useHomeViewModel hook. Verifies the spec §8 priority order across the
 * full matrix of share-status × path-state combinations.
 */

jest.mock("@/components/providers/AuthProvider", () => ({
  useAuthContext: jest.fn(),
  AuthProvider: () => null,
}));
jest.mock("@/services", () => ({}));
jest.mock("@/services/lockBoostService", () => ({ lockBoostService: {} }));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));

import { deriveHomeViewModel } from "@/hooks/useHomeViewModel";
import type { ShareStatus } from "@/hooks/useShareStatus";
import type { Path } from "@/types/path";

function fakePath(overrides: Partial<Path> = {}): Path {
  return {
    id: "p-1",
    userId: "u-1",
    intention: "Be more patient",
    status: "active",
    currentDay: 3,
    notificationCycle: 1,
    deliveryHour: 8,
    deliveryTimezone: "UTC",
    startedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    completedAt: null,
    days: [],
    ...overrides,
  };
}

const idleShare: ShareStatus = { kind: "idle", message: "...", iconName: null };
const loadingShare: ShareStatus = { kind: "loading" };
const errorShare: ShareStatus = { kind: "error" };
const generatingShare: ShareStatus = {
  kind: "generating",
  message: "Preparing your reflection.",
  iconName: "Main_light_bulb",
};
const readyShare: ShareStatus = {
  kind: "ready_unread",
  reflectionId: "r-1",
  message: "Your reflection is ready.",
  iconName: "Main_fire",
};
const queuedShare: ShareStatus = {
  kind: "queued",
  queueCount: 1,
  message: "Queue",
  iconName: null,
  dueAt: null,
};
const lockedShare: ShareStatus = {
  kind: "locked",
  message: "Lock",
  iconName: null,
  remainingText: "2 days",
};

const noPath = {
  activePath: null,
  recentCompletedPath: null,
  dismissedAt: null,
};

describe("deriveHomeViewModel priority order (spec §8)", () => {
  it("loading state passes through to center card", () => {
    const r = deriveHomeViewModel(loadingShare, noPath);
    expect(r.centerCard.variant).toBe("loading");
    expect(r.beginPathShortcutVisible).toBe(true);
  });

  it("error state passes through to center card", () => {
    const r = deriveHomeViewModel(errorShare, noPath);
    expect(r.centerCard.variant).toBe("error");
    expect(r.beginPathShortcutVisible).toBe(true);
  });

  it("open_path_day (ready) wins over share_generating (processing) — ready beats processing", () => {
    // Regression: the old behavior had share state always trump path
    // state, which meant a slow Path arc could hide a ready reflection
    // during onboarding. Ready/actionable items must beat processing.
    const r = deriveHomeViewModel(generatingShare, {
      activePath: fakePath(),
      recentCompletedPath: null,
      dismissedAt: null,
    });
    expect(r.centerCard.variant).toBe("open_path_day");
    expect(r.heroVariant).toBe("path_active");
    expect(r.beginPathShortcutVisible).toBe(false);
  });

  it("path_preparing appears when path exists with no day delivered and share is idle", () => {
    const r = deriveHomeViewModel(idleShare, {
      activePath: fakePath({ currentDay: 0 }),
      recentCompletedPath: null,
      dismissedAt: null,
    });
    expect(r.centerCard.variant).toBe("path_preparing");
    expect(r.heroVariant).toBe("path_active");
    expect(r.pathStripVisible).toBe(false);
  });

  it("share_ready wins over an active path with an unread day (ready-tier share-first tiebreak)", () => {
    const r = deriveHomeViewModel(readyShare, {
      activePath: fakePath(),
      recentCompletedPath: null,
      dismissedAt: null,
    });
    expect(r.centerCard.variant).toBe("share_ready");
    expect(r.beginPathShortcutVisible).toBe(false);
  });

  it("open_path_day wins over share_queued (ready beats processing)", () => {
    const r = deriveHomeViewModel(queuedShare, {
      activePath: fakePath(),
      recentCompletedPath: null,
      dismissedAt: null,
    });
    expect(r.centerCard.variant).toBe("open_path_day");
    expect(r.beginPathShortcutVisible).toBe(false);
  });

  describe("onboarding regression: share ready while path preparing", () => {
    it("share_ready beats path_preparing — ready beats processing", () => {
      // The exact bug: onboarding triggers both, share completes in ~10s
      // and lands as ready_unread, path arc still preparing at ~25s.
      // Home must show the ready share, NOT the path_preparing card.
      const r = deriveHomeViewModel(readyShare, {
        activePath: fakePath({ currentDay: 0 }),
        recentCompletedPath: null,
        dismissedAt: null,
      });
      expect(r.centerCard.variant).toBe("share_ready");
      // Path is still preparing in the background; hero stays warm so the
      // path strip can resume rendering once Day 1 lands.
      expect(r.heroVariant).toBe("path_active");
    });

    it("after the user views the reflection, path_preparing takes over", () => {
      // unviewedReflectionId clears once the user opens it → share kind
      // becomes idle. path_preparing should now surface so the user
      // knows the Path is still generating.
      const r = deriveHomeViewModel(idleShare, {
        activePath: fakePath({ currentDay: 0 }),
        recentCompletedPath: null,
        dismissedAt: null,
      });
      expect(r.centerCard.variant).toBe("path_preparing");
    });

    it("once path Day 1 lands while share already viewed, open_path_day shows", () => {
      const r = deriveHomeViewModel(idleShare, {
        activePath: fakePath({ currentDay: 1 }),
        recentCompletedPath: null,
        dismissedAt: null,
      });
      expect(r.centerCard.variant).toBe("open_path_day");
      if (r.centerCard.variant === "open_path_day") {
        expect(r.centerCard.currentDay).toBe(1);
      }
    });

    it("both ready: share_ready wins (share-first tiebreak within ready tier)", () => {
      const r = deriveHomeViewModel(readyShare, {
        activePath: fakePath({ currentDay: 3 }),
        recentCompletedPath: null,
        dismissedAt: null,
      });
      expect(r.centerCard.variant).toBe("share_ready");
    });
  });

  it("path_active wins over share_locked", () => {
    const r = deriveHomeViewModel(lockedShare, {
      activePath: fakePath(),
      recentCompletedPath: null,
      dismissedAt: null,
    });
    expect(r.centerCard.variant).toBe("open_path_day");
  });

  it("path_active wins when share is idle", () => {
    const r = deriveHomeViewModel(idleShare, {
      activePath: fakePath({ currentDay: 5 }),
      recentCompletedPath: null,
      dismissedAt: null,
    });
    expect(r.centerCard.variant).toBe("open_path_day");
    if (r.centerCard.variant === "open_path_day") {
      expect(r.centerCard.currentDay).toBe(5);
    }
  });

  it("walk_another shows when recently completed path exists and no active path", () => {
    const completed = fakePath({
      status: "completed",
      completedAt: new Date().toISOString(),
    });
    const r = deriveHomeViewModel(idleShare, {
      activePath: null,
      recentCompletedPath: completed,
      dismissedAt: null,
    });
    expect(r.centerCard.variant).toBe("walk_another");
    if (r.centerCard.variant === "walk_another") {
      expect(r.centerCard.path.id).toBe(completed.id);
    }
  });

  it("when_youre_ready shows when path dismissed and no active/completed", () => {
    const r = deriveHomeViewModel(idleShare, {
      activePath: null,
      recentCompletedPath: null,
      dismissedAt: new Date().toISOString(),
    });
    expect(r.centerCard.variant).toBe("when_youre_ready");
  });

  it("share_locked is selected when no path and share is locked", () => {
    const r = deriveHomeViewModel(lockedShare, noPath);
    expect(r.centerCard.variant).toBe("share_locked");
    expect(r.beginPathShortcutVisible).toBe(true);
  });

  it("begin_a_path is the default when nothing actionable", () => {
    const r = deriveHomeViewModel(idleShare, noPath);
    expect(r.centerCard.variant).toBe("begin_a_path");
    expect(r.beginPathShortcutVisible).toBe(false);
  });

  it("share_ready still exposes begin Path shortcut when no Path state exists", () => {
    const r = deriveHomeViewModel(readyShare, noPath);
    expect(r.centerCard.variant).toBe("share_ready");
    expect(r.beginPathShortcutVisible).toBe(true);
  });

  it("does not expose begin Path shortcut while Path state is still hydrating", () => {
    const r = deriveHomeViewModel(readyShare, {
      ...noPath,
      isPathLoading: true,
    });
    expect(r.centerCard.variant).toBe("share_ready");
    expect(r.beginPathShortcutVisible).toBe(false);
  });

  it("hero is default when no active path", () => {
    const r = deriveHomeViewModel(idleShare, noPath);
    expect(r.heroVariant).toBe("default");
    expect(r.pathStripVisible).toBe(false);
  });

  it("hero is path_active when active path even if share is generating", () => {
    const r = deriveHomeViewModel(generatingShare, {
      activePath: fakePath(),
      recentCompletedPath: null,
      dismissedAt: null,
    });
    expect(r.heroVariant).toBe("path_active");
  });
});
