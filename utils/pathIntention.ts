import { PATH_GOAL_OPTIONS } from "@/constants/path";

export function resolvePathIntention(
  pathIntention?: string,
  pathIntentionKind?: "chip" | "custom",
): string | null {
  const trimmed = pathIntention?.trim();
  if (!trimmed) return null;

  if (pathIntentionKind === "chip") {
    const option = PATH_GOAL_OPTIONS.find((item) => item.id === trimmed);
    return option?.isCustom ? null : option?.label ?? null;
  }

  return trimmed;
}
