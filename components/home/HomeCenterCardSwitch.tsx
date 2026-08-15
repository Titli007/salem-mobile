/**
 * HomeCenterCardSwitch
 *
 * Discriminator that consumes the `HomeCenterCardDescriptor` from
 * `useHomeViewModel()` and renders the appropriate sub-component.
 *
 * Centralising this here means the home screen doesn't have to branch on
 * `descriptor.variant` — it just hands the descriptor + callbacks to the
 * switch.
 */

import type { HomeCenterCardDescriptor } from "@/hooks/useHomeViewModel";

import {
  PathHomeCenterCard,
  type PathHomeCardVariant,
} from "./PathHomeCenterCard";
import { ShareHomeCenterCard } from "./ShareHomeCenterCard";

interface HomeCenterCardSwitchProps {
  descriptor: HomeCenterCardDescriptor;
  /** Tap handler for the share-side primary button. */
  onSharePrimary: () => void;
  /** Tap handler for "See All" on the share card. */
  onShareSeeAll: () => void;
  /** Retry handler shown on error variant. */
  onRetry?: () => void;
  /** Tap handler for the path-side primary CTA (Open Day N / Begin / Walk another). */
  onPathPrimary: () => void;
  /** Secondary "See full Path" / "Not yet" / "Maybe later" handler. */
  onPathSecondary?: () => void;
  /** Shows the bottom Path shortcut under share states when no Path is active. */
  showBeginPathShortcut?: boolean;
  /** Tap handler for the bottom Path shortcut under share states. */
  onBeginPathShortcut?: () => void;
}

const PATH_VARIANTS: PathHomeCardVariant[] = [
  "open_path_day",
  "walk_another",
  "when_youre_ready",
  "begin_a_path",
];

function isPathVariant(
  variant: HomeCenterCardDescriptor["variant"],
): variant is PathHomeCardVariant {
  return PATH_VARIANTS.includes(variant as PathHomeCardVariant);
}

export function HomeCenterCardSwitch({
  descriptor,
  onSharePrimary,
  onShareSeeAll,
  onRetry,
  onPathPrimary,
  onPathSecondary,
  showBeginPathShortcut = false,
  onBeginPathShortcut,
}: HomeCenterCardSwitchProps) {
  const beginPathShortcut =
    showBeginPathShortcut ? onBeginPathShortcut : undefined;

  if (descriptor.variant === "loading" || descriptor.variant === "error") {
    return (
      <ShareHomeCenterCard
        variant={descriptor.variant}
        onRetry={onRetry}
        onBeginPath={beginPathShortcut}
      />
    );
  }

  // Path arc + Day 1 still generating. Visually identical to a share that
  // is being prepared, just labelled for the Path flow.
  if (descriptor.variant === "path_preparing") {
    return (
      <ShareHomeCenterCard
        variant="share_generating"
        message="Your reflection is being prepared."
        iconName="Main_light_bulb"
        onSeeAll={onShareSeeAll}
      />
    );
  }

  if (isPathVariant(descriptor.variant)) {
    if (descriptor.variant === "open_path_day") {
      return (
        <PathHomeCenterCard
          variant="open_path_day"
          currentDay={descriptor.currentDay}
          onPrimaryPress={onPathPrimary}
          onSeeAllPath={onPathSecondary}
        />
      );
    }
    if (descriptor.variant === "walk_another") {
      const completedAt = descriptor.path.completedAt;
      const meta = completedAt
        ? `Closed ${new Date(completedAt).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
          })}`
        : undefined;
      return (
        <PathHomeCenterCard
          variant="walk_another"
          meta={meta}
          onPrimaryPress={onPathPrimary}
          onSecondaryPress={onPathSecondary}
        />
      );
    }
    return (
      <PathHomeCenterCard
        variant={descriptor.variant}
        onPrimaryPress={onPathPrimary}
        onSecondaryPress={onPathSecondary}
      />
    );
  }

  // Share variants from this point.
  switch (descriptor.variant) {
    case "share_generating":
      return (
        <ShareHomeCenterCard
          variant="share_generating"
          message={descriptor.message}
          iconName={descriptor.iconName}
          onSeeAll={onShareSeeAll}
          onBeginPath={beginPathShortcut}
        />
      );
    case "share_ready":
      return (
        <ShareHomeCenterCard
          variant="share_ready"
          message={descriptor.message}
          iconName={descriptor.iconName}
          buttonLabel="Open reflection"
          onPrimaryPress={onSharePrimary}
          onSeeAll={onShareSeeAll}
          onBeginPath={beginPathShortcut}
        />
      );
    case "share_queued":
      return (
        <ShareHomeCenterCard
          variant="share_queued"
          message={descriptor.message}
          iconName={descriptor.iconName}
          buttonLabel="Share now"
          onPrimaryPress={onSharePrimary}
          onSeeAll={onShareSeeAll}
          onBeginPath={beginPathShortcut}
        />
      );
    case "share_locked":
      return (
        <ShareHomeCenterCard
          variant="share_locked"
          message={descriptor.message}
          iconName={descriptor.iconName}
          meta={descriptor.remainingText}
          buttonLabel="See last reflection"
          onPrimaryPress={onSharePrimary}
          onSeeAll={onShareSeeAll}
          onBeginPath={beginPathShortcut}
        />
      );
  }
}
