import { pathService } from "@/services/pathService";
import { usePathStore } from "@/stores/pathStore";
import { resolvePathIntention } from "@/utils/pathIntention";

type OnboardingPathInput = {
  pathIntention?: string;
  pathIntentionKind?: "chip" | "custom";
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function ensureOnboardingPath(
  onboardingData: OnboardingPathInput,
  options: { retries?: number; retryDelayMs?: number; source: string },
) {
  const intention = resolvePathIntention(
    onboardingData.pathIntention,
    onboardingData.pathIntentionKind,
  );

  if (!intention) {
    console.log(`[${options.source}] No onboarding Path intention selected`);
    return null;
  }

  const existingPath = await pathService.getActivePath();
  if (existingPath) {
    usePathStore.getState().setActivePath(existingPath);
    usePathStore.getState().clearDismissed();
    console.log(`[${options.source}] Active Path already exists`, {
      pathId: existingPath.id,
    });
    return existingPath.id;
  }

  const retries = options.retries ?? 1;
  const retryDelayMs = options.retryDelayMs ?? 2000;
  let lastMessage: string | undefined;

  for (let attempt = 1; attempt <= retries; attempt++) {
    const response = await pathService.createPath({
      intention,
      intentionKind: onboardingData.pathIntentionKind ?? "custom",
    });

    if (response.ok) {
      usePathStore.getState().setPendingPathId(response.pathId);
      usePathStore.getState().clearDismissed();
      console.log(`[${options.source}] Onboarding Path created`, {
        pathId: response.pathId,
      });
      return response.pathId;
    }

    lastMessage = response.message;
    console.warn(`[${options.source}] Onboarding Path create failed`, {
      attempt,
      code: response.code,
      message: response.message,
    });

    if (response.code === "active_path_exists") {
      const active = await pathService.getActivePath();
      if (active) {
        usePathStore.getState().setActivePath(active);
        usePathStore.getState().clearDismissed();
        return active.id;
      }
      return null;
    }

    if (attempt < retries) {
      await wait(retryDelayMs);
    }
  }

  console.warn(`[${options.source}] Onboarding Path not created`, {
    message: lastMessage,
  });
  return null;
}
