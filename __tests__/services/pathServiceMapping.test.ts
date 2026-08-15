/**
 * Tests for pathService.getActivePath + getPathPractices mapping.
 *
 * Covers:
 *   - snake_case Supabase rows → camelCase Path/PathDay shape
 *   - Path vs regular reflection discriminator (path_id presence)
 *   - reflection-id hydration for delivered days
 *   - getPathPractices row → PathPracticeDay grouping
 *   - empty/error fallbacks
 */

jest.mock("@/lib/supabase", () => {
  const fromMock = jest.fn();
  const getUserMock = jest.fn();
  const fnInvokeMock = jest.fn();
  return {
    supabase: {
      from: fromMock,
      auth: { getUser: getUserMock },
      functions: { invoke: fnInvokeMock },
    },
    __fromMock: fromMock,
    __getUserMock: getUserMock,
  };
});

import { pathService, PATH_SERVICE_USE_MOCKS } from "@/services/pathService";

// deno-lint-ignore no-explicit-any
const mocks = require("@/lib/supabase") as {
  __fromMock: jest.Mock;
  __getUserMock: jest.Mock;
};

/**
 * Helper: create a chainable mock that resolves to the given response.
 *
 * Implemented as a Proxy so any chain step (`select`, `eq`, `order`, …)
 * returns the same chainable, `maybeSingle()` / `single()` resolve to the
 * response, and the chain is itself thenable for awaited list reads.
 */
// deno-lint-ignore no-explicit-any
function chainable<T extends { data: unknown; error: unknown }>(response: T): any {
  // deno-lint-ignore no-explicit-any
  const proxy: any = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === "maybeSingle" || prop === "single") {
          return () => Promise.resolve(response);
        }
        if (prop === "then") {
          return (fn: (r: T) => unknown) => Promise.resolve(response).then(fn);
        }
        return () => proxy;
      },
    },
  );
  return proxy;
}

describe("pathService.getActivePath", () => {
  beforeEach(() => {
    mocks.__fromMock.mockReset();
    mocks.__getUserMock.mockReset();
  });

  it("returns null when no user is authenticated", async () => {
    if (PATH_SERVICE_USE_MOCKS) return;
    mocks.__getUserMock.mockResolvedValueOnce({ data: { user: null } });
    const r = await pathService.getActivePath();
    expect(r).toBeNull();
  });

  it("returns null when there's no active Path for the user", async () => {
    if (PATH_SERVICE_USE_MOCKS) return;
    mocks.__getUserMock.mockResolvedValueOnce({
      data: { user: { id: "u-1" } },
    });
    mocks.__fromMock.mockReturnValueOnce(
      chainable({ data: null, error: null }),
    );
    const r = await pathService.getActivePath();
    expect(r).toBeNull();
  });

  it("maps snake_case columns to camelCase Path shape", async () => {
    if (PATH_SERVICE_USE_MOCKS) return;
    mocks.__getUserMock.mockResolvedValueOnce({
      data: { user: { id: "u-1" } },
    });

    // First from() call → paths.select(...).maybeSingle()
    mocks.__fromMock.mockReturnValueOnce(
      chainable({
        data: {
          id: "p-1",
          user_id: "u-1",
          intention: "Be more patient",
          status: "active",
          current_day: 3,
          notification_cycle: 1,
          delivery_hour: 8,
          delivery_timezone: "America/New_York",
          started_at: "2026-05-08T08:00:00Z",
          completed_at: null,
          created_at: "2026-05-08T08:00:00Z",
          arc_plan: {
            diagnostic_pair_logic: "test",
            days: {
              "1": {
                uid: "story-1",
                title: "The Well",
                canonical_ref: "Genesis 1:1",
                arc_role: "meeting_the_ground",
                one_line: "Day 1 hook",
                status: "delivered",
                scheduled_at: "2026-05-08T08:00:00Z",
                hebrew_terms: [],
              },
              "2": {
                uid: "story-2",
                title: "Hannah",
                canonical_ref: "Samuel 1:1",
                arc_role: "deepening",
                one_line: "Day 2 hook",
                status: "pending",
                scheduled_at: "2026-05-09T08:00:00Z",
                hebrew_terms: [],
              },
            },
          },
        },
        error: null,
      }),
    );

    // Second from() call → reflections.select(...)
    mocks.__fromMock.mockReturnValueOnce(
      chainable({
        data: [{ id: "r-1", journey_day: 1 }],
        error: null,
      }),
    );

    const r = await pathService.getActivePath();
    expect(r).not.toBeNull();
    expect(r?.id).toBe("p-1");
    expect(r?.intention).toBe("Be more patient");
    expect(r?.currentDay).toBe(3);
    expect(r?.notificationCycle).toBe(1);
    expect(r?.deliveryTimezone).toBe("America/New_York");
    expect(r?.days.length).toBe(2);
    expect(r?.days[0]).toEqual(
      expect.objectContaining({
        day: 1,
        arcRole: "meeting_the_ground",
        oneLine: "Day 1 hook",
        status: "delivered",
        reflectionId: "r-1", // hydrated from reflections lookup
      }),
    );
    expect(r?.days[1].reflectionId).toBeUndefined();
    expect(r?.days[1].status).toBe("pending");
  });
});

