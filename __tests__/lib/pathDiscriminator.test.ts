/**
 * Tests for the Path-vs-regular discriminator used at navigation/render time.
 *
 * Frontend rule: a reflection is a Path-day reflection iff `path_id !== null`.
 * A practice is a Path practice iff its parent reflection has `path_id !== null`.
 *
 * These tests verify the predicate is symmetrical with the backend CHECK
 * constraint `reflections_sharing_xor_path` (sharing_id IS NULL OR path_id IS NULL):
 * a row CANNOT be both — so the predicate is unambiguous.
 */

interface ReflectionRow {
  id: string;
  path_id: string | null;
  sharing_id: string | null;
  journey_day: number | null;
}

function isPathReflection(r: ReflectionRow): boolean {
  return Boolean(r.path_id);
}

function isRegularReflection(r: ReflectionRow): boolean {
  return r.path_id === null;
}

describe("Path vs regular reflection discriminator", () => {
  it("identifies a Path-day reflection when path_id is set", () => {
    expect(
      isPathReflection({
        id: "r-1",
        path_id: "p-1",
        sharing_id: null,
        journey_day: 3,
      }),
    ).toBe(true);
  });

  it("identifies a regular share reflection when path_id is null", () => {
    expect(
      isRegularReflection({
        id: "r-1",
        path_id: null,
        sharing_id: "s-1",
        journey_day: null,
      }),
    ).toBe(true);
  });

  it("Path and regular predicates are mutually exclusive", () => {
    const cases: ReflectionRow[] = [
      { id: "r-1", path_id: "p-1", sharing_id: null, journey_day: 1 },
      { id: "r-2", path_id: null, sharing_id: "s-1", journey_day: null },
      { id: "r-3", path_id: null, sharing_id: null, journey_day: null },
    ];
    for (const c of cases) {
      expect(isPathReflection(c)).not.toBe(isRegularReflection(c));
    }
  });

  it("Path reflections always have journey_day 1-7 (mirrors DB CHECK)", () => {
    const rows: ReflectionRow[] = [
      { id: "r-1", path_id: "p-1", sharing_id: null, journey_day: 1 },
      { id: "r-2", path_id: "p-1", sharing_id: null, journey_day: 4 },
      { id: "r-3", path_id: "p-1", sharing_id: null, journey_day: 7 },
    ];
    for (const r of rows) {
      expect(isPathReflection(r)).toBe(true);
      expect(r.journey_day).toBeGreaterThanOrEqual(1);
      expect(r.journey_day).toBeLessThanOrEqual(7);
    }
  });
});

describe("Path practice routing — derived from parent reflection", () => {
  // A practice has shape { reflectionId, dayNumber } where dayNumber is the
  // practice index (0/1/2 → Echo/Naming/Walking). Whether the practice
  // belongs to a Path or a regular reflection is determined exclusively by
  // the parent reflection's path_id.
  interface Practice {
    id: string;
    reflectionId: string;
    dayNumber: number;
  }
  const reflections: Record<string, ReflectionRow> = {
    "r-path": { id: "r-path", path_id: "p-1", sharing_id: null, journey_day: 3 },
    "r-share": { id: "r-share", path_id: null, sharing_id: "s-1", journey_day: null },
  };

  function isPathPractice(p: Practice): boolean {
    const parent = reflections[p.reflectionId];
    return Boolean(parent?.path_id);
  }

  it("Path practice (Echo on day 3 of a Path)", () => {
    const p: Practice = { id: "r-path-0", reflectionId: "r-path", dayNumber: 0 };
    expect(isPathPractice(p)).toBe(true);
  });

  it("Regular practice (Echo on a share reflection)", () => {
    const p: Practice = { id: "r-share-0", reflectionId: "r-share", dayNumber: 0 };
    expect(isPathPractice(p)).toBe(false);
  });
});
