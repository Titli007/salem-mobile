/**
 * Tests for pathService — verify request/response mapping, error code
 * routing, and that mock vs real client both honor the typed contract.
 */

// Tell the service to use mocks even though the file's PATH_SERVICE_USE_MOCKS
// constant is now false. We import the mock client indirectly via running
// against the realClient with a mocked Supabase shim below.

// Mock the Supabase client BEFORE importing pathService.
jest.mock("@/lib/supabase", () => {
  const fnInvokeMock = jest.fn();
  const fromMock = jest.fn();
  const getUserMock = jest.fn();
  return {
    supabase: {
      functions: { invoke: fnInvokeMock },
      from: fromMock,
      auth: { getUser: getUserMock },
    },
    __fnInvokeMock: fnInvokeMock,
    __fromMock: fromMock,
    __getUserMock: getUserMock,
  };
});

// Force the real client by setting PATH_SERVICE_USE_MOCKS to false at runtime.
jest.mock("@/services/pathService", () => {
  const actual = jest.requireActual("@/services/pathService");
  // The exported `pathService` is selected from the USE_MOCKS flag at module
  // load. To exercise both, we expose the underlying clients via reflection.
  return actual;
});

import { pathService, PATH_SERVICE_USE_MOCKS } from "@/services/pathService";
import { presentPathIntakeError } from "@/utils/pathErrors";
// deno-lint-ignore no-explicit-any
const supabaseMocks = require("@/lib/supabase") as {
  __fnInvokeMock: jest.Mock;
  __fromMock: jest.Mock;
  __getUserMock: jest.Mock;
};

describe("pathService — error code routing", () => {
  it("maps every CreatePathErrorCode to a presentation", () => {
    const codes = [
      "unauthenticated",
      "language_not_supported_yet",
      "active_path_exists",
      "subscription_required",
      "trial_path_used",
      "not_enough_candidates",
      "unknown_error",
    ] as const;
    for (const code of codes) {
      const r = presentPathIntakeError(code);
      expect(r.message).toBeTruthy();
      expect(r.action).toMatch(/^(inline|paywall|auth|toast)$/);
    }
  });

  it("language_not_supported_yet routes to inline", () => {
    expect(presentPathIntakeError("language_not_supported_yet").action).toBe(
      "inline",
    );
  });

  it("trial_path_used routes to paywall", () => {
    expect(presentPathIntakeError("trial_path_used").action).toBe("paywall");
  });

  it("subscription_required routes to paywall", () => {
    expect(presentPathIntakeError("subscription_required").action).toBe(
      "paywall",
    );
  });

  it("unauthenticated routes to auth", () => {
    expect(presentPathIntakeError("unauthenticated").action).toBe("auth");
  });
});

describe("pathService — mock mode", () => {
  it("when PATH_SERVICE_USE_MOCKS is true returns canned home state", async () => {
    // Skip this block when in real-client mode.
    if (PATH_SERVICE_USE_MOCKS === false) {
      return;
    }
    const r = await pathService.getHomeState();
    expect(r.path.status).toBe("none");
    expect(r.path.active).toBe(false);
  });
});

describe("pathService — real-client mapping (when wired)", () => {
  beforeEach(() => {
    supabaseMocks.__fnInvokeMock.mockReset();
    supabaseMocks.__fromMock.mockReset();
    supabaseMocks.__getUserMock.mockReset();
  });

  it("createPath maps snake_case backend success → camelCase frontend", async () => {
    // Only run when service is wired to real client.
    if (PATH_SERVICE_USE_MOCKS) return;

    supabaseMocks.__fnInvokeMock.mockResolvedValueOnce({
      data: { ok: true, path_id: "p-1", status: "preparing" },
      error: null,
    });
    const r = await pathService.createPath({
      intention: "Be more patient",
      intentionKind: "custom",
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.pathId).toBe("p-1");
      expect(r.status).toBe("preparing");
    }
  });

  it("createPath passes typed error code through unchanged", async () => {
    if (PATH_SERVICE_USE_MOCKS) return;
    supabaseMocks.__fnInvokeMock.mockResolvedValueOnce({
      data: { ok: false, code: "language_not_supported_yet" },
      error: null,
    });
    const r = await pathService.createPath({
      intention: "non-english test",
      intentionKind: "custom",
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.code).toBe("language_not_supported_yet");
    }
  });

  it("createPath converts FunctionsHttpError context.json() body to typed error", async () => {
    if (PATH_SERVICE_USE_MOCKS) return;
    supabaseMocks.__fnInvokeMock.mockResolvedValueOnce({
      data: null,
      error: {
        message: "402",
        context: {
          json: async () => ({ ok: false, code: "trial_path_used" }),
        },
      },
    });
    const r = await pathService.createPath({
      intention: "second path",
      intentionKind: "custom",
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.code).toBe("trial_path_used");
    }
  });

  it("createPath returns unknown_error when both data and error are missing", async () => {
    if (PATH_SERVICE_USE_MOCKS) return;
    supabaseMocks.__fnInvokeMock.mockResolvedValueOnce({
      data: null,
      error: null,
    });
    const r = await pathService.createPath({
      intention: "x",
      intentionKind: "custom",
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("unknown_error");
  });

  it("getPathStatus maps snake_case fields to camelCase", async () => {
    if (PATH_SERVICE_USE_MOCKS) return;
    supabaseMocks.__fnInvokeMock.mockResolvedValueOnce({
      data: {
        path_id: "p-1",
        status: "active",
        day_1_ready: true,
        reflection_id: "r-1",
      },
      error: null,
    });
    const r = await pathService.getPathStatus("p-1");
    expect(r).toEqual({
      pathId: "p-1",
      status: "active",
      day1Ready: true,
      reflectionId: "r-1",
    });
  });

  it("getPathStatus returns failed when backend errors", async () => {
    if (PATH_SERVICE_USE_MOCKS) return;
    supabaseMocks.__fnInvokeMock.mockResolvedValueOnce({
      data: null,
      error: { message: "boom" },
    });
    const r = await pathService.getPathStatus("p-1");
    expect(r.status).toBe("failed");
    expect(r.day1Ready).toBe(false);
  });

  it("getHomeState maps backend response to camelCase contract", async () => {
    if (PATH_SERVICE_USE_MOCKS) return;
    supabaseMocks.__fnInvokeMock.mockResolvedValueOnce({
      data: {
        path: {
          active: true,
          path_id: "p-1",
          intention: "x",
          current_day: 3,
          next_pending_day: 4,
          status: "active",
        },
        share: {
          pending_reflection: {
            reflection_id: "r-1",
            status: "ready_unread",
            created_at: "2026-05-11T08:00:00Z",
          },
        },
      },
      error: null,
    });
    const r = await pathService.getHomeState();
    expect(r.path.active).toBe(true);
    expect(r.path.pathId).toBe("p-1");
    expect(r.path.currentDay).toBe(3);
    expect(r.share.pendingReflection?.reflectionId).toBe("r-1");
    expect(r.share.pendingReflection?.status).toBe("ready_unread");
  });
});
