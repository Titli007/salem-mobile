/**
 * Tests for Path lifecycle status transitions as they surface in the home
 * view model. Verifies that each transition flips the centerCard variant to
 * the expected next state.
 *
 *   path created      → still no UI change until Day 1 delivered (preparing)
 *   Day 1 delivered   → open_path_day (currentDay = 1)
 *   Day 3 delivered   → open_path_day (currentDay = 3)
 *   Day 7 delivered   → walk_another (via recentCompletedPath)
 *   user dismisses    → when_youre_ready
 *   new path created  → back to open_path_day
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
import type { Path, PathDay } from "@/types/path";

const idleShare: ShareStatus = { kind: "idle", message: "", iconName: null };

function pathWithDays(
  currentDay: number,
  delivered: number[],
  overrides: Partial<Path> = {},
): Path {
  const days: PathDay[] = Array.from({ length: 7 }, (_, i) => {
    const day = i + 1;
    return {
      day,
      uid: `story-${day}`,
      title: `Day ${day} story`,
      canonicalRef: "Genesis 1:1",
      arcRole: "deepening",
      oneLine: `Day ${day} one-line`,
      status: delivered.includes(day) ? "delivered" : "pending",
      scheduledAt: "2026-05-08T08:00:00Z",
      hebrewTerms: [],
      reflectionId: delivered.includes(day) ? `r-${day}` : undefined,
    };
  });
  return {
    id: "p-1",
    userId: "u-1",
    intention: "Be more patient",
    status: "active",
    currentDay,
    notificationCycle: 1,
    deliveryHour: 8,
    deliveryTimezone: "UTC",
    startedAt: "2026-05-08T08:00:00Z",
    createdAt: "2026-05-08T08:00:00Z",
    completedAt: null,
    days,
    ...overrides,
  };
}

describe("Path lifecycle — home view-model transitions", () => {
  it("Day 1 just delivered → centerCard = open_path_day, currentDay=1", () => {
    const r = deriveHomeViewModel(idleShare, {
      activePath: pathWithDays(1, [1]),
      recentCompletedPath: null,
      dismissedAt: null,
    });
    expect(r.centerCard.variant).toBe("open_path_day");
    if (r.centerCard.variant === "open_path_day") {
      expect(r.centerCard.currentDay).toBe(1);
      expect(r.centerCard.reflectionId).toBe("r-1");
    }
  });

  it("Day 3 mid-path → centerCard = open_path_day with currentDay=3 + correct reflectionId", () => {
    const r = deriveHomeViewModel(idleShare, {
      activePath: pathWithDays(3, [1, 2, 3]),
      recentCompletedPath: null,
      dismissedAt: null,
    });
    expect(r.centerCard.variant).toBe("open_path_day");
    if (r.centerCard.variant === "open_path_day") {
      expect(r.centerCard.currentDay).toBe(3);
      expect(r.centerCard.reflectionId).toBe("r-3");
    }
  });

  it("Day 7 completed → activePath is null, recentCompletedPath drives walk_another", () => {
    const completed = pathWithDays(7, [1, 2, 3, 4, 5, 6, 7], {
      status: "completed",
      completedAt: new Date().toISOString(),
    });
    const r = deriveHomeViewModel(idleShare, {
      activePath: null,
      recentCompletedPath: completed,
      dismissedAt: null,
    });
    expect(r.centerCard.variant).toBe("walk_another");
  });

  it("user dismisses after completion → centerCard = when_youre_ready", () => {
    const r = deriveHomeViewModel(idleShare, {
      activePath: null,
      recentCompletedPath: null,
      dismissedAt: new Date().toISOString(),
    });
    expect(r.centerCard.variant).toBe("when_youre_ready");
  });

  it("Path pending Day 1 (current_day = 0) surfaces as path_preparing", () => {
    // Edge case: Path created but Day 1 not yet delivered. The home view
    // model now distinguishes this from a delivered-but-unread day —
    // path_preparing reads "Your reflection is being prepared" and only
    // flips to open_path_day once Day 1 actually arrives.
    const r = deriveHomeViewModel(idleShare, {
      activePath: pathWithDays(0, []),
      recentCompletedPath: null,
      dismissedAt: null,
    });
    expect(r.centerCard.variant).toBe("path_preparing");
    expect(r.heroVariant).toBe("path_active");
    expect(r.pathStripVisible).toBe(false);
  });

  it("active Path with unread Day + share-generating → open_path_day wins (ready beats processing)", () => {
    // Updated for the unified priority: an unread Path day is an actionable
    // ready item and must beat a share that's still generating.
    const r = deriveHomeViewModel(
      { kind: "generating", message: "Preparing", iconName: null },
      { activePath: pathWithDays(3, [1, 2, 3]), recentCompletedPath: null, dismissedAt: null },
    );
    expect(r.centerCard.variant).toBe("open_path_day");
    expect(r.heroVariant).toBe("path_active");
    // open_path_day owns the center card so we don't double-render Day N.
    expect(r.pathStripVisible).toBe(false);
  });
});
