/**
 * Feature Flags
 * 
 * Control feature rollout and A/B testing
 */

export const FEATURE_FLAGS = {
  /**
   * 7 Days of Light — Boost feature
   *
   * Perk for active subscribers, available once per 30 days, that runs a
   * 7-day boosted cycle. While active:
   *  - Reflections are processed daily instead of every 3 days.
   *  - Each reflection's 3 practices unlock within 12 hours instead of
   *    over 3 days (Echo 0h, Naming 6h, Walking 12h).
   *
   * Set to false to disable the feature entirely.
   */
  SEVEN_DAYS_OF_LIGHT: true,
} as const;

export type FeatureFlag = keyof typeof FEATURE_FLAGS;
