/**
 * Tests for Path practice unlock-timing helper.
 *
 * Covers the spec'd cadence in both boosted and non-boosted modes:
 *   Boost ACTIVE   → Echo at +0, Naming at +6h, Walking at +12h
 *   Boost INACTIVE → Echo at +0, Naming at +24h, Walking at +48h
 *
 * Plus the state transitions that the UI relies on:
 *   - `to_come` when the day hasn't been delivered yet
 *   - `locked` when delivered but `now < unlockAt`
 *   - `ready` when delivered and `now >= unlockAt` and not completed
 *   - `completed` when `practice_progress.completion_count > 0`
 */

import {
  derivePathPracticeDay,
  derivePathPracticeDays,
  formatRelativeUnlock,
  getAutoCompleteWindowMs,
  getPracticeIntervalMs,
} from "@/utils/pathPracticeTiming";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function reflectionRow(overrides: Partial<{
  id: string;
  journey_day: number;
  status: string;
  created_at: string;
  practice_day_0: string;
  practice_day_1: string;
  practice_day_2: string;
}>) {
  return {
    id: overrides.id ?? "r-1",
    journey_day: overrides.journey_day ?? 3,
    status: overrides.status ?? "ready",
    created_at: overrides.created_at ?? "2026-05-11T00:00:00.000Z",
    practice_day_0: overrides.practice_day_0 ?? "Say it once.",
    practice_day_1: overrides.practice_day_1 ?? "Name it plainly.",
    practice_day_2: overrides.practice_day_2 ?? "Walk with it.",
    practices_theme: null,
  };
}

describe("getPracticeIntervalMs", () => {
  it("returns 6h when boost is active", () => {
    expect(getPracticeIntervalMs(true)).toBe(6 * HOUR);
  });
  it("returns 24h when boost is inactive", () => {
    expect(getPracticeIntervalMs(false)).toBe(24 * HOUR);
  });
});

describe("getAutoCompleteWindowMs", () => {
  it("returns 12h boost / 72h normal", () => {
    expect(getAutoCompleteWindowMs(true)).toBe(12 * HOUR);
    expect(getAutoCompleteWindowMs(false)).toBe(72 * HOUR);
  });
});

describe("formatRelativeUnlock", () => {
  it("formats hours under a day", () => {
    expect(formatRelativeUnlock(6 * HOUR)).toBe("in 6 hours");
    expect(formatRelativeUnlock(1 * HOUR)).toBe("in 1 hour");
  });
  it("formats whole days when ≥ 24h", () => {
    expect(formatRelativeUnlock(24 * HOUR)).toBe("in 1 day");
    expect(formatRelativeUnlock(48 * HOUR)).toBe("in 2 days");
  });
  it("falls back to minutes for very short windows", () => {
    expect(formatRelativeUnlock(20 * 60 * 1000)).toBe("in 20 minutes");
  });
  it("returns 'any moment' for non-positive deltas", () => {
    expect(formatRelativeUnlock(0)).toBe("any moment");
    expect(formatRelativeUnlock(-1)).toBe("any moment");
  });
});

describe("derivePathPracticeDay — boost ACTIVE", () => {
  const createdAtMs = Date.parse("2026-05-11T08:00:00.000Z");

  it("Echo is ready immediately, Naming locked +6h, Walking locked +12h at t=0", () => {
    const result = derivePathPracticeDay(
      reflectionRow({ created_at: "2026-05-11T08:00:00.000Z" }),
      new Map(),
      true,
      createdAtMs,
    );
    expect(result.delivered).toBe(true);
    expect(result.practices.map((p) => p.name)).toEqual([
      "Echo",
      "Naming",
      "Walking",
    ]);
    expect(result.practices[0].status).toBe("ready");
    expect(result.practices[1].status).toBe("locked");
    expect(result.practices[1].lockedLabel).toBe("Naming — in 6 hours");
    expect(result.practices[2].status).toBe("locked");
    expect(result.practices[2].lockedLabel).toBe("Walking — in 12 hours");
    expect(result.status).toBe("unlocking");
  });

  it("Naming becomes ready exactly at +6h; Walking still locked, label updates to 'in 6 hours'", () => {
    const result = derivePathPracticeDay(
      reflectionRow({ created_at: "2026-05-11T08:00:00.000Z" }),
      new Map(),
      true,
      createdAtMs + 6 * HOUR,
    );
    expect(result.practices[0].status).toBe("ready");
    expect(result.practices[1].status).toBe("ready");
    expect(result.practices[2].status).toBe("locked");
    expect(result.practices[2].lockedLabel).toBe("Walking — in 6 hours");
    expect(result.status).toBe("unlocking");
  });

  it("All three ready at +12h", () => {
    const result = derivePathPracticeDay(
      reflectionRow({ created_at: "2026-05-11T08:00:00.000Z" }),
      new Map(),
      true,
      createdAtMs + 12 * HOUR,
    );
    expect(result.practices.every((p) => p.status === "ready")).toBe(true);
    expect(result.status).toBe("ready");
  });
});

