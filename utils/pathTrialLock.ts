import type { Path, PathDay } from "@/types/path";

export const TRIAL_FREE_DAY_CAP = 2;

export interface PathTrialLockInfo {
  isTrialLocked: boolean;
  lockedDays: PathDay[];
  firstLockedDay: number | null;
}

/**
 * Resolve which Path days are subscription-gated for the current viewer.
 *
 * Backend rule (see `deliver-path-day`): trial users receive Day 1-2; Day 3-7
 * are held back until they upgrade. We surface that on the client by marking
 * any pending day beyond `TRIAL_FREE_DAY_CAP` as locked when the viewer's
 * backend status is `in_trial`.
 */
export function getPathTrialLockInfo(
  path: Path | null | undefined,
  backendSubscriptionStatus: string | null | undefined,
): PathTrialLockInfo {
  if (!path || backendSubscriptionStatus !== "in_trial") {
    return { isTrialLocked: false, lockedDays: [], firstLockedDay: null };
  }

  const lockedDays = path.days
    .filter((d) => d.status === "pending" && d.day > TRIAL_FREE_DAY_CAP)
    .sort((a, b) => a.day - b.day);

  return {
    isTrialLocked: lockedDays.length > 0,
    lockedDays,
    firstLockedDay: lockedDays[0]?.day ?? null,
  };
}
