/**
 * Tests for deriveShareStatus — pure mapping from LockBoostStatus to the
 * typed discriminated ShareStatus union used by useHomeViewModel.
 */

// Stub out the transitive native deps that import expo-in-app-updates.
// useShareStatus → useLockBoostStatus → AuthProvider → services/index.
jest.mock("@/components/providers/AuthProvider", () => ({
  useAuthContext: jest.fn(),
  AuthProvider: () => null,
}));
jest.mock("@/services", () => ({}));
jest.mock("@/services/lockBoostService", () => ({ lockBoostService: {} }));

import { deriveShareStatus } from "@/hooks/useShareStatus";
import type { LockBoostStatus } from "@/services/lockBoostService";

function makeRaw(overrides: Partial<LockBoostStatus>): LockBoostStatus {
  return {
    isLockInPeriod: false,
    lockInExpiresIn: null,
    queueCount: 0,
    isBoostActivated: false,
    lastReflectionAvailableIn: null,
    queuedReflectionDueAt: null,
    queuedReflectionDueIn: null,
    homeMessage: "",
    unviewedReflectionId: null,
    iconName: null,
    processingType: "ready",
    isReady: false,
    isLocked: false,
    remainingText: "",
    userType: "regular",
    boostDay: null,
    boostDaysRemaining: null,
    boostSummaryText: "",
    canShowBoostOffer: false,
    subscriptionStatus: "active",
    canActivate: false,
    cooldownDaysRemaining: 0,
    ...overrides,
  };
}

describe("deriveShareStatus", () => {
  it("returns loading when isLoading=true and no cached data", () => {
    expect(deriveShareStatus(null, true, false).kind).toBe("loading");
  });

  it("returns error when isError=true and no cached data", () => {
    expect(deriveShareStatus(null, false, true).kind).toBe("error");
  });

  it("returns ready_unread when unviewedReflectionId is set", () => {
    const r = deriveShareStatus(
      makeRaw({
        unviewedReflectionId: "r-1",
        homeMessage: "Your reflection is ready.",
        iconName: "Main_fire",
      }),
      false,
      false,
    );
    expect(r.kind).toBe("ready_unread");
    if (r.kind === "ready_unread") {
      expect(r.reflectionId).toBe("r-1");
      expect(r.message).toBe("Your reflection is ready.");
      expect(r.iconName).toBe("Main_fire");
    }
  });

  it("returns generating when processingType=loading", () => {
    const r = deriveShareStatus(
      makeRaw({ processingType: "loading", homeMessage: "Preparing..." }),
      false,
      false,
    );
    expect(r.kind).toBe("generating");
  });

  it("returns generating when processingType=realtime", () => {
    const r = deriveShareStatus(
      makeRaw({ processingType: "realtime", homeMessage: "..." }),
      false,
      false,
    );
    expect(r.kind).toBe("generating");
  });

  it("returns queued when processingType=queued and queueCount>0", () => {
    const r = deriveShareStatus(
      makeRaw({
        processingType: "queued",
        queueCount: 2,
        queuedReflectionDueAt: "2026-05-11T20:00:00Z",
      }),
      false,
      false,
    );
    expect(r.kind).toBe("queued");
    if (r.kind === "queued") {
      expect(r.queueCount).toBe(2);
      expect(r.dueAt).toBe("2026-05-11T20:00:00Z");
    }
  });

  it("returns locked when isLockInPeriod=true and no unread", () => {
    const r = deriveShareStatus(
      makeRaw({
        isLockInPeriod: true,
        remainingText: "Lock lifts in 2 days.",
      }),
      false,
      false,
    );
    expect(r.kind).toBe("locked");
    if (r.kind === "locked") {
      expect(r.remainingText).toBe("Lock lifts in 2 days.");
    }
  });

  it("returns idle when nothing actionable", () => {
    const r = deriveShareStatus(
      makeRaw({ homeMessage: "Share what you are feeling." }),
      false,
      false,
    );
    expect(r.kind).toBe("idle");
  });

  it("ready_unread wins over a lock period (would be safer to surface the unread)", () => {
    const r = deriveShareStatus(
      makeRaw({
        unviewedReflectionId: "r-1",
        isLockInPeriod: true,
      }),
      false,
      false,
    );
    expect(r.kind).toBe("ready_unread");
  });
});
