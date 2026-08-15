/**
 * Path error helpers
 *
 * Maps backend `create-path` error codes (spec §5) to user-facing copy and
 * the routing decision the intake screen should make. Centralised so both
 * the onboarding `path-goal` step and the in-app `path/intake` modal share
 * one source of truth and stay aligned with §10d.
 */

import type { CreatePathErrorCode } from "@/types/path";

export type PathIntakeErrorAction = "inline" | "paywall" | "auth" | "toast";

export interface PathIntakeErrorPresentation {
  /** What to do: render the message inline, route to paywall, etc. */
  action: PathIntakeErrorAction;
  /** Copy shown to the user. */
  message: string;
}

const COPY: Record<CreatePathErrorCode, PathIntakeErrorPresentation> = {
  unauthenticated: {
    action: "auth",
    message: "Please sign in to begin a Path.",
  },
  language_not_supported_yet: {
    action: "inline",
    message:
      "Path is in English only for now. Multilingual support is coming soon.",
  },
  active_path_exists: {
    action: "toast",
    message: "You already have a Path in progress.",
  },
  subscription_required: {
    action: "paywall",
    message: "Reactivate your plan to begin a new Path.",
  },
  trial_path_used: {
    action: "paywall",
    message:
      "You’ve walked your first Path. Activate your plan to keep walking.",
  },
  not_enough_candidates: {
    action: "inline",
    message:
      "We couldn’t find enough stories for that intention. Try a different way of saying it.",
  },
  unknown_error: {
    action: "inline",
    message: "Something went wrong starting your Path. Please try again.",
  },
};

export function presentPathIntakeError(
  code: CreatePathErrorCode | null | undefined,
): PathIntakeErrorPresentation {
  if (!code) return COPY.unknown_error;
  return COPY[code] ?? COPY.unknown_error;
}

/**
 * Conservative client-side check that flags obviously non-English intentions
 * BEFORE the network call (spec §5: "trigger this BEFORE arc generation to
 * avoid wasted Claude calls").
 *
 * Detects characters from common non-Latin scripts (Hebrew, Arabic, CJK,
 * Cyrillic, Devanagari, etc.) so the user gets immediate feedback. The
 * server remains the source of truth — anything ambiguous still gets sent.
 */
const NON_ENGLISH_SCRIPT_REGEX =
  /[֐-׿؀-ۿݐ-ݿ܀-ݏ฀-๿ऀ-ॿ一-鿿぀-ヿ가-힯Ѐ-ӿͰ-Ͽ]/;

export function looksNonEnglish(text: string): boolean {
  if (!text) return false;
  return NON_ENGLISH_SCRIPT_REGEX.test(text);
}
