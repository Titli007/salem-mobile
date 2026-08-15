/**
 * Hebrew text helpers
 *
 * Detects Hebrew characters (Unicode block U+0590–U+05FF and Hebrew
 * presentation forms U+FB1D–U+FB4F) inside arbitrary strings and returns
 * RN `Text` style props that render the content in the correct
 * right-to-left direction without affecting the rest of the app.
 *
 * Important context: the app explicitly disables global RTL via
 * `I18nManager.allowRTL(false)` (see `app/_layout.tsx`), so per-component
 * `writingDirection` / `textAlign` is the only safe way to handle Hebrew.
 * Forcing the entire screen tree into RTL would break layouts that mix
 * peach/sky icons with English copy.
 */

import type { TextStyle } from "react-native";

const HEBREW_CHAR_REGEX = /[֐-׿יִ-ﭏ]/;
const HEBREW_BLOCK_REGEX = /[֐-׿יִ-ﭏ]/g;

/** Returns true when `text` contains any Hebrew character. */
export function hasHebrew(text: string | null | undefined): boolean {
  if (!text) return false;
  return HEBREW_CHAR_REGEX.test(text);
}

/**
 * True when `text` is *predominantly* Hebrew. Used when we want to right-align
 * a whole paragraph (vs. just letting the bidi algorithm reorder a single
 * mixed line).
 */
export function isPrimarilyHebrew(text: string | null | undefined): boolean {
  if (!text) return false;
  const matches = text.match(HEBREW_BLOCK_REGEX);
  if (!matches || matches.length === 0) return false;
  // Strip whitespace and quotes so they don't dilute the ratio.
  const significant = text.replace(/\s|["'“”‘’]/g, "");
  if (significant.length === 0) return false;
  return matches.length / significant.length >= 0.4;
}

/**
 * Returns text style props for the given content. Falls through to safe
 * defaults when no Hebrew is present so callers can spread the result
 * unconditionally.
 *
 * @param text  the content being rendered
 * @param fallbackTextAlign  alignment to use when text is not primarily Hebrew
 */
export function getHebrewAwareTextStyle(
  text: string | null | undefined,
  fallbackTextAlign: TextStyle["textAlign"] = "left",
): Pick<TextStyle, "writingDirection" | "textAlign"> {
  if (!hasHebrew(text)) {
    return { writingDirection: "ltr", textAlign: fallbackTextAlign };
  }
  if (isPrimarilyHebrew(text)) {
    return { writingDirection: "rtl", textAlign: "right" };
  }
  // Mixed content: let the bidi algorithm reorder Hebrew runs while keeping
  // the paragraph anchored to its caller-chosen side.
  return { writingDirection: "rtl", textAlign: fallbackTextAlign };
}

/**
 * Single-glyph Hebrew style for Path bundle letters (א–ז). Always RTL.
 * `writingDirection: "rtl"` is enough on RN since each render is one glyph.
 */
export const HEBREW_GLYPH_STYLE: Pick<
  TextStyle,
  "writingDirection" | "textAlign"
> = {
  writingDirection: "rtl",
  textAlign: "right",
};