describe("derivePathPracticeDay — boost INACTIVE", () => {
  const createdAtMs = Date.parse("2026-05-11T08:00:00.000Z");

  it("Naming locked +24h and Walking locked +48h at t=0", () => {
    const result = derivePathPracticeDay(
      reflectionRow({ created_at: "2026-05-11T08:00:00.000Z" }),
      new Map(),
      false,
      createdAtMs,
    );
    expect(result.practices[0].status).toBe("ready");
    expect(result.practices[1].status).toBe("locked");
    expect(result.practices[1].lockedLabel).toBe("Naming — in 1 day");
    expect(result.practices[2].status).toBe("locked");
    expect(result.practices[2].lockedLabel).toBe("Walking — in 2 days");
  });

  it("Walking unlocks exactly at +48h", () => {
    const result = derivePathPracticeDay(
      reflectionRow({ created_at: "2026-05-11T08:00:00.000Z" }),
      new Map(),
      false,
      createdAtMs + 48 * HOUR,
    );
    expect(result.practices.every((p) => p.status === "ready")).toBe(true);
  });
});

describe("derivePathPracticeDay — to_come / completed", () => {
  const createdAtMs = Date.parse("2026-05-11T08:00:00.000Z");

  it("returns to_come when status is not ready (Day not delivered yet)", () => {
    const result = derivePathPracticeDay(
      reflectionRow({ status: "queued" }),
      new Map(),
      false,
      createdAtMs,
    );
    expect(result.delivered).toBe(false);
    expect(result.status).toBe("to come");
    expect(result.practices).toEqual([]);
  });

  it("marks practices completed when practice_progress has rows", () => {
    const progress = new Map();
    progress.set(0, {
      reflection_id: "r-1",
      practice_index: 0,
      first_completed_at: "2026-05-11T09:00:00.000Z",
      completion_count: 1,
    });
    progress.set(1, {
      reflection_id: "r-1",
      practice_index: 1,
      first_completed_at: "2026-05-11T15:00:00.000Z",
      completion_count: 1,
    });
    const result = derivePathPracticeDay(
      reflectionRow({ created_at: "2026-05-11T08:00:00.000Z" }),
      progress,
      true,
      createdAtMs + 12 * HOUR,
    );
    expect(result.practices[0].status).toBe("completed");
    expect(result.practices[0].completedAt).toBe("2026-05-11T09:00:00.000Z");
    expect(result.practices[1].status).toBe("completed");
    expect(result.practices[2].status).toBe("ready");
    expect(result.status).toBe("ready");
  });

  it("all-three-completed → day status = 'all done'", () => {
    const progress = new Map();
    for (let i = 0; i < 3; i++) {
      progress.set(i, {
        reflection_id: "r-1",
        practice_index: i,
        first_completed_at: "2026-05-11T20:00:00.000Z",
        completion_count: 1,
      });
    }
    const result = derivePathPracticeDay(
      reflectionRow({ created_at: "2026-05-11T08:00:00.000Z" }),
      progress,
      true,
      createdAtMs + 24 * HOUR,
    );
    expect(result.status).toBe("all done");
  });
});

describe("derivePathPracticeDays — multi-day", () => {
  const day3CreatedAt = "2026-05-11T08:00:00.000Z";
  const day3Ms = Date.parse(day3CreatedAt);

  it("orders days by journey_day and respects per-day delivered status", () => {
    const reflections = [
      reflectionRow({ id: "r-1", journey_day: 1, status: "ready", created_at: "2026-05-09T08:00:00Z" }),
      reflectionRow({ id: "r-2", journey_day: 2, status: "ready", created_at: "2026-05-10T08:00:00Z" }),
      reflectionRow({ id: "r-3", journey_day: 3, status: "ready", created_at: day3CreatedAt }),
      reflectionRow({ id: "r-4", journey_day: 4, status: "queued", created_at: "2026-05-12T08:00:00Z" }),
    ];

    // 6h into Day 3 with boost active:
    //   Days 1, 2 are 24h+ old → all ready (no progress yet → ready, not completed)
    //   Day 3: Echo ready, Naming just unlocking, Walking locked
    //   Day 4: to_come
    const days = derivePathPracticeDays(reflections, [], true, day3Ms + 6 * HOUR);

    expect(days.length).toBe(4);
    expect(days.map((d) => d.day)).toEqual([1, 2, 3, 4]);
    expect(days[0].status).toBe("ready");
    expect(days[1].status).toBe("ready");
    expect(days[2].practices[2].status).toBe("locked");
    expect(days[2].practices[2].lockedLabel).toBe("Walking — in 6 hours");
    expect(days[3].status).toBe("to come");
    expect(days[3].practices).toEqual([]);
  });
});

describe("Regression: regular (non-Path) timing parity", () => {
  // The Path timing helpers mirror the regular `deriveJourneys` schedule
  // (24h normal / 6h boosted). These are sanity checks that the constants
  // we depend on match the existing rules in constants/journey.ts.
  it("normal cadence matches journey.ts (24h)", () => {
    expect(getPracticeIntervalMs(false)).toBe(24 * 60 * 60 * 1000);
  });
  it("boosted cadence matches journey.ts (6h)", () => {
    expect(getPracticeIntervalMs(true)).toBe(6 * 60 * 60 * 1000);
  });
});
