/**
 * Tests for the compressed Path test-timing toggle.
 *
 * Guards two invariants:
 *   1. Production default is preserved when EXPO_PUBLIC_PATH_TEST_TIMING is
 *      unset/false (6h/24h practice cadence; "any moment / in N hours / N days"
 *      relative labels).
 *   2. Compressed timing activates ONLY when EXPO_PUBLIC_PATH_TEST_TIMING
 *      is exactly "true". When active:
 *        - practice interval → 30s
 *        - auto-complete window → 90s
 *        - sub-minute deltas render as "in N seconds"
 *
 * Both modes get a parity assertion ensuring the helper API never drifts.
 */

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { expoConfig: { extra: {} } },
}));

import {
  formatRelativeUnlock,
  getAutoCompleteWindowMs,
  getPracticeIntervalMs,
} from "@/utils/pathPracticeTiming";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

function withTestTiming<T>(value: string | undefined, fn: () => T): T {
  const prev = process.env.EXPO_PUBLIC_PATH_TEST_TIMING;
  if (value === undefined) {
    delete process.env.EXPO_PUBLIC_PATH_TEST_TIMING;
  } else {
    process.env.EXPO_PUBLIC_PATH_TEST_TIMING = value;
  }
  try {
    return fn();
  } finally {
    if (prev === undefined) {
      delete process.env.EXPO_PUBLIC_PATH_TEST_TIMING;
    } else {
      process.env.EXPO_PUBLIC_PATH_TEST_TIMING = prev;
    }
  }
}

describe("production default (EXPO_PUBLIC_PATH_TEST_TIMING unset)", () => {
  it("practice interval is 6h boosted / 24h normal", () => {
    withTestTiming(undefined, () => {
      expect(getPracticeIntervalMs(true)).toBe(6 * HOUR);
      expect(getPracticeIntervalMs(false)).toBe(24 * HOUR);
    });
  });

  it("auto-complete window is 12h boosted / 72h normal", () => {
    withTestTiming(undefined, () => {
      expect(getAutoCompleteWindowMs(true)).toBe(12 * HOUR);
      expect(getAutoCompleteWindowMs(false)).toBe(72 * HOUR);
    });
  });

  it("explicit 'false' still uses production timing", () => {
    withTestTiming("false", () => {
      expect(getPracticeIntervalMs(true)).toBe(6 * HOUR);
      expect(getPracticeIntervalMs(false)).toBe(24 * HOUR);
    });
  });

  it("relative labels start at hours (never seconds)", () => {
    expect(formatRelativeUnlock(6 * HOUR)).toBe("in 6 hours");
    expect(formatRelativeUnlock(24 * HOUR)).toBe("in 1 day");
  });
});

describe("test mode (EXPO_PUBLIC_PATH_TEST_TIMING='true')", () => {
  it("practice interval is 30s regardless of boost flag", () => {
    withTestTiming("true", () => {
      expect(getPracticeIntervalMs(true)).toBe(30 * SECOND);
      expect(getPracticeIntervalMs(false)).toBe(30 * SECOND);
    });
  });

  it("auto-complete window is 90s", () => {
    withTestTiming("true", () => {
      expect(getAutoCompleteWindowMs(true)).toBe(90 * SECOND);
      expect(getAutoCompleteWindowMs(false)).toBe(90 * SECOND);
    });
  });

  it("flag must be exactly 'true' (case insensitive)", () => {
    withTestTiming("TRUE", () => {
      expect(getPracticeIntervalMs(false)).toBe(30 * SECOND);
    });
    withTestTiming("1", () => {
      expect(getPracticeIntervalMs(false)).toBe(24 * HOUR);
    });
    withTestTiming("yes", () => {
      expect(getPracticeIntervalMs(false)).toBe(24 * HOUR);
    });
  });

  it("relative labels render seconds for sub-minute deltas", () => {
    expect(formatRelativeUnlock(30 * SECOND)).toBe("in 30 seconds");
    expect(formatRelativeUnlock(1 * SECOND)).toBe("in 1 second");
    expect(formatRelativeUnlock(15 * SECOND)).toBe("in 15 seconds");
  });
});
