/**
 * Types Index
 *
 * Re-exports all types for convenient importing:
 * import { User, CheckIn, GenerateReflectionRequest } from '@/types';
 */

// Database types (from Supabase schema)
export type {
  Database,
  User,
  Sharing,
  EmotionCheckIn,
  Reflection,
  Story,
  Streak,
  Subscription,
} from "./database";

// API types (for Edge Functions)
export type {
  // Voice
  Voice,
  VoiceOption,
  // Reflection
  Practice,
  GenerateReflectionRequest,
  GenerateReflectionResponse,
  // Themes
  ExtractThemesRequest,
  ExtractThemesResponse,
  // Stories
  MatchStoriesRequest,
  MatchStoriesResponse,
  MatchedStory,
  // Common
  ApiError,
  ApiResponse,
  // Auth
  SignUpRequest,
  SignInRequest,
  AuthResponse,
  // Onboarding
  OnboardingData,
  // Check-In
  CreateCheckInRequest,
  CheckInWithReflection,
} from "./api";

// Subscription types and helpers (for RevenueCat)
export { getTierFromProductId } from "./subscription";
export type {
  PurchasesOfferings,
  PurchasesPackage,
  CustomerInfo,
  SubscriptionTier,
  TrialEligibilityStatus,
  SubscriptionStatus,
  SubscriptionInfo,
  RevenueCatEventType,
  RevenueCatWebhookEvent,
  SubscriptionRecord,
  BackendSubscriptionStatus,
} from "./subscription";

// Reminder types
export type {
  PracticeGroupReminder,
  InsertPracticeGroupReminder,
  UpdatePracticeGroupReminder,
  RecurrenceType,
  RecurrenceDetails,
  PracticeProgress,
} from "./reminders";