describe("pathService.getPathPractices", () => {
  beforeEach(() => {
    mocks.__fromMock.mockReset();
  });

  it("returns empty array for empty result", async () => {
    if (PATH_SERVICE_USE_MOCKS) return;
    // First call: reflections SELECT → empty
    mocks.__fromMock.mockReturnValueOnce(
      chainable({ data: [], error: null }),
    );
    const r = await pathService.getPathPractices("p-1");
    expect(r).toEqual([]);
  });

  it("groups reflection rows into PathPracticeDay[] with Echo/Naming/Walking", async () => {
    if (PATH_SERVICE_USE_MOCKS) return;
    // First call: reflections SELECT
    mocks.__fromMock.mockReturnValueOnce(
      chainable({
        data: [
          {
            id: "r-1",
            journey_day: 1,
            practice_day_0: "Say it once.",
            practice_day_1: "Name it plainly.",
            practice_day_2: "Walk with it.",
            practices_theme: "patience",
            status: "ready",
            created_at: new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString(),
          },
          {
            id: "r-2",
            journey_day: 2,
            practice_day_0: null,
            practice_day_1: null,
            practice_day_2: null,
            practices_theme: null,
            status: "queued",
            created_at: "2026-05-09T08:00:00Z",
          },
        ],
        error: null,
      }),
    );
    // Second call: practice_progress SELECT → no completion rows
    mocks.__fromMock.mockReturnValueOnce(
      chainable({ data: [], error: null }),
    );

    const days = await pathService.getPathPractices("p-1");
    expect(days.length).toBe(2);

    // Day 1 — ready: 3 practice entries
    expect(days[0].day).toBe(1);
    expect(days[0].delivered).toBe(true);
    expect(days[0].status).toBe("ready");
    expect(days[0].practices.length).toBe(3);
    expect(days[0].practices[0].name).toBe("Echo");
    expect(days[0].practices[1].name).toBe("Naming");
    expect(days[0].practices[2].name).toBe("Walking");
    expect(days[0].practices[0].status).toBe("ready");

    // Day 2 — queued (not yet ready): no practice entries
    expect(days[1].day).toBe(2);
    expect(days[1].delivered).toBe(false);
    expect(days[1].status).toBe("to come");
    expect(days[1].practices.length).toBe(0);
  });

  it("returns empty array on error", async () => {
    if (PATH_SERVICE_USE_MOCKS) return;
    mocks.__fromMock.mockReturnValueOnce(
      chainable({ data: null, error: { message: "boom" } }),
    );
    const r = await pathService.getPathPractices("p-1");
    expect(r).toEqual([]);
  });
});
