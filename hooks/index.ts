/**
 * Hooks Index
 *
 * Re-exports all custom hooks for convenient importing:
 * import { useAuth, useSharing, useEmotionCheckIn, useGoogleAuth, useVoiceRecording } from '@/hooks';
 */

export { useAuthContext as useAuth } from "@/components/providers/AuthProvider";

export { useEmotionCheckIn } from "./useEmotionCheckIn";
export { useGoogleAuth } from "./useGoogleAuth";
export { useAppleAuth } from "./useAppleAuth";
export type {
  AppleAuthProgress,
  AppleAuthStage,
} from "./useAppleAuth";
export { useHomeState } from "./useHomeState";
export { useJournal } from "./useJournal";
export { useJournalMedia } from "./useJournalMedia";
export { usePractices } from "./usePractices";
export { useReflections } from "./useReflections";
export { useSubscription } from "./useSubscription";
export { useVoiceRecording } from "./useVoiceRecording";
export { useReviewPrompt } from "./useReviewPrompt";
export { useNotificationToken } from "./useNotificationToken";
export { usePushTokenWatcher } from "./usePushTokenWatcher";
export { useActivityTracking } from "./useActivityTracking";
export { usePaywallGate } from "./usePaywallGate";
export { useSubscriptionCheck } from "./useSubscriptionCheck";
export { useReflectionPlayer } from "./useReflectionPlayer";
export { useLogout } from "./useLogout";
export { useLiveCountdown } from "./useLiveCountdown";
export { useStoryFeedback } from "./useStoryFeedback";
export { useFinishedReading } from "./useFinishedReading";
export { useWalkthroughCompletion } from "./useWalkthroughCompletion";
export { usePath } from "./usePath";
export { usePathPolling } from "./usePathPolling";
export type { PathPollingPhase } from "./usePathPolling";
export { useShareStatus } from "./useShareStatus";
export type { ShareStatus } from "./useShareStatus";
export { useHomeViewModel } from "./useHomeViewModel";
export type {
  HomeViewModel,
  HomeCenterCardDescriptor,
  HomeHeroVariant,
} from "./useHomeViewModel";

// Export types
export type { HomeState } from "./useHomeState";
export type { Practice } from "./usePractices";
export type { EmotionCheckInDisplay } from "./useEmotionCheckIn";
export type { ReflectionDisplay } from "./useReflections";
