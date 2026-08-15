/**
 * Path Feature Types
 *
 * Shapes used by the Path v0.1 feature on the mobile client.
 * Mirrors the server-side schema described in
 * `mobile/new_path/Backend/files (25)/PATH_V0_1_SPEC.md` (§3, §6, §8) and the
 * shared TypeScript modules in that folder.
 *
 * These types describe the *client-facing* representation. The server stores
 * `arc_plan` as JSONB; we surface it as a typed `PathDay[]` list ordered by
 * day number for the UI.
 */

export type PathStatus = "active" | "completed" | "expired";

export type PathArcRole =
  | "meeting_the_ground"
  | "deepening"
  | "turning_contrast"
  | "integration_begins"
  | "closing";

export type PathDayStatus = "pending" | "delivered" | "failed";

export type NotificationCycle = 1 | 2 | 3;

/** A single day within a Path's arc plan. */
export interface PathDay {
  day: number; // 1-7
  uid: string; // story uid from the candidate pool
  title: string;
  canonicalRef: string;
  arcRole: PathArcRole;
  oneLine: string;
  rationale?: string;
  confidence?: "high" | "medium" | "low";
  status: PathDayStatus;
  scheduledAt: string; // ISO timestamp
  hebrewTerms: string[];
  /** Reflection id, populated once the day's reflection has been generated. */
  reflectionId?: string;
}

/** Full Path object as the client uses it. */
export interface Path {
  id: string;
  userId: string;
  intention: string;
  status: PathStatus;
  currentDay: number; // last day delivered (0 = none yet)
  notificationCycle: NotificationCycle;
  deliveryHour: number;
  deliveryTimezone: string;
  startedAt: string;
  completedAt?: string | null;
  createdAt: string;
  diagnosticPairLogic?: string;
  days: PathDay[]; // always ordered by `day` ascending
}

/**
 * Top-level center card states for the home screen.
 * Derived client-side from `GetHomeStateResponse` per spec §8.
 */
export type HomeCardState =
  | "share_generating"
  | "share_ready"
  | "open_path_day"
  | "walk_another"
  | "when_youre_ready"
  | "begin_a_path";

/** Response shape for the future `get-home-state` edge function. */
export interface GetHomeStateResponse {
  path: {
    active: boolean;
    pathId?: string;
    intention?: string;
    currentDay?: number;
    nextPendingDay?: number;
    completedAt?: string;
    dismissedAt?: string;
    status: "none" | "active" | "completed_recently" | "dismissed_recently";
  };
  share: {
    pendingReflection?: {
      reflectionId: string;
      status: "generating" | "ready_unread";
      createdAt: string;
    };
  };
}

/** Path status during the post-create polling window. */
export type PathPreparingStatus =
  | "preparing"
  | "active"
  | "failed";

export interface PathStatusResponse {
  pathId: string;
  status: PathPreparingStatus;
  day1Ready: boolean;
  reflectionId?: string;
}

/** Request body for the `create-path` edge function. */
export interface CreatePathRequest {
  intention: string;
  intentionKind: "chip" | "custom";
}

export type CreatePathErrorCode =
  | "unauthenticated"
  | "language_not_supported_yet"
  | "active_path_exists"
  | "subscription_required"
  | "trial_path_used"
  | "not_enough_candidates"
  | "unknown_error";

export interface CreatePathSuccess {
  ok: true;
  pathId: string;
  status: PathPreparingStatus;
}

export interface CreatePathError {
  ok: false;
  code: CreatePathErrorCode;
  message?: string;
}

export type CreatePathResponse = CreatePathSuccess | CreatePathError;

/**
 * Practices grouped by Path day for the expanded bundle on the Practices tab.
 * Each day always has Echo / Naming / Walking in this fixed order, mirroring
 * the existing `practice_day_0/1/2` columns on `reflections`.
 */
export type PathPracticeName = "Echo" | "Naming" | "Walking";

export type PathPracticeStatus = "completed" | "ready" | "locked";

export interface PathPractice {
  name: PathPracticeName;
  status: PathPracticeStatus;
  reflectionId?: string | null;
  practiceIndex?: number;
  /** Display copy: e.g. "Say it out loud once. Let it land." */
  subtitle?: string;
  /** Display copy used for locked rows: e.g. "Naming — in 6 hours". */
  lockedLabel?: string;
  /**
   * ISO timestamp when this practice becomes available. Echo is always
   * unlocked at the moment the day's reflection lands; Naming and Walking
   * unlock after configurable intervals (6h / 12h with boost; 24h / 48h
   * otherwise — see `derivePathPracticeUnlock`).
   *
   * Null for not-yet-delivered days; Echo's `unlockAt` equals the
   * reflection's `created_at`.
   */
  unlockAt?: string | null;
  /**
   * ISO timestamp this practice was completed, when available. Mirrors the
   * existing practice_progress.first_completed_at column.
   */
  completedAt?: string | null;
}

export interface PathPracticeDay {
  day: number; // 1-7
  reflectionId?: string | null;
  /** Status text shown on the right of the day-group header. */
  status: "all done" | "ready" | "unlocking" | "to come";
  /** Pre-formatted relative date label (e.g. "3 days ago", "today"). */
  relative: string;
  /** When false, the day is collapsed into the "still ahead" summary. */
  delivered: boolean;
  practices: PathPractice[];
}
