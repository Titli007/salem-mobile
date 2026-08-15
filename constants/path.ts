/**
 * Path Feature Constants
 *
 * Static values used by Path screens and components. Strings here are
 * client-side defaults — server-driven copy (notifications, day titles)
 * always wins when present.
 */

import type { PathArcRole, PathDayStatus } from "@/types/path";

/**
 * Hebrew letters used as the day glyph on bundle cards and reflection
 * detail strips. Day 1 → א … Day 7 → ז.
 *
 * The Path notification copy (`path-notification-copy.ts`) uses ד and ה on
 * Days 4 and 5 explicitly; the visual treatment here matches that.
 */
export const PATH_HEBREW_LETTERS: readonly string[] = [
  "א",
  "ב",
  "ג",
  "ד",
  "ה",
  "ו",
  "ז",
];

export const PATH_TOTAL_DAYS = 7;
export const PATH_INTENTION_MAX_LENGTH = 280;

/** Default chip options shown on the onboarding `path-goal` screen. */
export const PATH_GOAL_OPTIONS: ReadonlyArray<{
  id: string;
  label: string;
  isCustom?: boolean;
}> = [
  { id: "be-patient", label: "Be more patient with my kids" },
  { id: "shabbat", label: "Reconnect to Shabbat" },
  { id: "scrolling", label: "Stop scrolling at night" },
  { id: "voice", label: "Trust my own voice again" },
  { id: "else", label: "Something else…", isCustom: true },
];

export const PATH_INTAKE_PLACEHOLDER =
  "e.g. Be more patient with my kids when bedtime gets long";

/** Arc role assigned to each day index (0-based: index 0 → Day 1). */
export const PATH_ARC_ROLES: readonly PathArcRole[] = [
  "meeting_the_ground",
  "deepening",
  "deepening",
  "turning_contrast",
  "turning_contrast",
  "integration_begins",
  "closing",
];

/**
 * UI color stops for the warm peach hero shown when a Path is active.
 * Copied from the design canvas `screens.jsx` (`hero-path` gradient).
 */
export const PATH_ACTIVE_HERO_GRADIENT = {
  start: "#FFD9A7",
  middle: "#FFC479",
  end: "#F4C690",
} as const;

/** Status → display copy mapping for past Path days in the expanded bundle. */
export const PATH_DAY_STATUS_COPY: Record<PathDayStatus, string> = {
  pending: "Coming",
  delivered: "Delivered",
  failed: "Skipped",
};

/** Inline error copy for the English-only gate (spec §10d). */
export const PATH_LANGUAGE_ERROR_COPY =
  "Path is in English only for now. Multilingual support arrives in two weeks.";

export const PATH_GENERIC_ERROR_COPY =
  "Something went wrong starting your Path. Please try again.";

/** How long the "dismissed" home state should persist client-side. */
export const PATH_DISMISSED_RECENT_WINDOW_MS = 24 * 60 * 60 * 1000;

/** How long after completion to show the "Walk another" home card. */
export const PATH_COMPLETED_RECENT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/** Returns the Hebrew letter for a 1-7 day index, with safe fallback. */
export function getHebrewLetterForDay(day: number): string {
  if (!Number.isFinite(day) || day < 1 || day > PATH_TOTAL_DAYS) {
    return "";
  }
  return PATH_HEBREW_LETTERS[day - 1] ?? "";
}
