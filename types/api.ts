/**
 * API Request/Response Types
 *
 * Types for Edge Function requests and responses.
 */

// Voice structure from Supabase Edge Function
export interface Voice {
  id: string;
  name: string;
  elevenlabs_id: string;
  gender: string;
  meaning: string;
  sample_url: string;
  status: string;
}

export type VoiceOption = string;

// ===========================================
// Generate Reflection
// ===========================================

export interface GenerateReflectionRequest {
  text: string;
  voice?: VoiceOption;
  userId?: string;
  sharingId?: string;
}

// Practice structure: Echo (now), Naming (24h), Walking (in situation)
export interface Practice {
  name: "Echo" | "Naming" | "Walking";
  when: string;
  practice: string;
}

export interface GenerateReflectionResponse {
  reflectionId?: string; // Added when Edge Function creates the reflection
  storyAudioUrl: string;
  bridgeAudioUrl: string;
  bridgeText: string;
  practices: Practice[];
  practicesTheme?: string;
  sparkBlessings: string[];
  canonicalRef: string;
  storyTitle: string;
  storyContent: string;
  storyId?: string;
  similarity?: number;
}

// ===========================================
// Extract Themes
// ===========================================

export interface ExtractThemesRequest {
  text: string;
}

export interface ExtractThemesResponse {
  themes: string[];
  primaryEmotion: string;
  confidence: number;
}

// ===========================================
// Match Stories
// ===========================================

export interface MatchStoriesRequest {
  themes: string[];
  limit?: number;
}

export interface MatchedStory {
  id: string;
  title: string;
  content: string;
  canonicalRef: string;
  audioUrls: Record<string, string>;
  similarity: number;
}

export interface MatchStoriesResponse {
  stories: MatchedStory[];
  matchedThemes: string[];
}

// ===========================================
// Common Types
// ===========================================

export interface ApiError {
  error: string;
  code?: string;
  details?: string;
}

export interface ApiResponse<T> {
  data?: T;
  error?: ApiError;
}

// ===========================================
// Auth Types
// ===========================================

export interface SignUpRequest {
  email: string;
  password: string;
  name?: string;
}

export interface SignInRequest {
  email: string;
  password: string;
}

export interface AuthResponse {
  user: {
    id: string;
    email: string;
  } | null;
  session: {
    access_token: string;
    refresh_token: string;
  } | null;
}

// ===========================================
// Onboarding Types
// ===========================================

export interface OnboardingData {
  name: string;
  identity: string;
  identityOther?: string;
  needs: string[];
  challenges: string[];
  voice: VoiceOption;
  sharingPreference: "speak" | "write";
  notificationsEnabled?: boolean;
}

// ===========================================
// Check-In Types
// ===========================================

export interface CreateCheckInRequest {
  text: string;
  mood?: number; // 1-5 scale
}

export interface CheckInWithReflection {
  checkIn: {
    id: string;
    text: string;
    mood: number | null;
    themes: string[];
    createdAt: string;
  };
  reflection: GenerateReflectionResponse;
}
