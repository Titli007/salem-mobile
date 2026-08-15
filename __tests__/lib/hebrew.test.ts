/**
 * Tests for the Hebrew RTL helper. Ensures Hebrew strings get RTL
 * direction + right-alignment, and English-only strings stay LTR.
 */

import {
  HEBREW_GLYPH_STYLE,
  getHebrewAwareTextStyle,
  hasHebrew,
  isPrimarilyHebrew,
} from "@/utils/hebrew";

describe("hasHebrew", () => {
  it("detects Hebrew letters", () => {
    expect(hasHebrew("שלום")).toBe(true);
    expect(hasHebrew("א")).toBe(true);
    expect(hasHebrew("Genesis ז 3:3")).toBe(true);
  });

  it("returns false for English text", () => {
    expect(hasHebrew("Be more patient with my kids")).toBe(false);
    expect(hasHebrew("Hello world!")).toBe(false);
  });

  it("handles empty/null input safely", () => {
    expect(hasHebrew("")).toBe(false);
    expect(hasHebrew(null)).toBe(false);
    expect(hasHebrew(undefined)).toBe(false);
  });
});

describe("isPrimarilyHebrew", () => {
  it("flags Hebrew-only text", () => {
    expect(isPrimarilyHebrew("שלום עליכם")).toBe(true);
  });

  it("does not flag English with a single Hebrew letter", () => {
    expect(isPrimarilyHebrew("Day 1 — ז")).toBe(false);
  });

  it("returns false for empty input", () => {
    expect(isPrimarilyHebrew("")).toBe(false);
    expect(isPrimarilyHebrew(null)).toBe(false);
  });
});

describe("getHebrewAwareTextStyle", () => {
  it("English-only text gets LTR with fallback alignment", () => {
    const r = getHebrewAwareTextStyle("Hello world", "center");
    expect(r.writingDirection).toBe("ltr");
    expect(r.textAlign).toBe("center");
  });

  it("Hebrew-primary text gets RTL with right alignment", () => {
    const r = getHebrewAwareTextStyle("שלום עליכם", "left");
    expect(r.writingDirection).toBe("rtl");
    expect(r.textAlign).toBe("right");
  });

  it("mixed-language text gets RTL writingDirection but keeps caller's textAlign", () => {
    const r = getHebrewAwareTextStyle("Genesis ז 3:3 is a verse", "justify");
    expect(r.writingDirection).toBe("rtl");
    expect(r.textAlign).toBe("justify");
  });

  it("null/empty text falls back to LTR + caller alignment", () => {
    const r = getHebrewAwareTextStyle(null, "center");
    expect(r.writingDirection).toBe("ltr");
    expect(r.textAlign).toBe("center");
  });
});

describe("HEBREW_GLYPH_STYLE", () => {
  it("always applies RTL + right alignment for single-glyph Hebrew letters", () => {
    expect(HEBREW_GLYPH_STYLE).toEqual({
      writingDirection: "rtl",
      textAlign: "right",
    });
  });
});
