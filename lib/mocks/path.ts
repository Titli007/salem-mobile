/**
 * Path Feature — Mock Fixtures
 *
 * Static fixtures used while the backend (`create-path`, `deliver-path-day`,
 * `get-home-state`) is being built. Phase 1 reads from these so the entire
 * Path UI flow can be exercised end-to-end without any server calls.
 *
 * Phase 3 will swap consumers from these fixtures to real `pathService`
 * functions; the `Path` shape on the client stays the same.
 */

import {
  PATH_ARC_ROLES,
  PATH_HEBREW_LETTERS,
  PATH_TOTAL_DAYS,
} from "@/constants/path";
import type {
  GetHomeStateResponse,
  HomeCardState,
  Path,
  PathPracticeDay,
} from "@/types/path";

const NOW_ISO = "2026-05-08T08:00:00.000Z";
const FOUR_DAYS_AGO_ISO = "2026-05-04T08:00:00.000Z";

const MOCK_PATH_ID = "mock-path-1";
const MOCK_USER_ID = "mock-user-1";
const MOCK_INTENTION = "Be more patient with my kids";

const STORY_TITLES = [
  "The Well That Traveled",
  "What Hannah Didn't Say",
  "Moses, the Rock, and the Rod",
  "When Jacob Wrestled the Stranger",
  "After the Storm Passed",
  "The Bread of Affliction",
  "A Quiet Door at Dusk",
];

function makeDay(day: number, status: "pending" | "delivered"): Path["days"][0] {
  return {
    day,
    uid: `mock-uid-${day}`,
    title: STORY_TITLES[day - 1] ?? `Day ${day}`,
    canonicalRef: "Genesis 3:3",
    arcRole: PATH_ARC_ROLES[day - 1] ?? "deepening",
    oneLine: "A small mock summary used for layout.",
    status,
    scheduledAt: NOW_ISO,
    hebrewTerms: [],
    reflectionId: status === "delivered" ? `mock-refl-${day}` : undefined,
  };
}

/**
 * Active Path on Day 3 (Days 1–3 delivered, Days 4–7 pending).
 * Drives the State B home variant and the expanded bundle examples.
 */
export const MOCK_ACTIVE_PATH: Path = {
  id: MOCK_PATH_ID,
  userId: MOCK_USER_ID,
  intention: MOCK_INTENTION,
  status: "active",
  currentDay: 3,
  notificationCycle: 1,
  deliveryHour: 8,
  deliveryTimezone: "America/New_York",
  startedAt: FOUR_DAYS_AGO_ISO,
  createdAt: FOUR_DAYS_AGO_ISO,
  diagnosticPairLogic:
    "Discriminate the patience that breaks under exhaustion from the patience that holds despite it.",
  days: Array.from({ length: PATH_TOTAL_DAYS }, (_, i) =>
    makeDay(i + 1, i + 1 <= 3 ? "delivered" : "pending"),
  ),
};

/** Completed Path used in the Reflections-list completed bundle. */
export const MOCK_COMPLETED_PATH: Path = {
  ...MOCK_ACTIVE_PATH,
  id: "mock-path-completed",
  status: "completed",
  currentDay: PATH_TOTAL_DAYS,
  startedAt: "2026-04-21T08:00:00.000Z",
  createdAt: "2026-04-21T08:00:00.000Z",
  completedAt: "2026-04-28T08:00:00.000Z",
  days: Array.from({ length: PATH_TOTAL_DAYS }, (_, i) =>
    makeDay(i + 1, "delivered"),
  ),
};

/**
 * Path practices grouped by day for the Practices-list expanded bundle.
 * Mirrors the layout in `screens.jsx#ScreenPracticesExpanded`.
 */
export const MOCK_PATH_PRACTICE_DAYS: PathPracticeDay[] = [
  {
    day: 1,
    delivered: true,
    relative: "3 days ago",
    status: "all done",
    practices: [
      { name: "Echo", status: "completed" },
      { name: "Naming", status: "completed" },
      { name: "Walking", status: "completed" },
    ],
  },
  {
    day: 2,
    delivered: true,
    relative: "2 days ago",
    status: "all done",
    practices: [
      { name: "Echo", status: "completed" },
      { name: "Naming", status: "completed" },
      { name: "Walking", status: "completed" },
    ],
  },
  {
    day: 3,
    delivered: true,
    relative: "today",
    status: "ready",
    practices: [
      {
        name: "Echo",
        status: "ready",
        subtitle: "Say it out loud once. Let it land.",
      },
      {
        name: "Naming",
        status: "ready",
        subtitle: "Name what you’re feeling, plainly.",
      },
      {
        name: "Walking",
        status: "locked",
        lockedLabel: "Walking — in 6 hours",
      },
    ],
  },
  {
    day: 4,
    delivered: false,
    relative: "tomorrow",
    status: "to come",
    practices: [],
  },
  {
    day: 5,
    delivered: false,
    relative: "still ahead",
    status: "to come",
    practices: [],
  },
  {
    day: 6,
    delivered: false,
    relative: "still ahead",
    status: "to come",
    practices: [],
  },
  {
    day: 7,
    delivered: false,
    relative: "still ahead",
    status: "to come",
    practices: [],
  },
];

/**
 * Default mock home-state response. Drives the "begin a path" empty state
 * unless overridden via `usePath().setMockState()` in dev builds.
 */
export const MOCK_HOME_STATE_NO_PATH: GetHomeStateResponse = {
  path: { active: false, status: "none" },
  share: {},
};

export const MOCK_HOME_STATE_ACTIVE: GetHomeStateResponse = {
  path: {
    active: true,
    pathId: MOCK_PATH_ID,
    intention: MOCK_INTENTION,
    currentDay: 3,
    nextPendingDay: 4,
    status: "active",
  },
  share: {},
};

export const MOCK_HOME_STATE_COMPLETED: GetHomeStateResponse = {
  path: {
    active: false,
    pathId: MOCK_COMPLETED_PATH.id,
    intention: MOCK_INTENTION,
    currentDay: PATH_TOTAL_DAYS,
    completedAt: "2026-04-28T08:00:00.000Z",
    status: "completed_recently",
  },
  share: {},
};

export const MOCK_HOME_STATE_DISMISSED: GetHomeStateResponse = {
  path: {
    active: false,
    dismissedAt: "2026-05-07T18:00:00.000Z",
    status: "dismissed_recently",
  },
  share: {},
};

/**
 * Helper to derive the home center-card variant from a `GetHomeStateResponse`,
 * applying the priority order from spec §8.
 */
export function deriveHomeCardState(
  state: GetHomeStateResponse,
): HomeCardState {
  if (state.share.pendingReflection?.status === "generating") {
    return "share_generating";
  }
  if (state.share.pendingReflection?.status === "ready_unread") {
    return "share_ready";
  }
  if (state.path.active) return "open_path_day";
  if (state.path.status === "completed_recently") return "walk_another";
  if (state.path.status === "dismissed_recently") return "when_youre_ready";
  return "begin_a_path";
}

export const PATH_HEBREW_FOR_DAY = (day: number) =>
  PATH_HEBREW_LETTERS[Math.max(1, Math.min(PATH_TOTAL_DAYS, day)) - 1];
