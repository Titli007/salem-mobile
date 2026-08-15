import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { VoiceOption } from "@/types";

interface OnboardingData {
  name: string;
  identity: string;
  identityOther?: string;
  needs: string[];
  challenges: string[];
  voice: VoiceOption;
  sharingPreference: "speak" | "write";
  microphoneEnabled?: boolean;
  notificationsEnabled?: boolean;
  // First check-in text from onboarding (stored in memory, encrypted after auth)
  firstCheckIn?: string;
  // True while user is in first share journey (after paywalls 1-2, before done)
  isFirstShareFlow?: boolean;
  // Path v0.1: intention chosen on the new `path-goal` step (between
  // challenges and inspiration). When `path_intention_kind` is "chip",
  // the value is a canonical chip id; when "custom", it's free text.
  pathIntention?: string;
  pathIntentionKind?: "chip" | "custom";
}

interface User {
  id: string;
  email: string;
  name: string;
  createdAt: Date;
  voicePreference?: VoiceOption;
  sharingPreference?: "speak" | "write";
}

interface UserState {
  user: User | null;
  isAuthenticated: boolean;
  onboardingData: Partial<OnboardingData>;
  onboardingStep: number;
  hasCompletedOnboarding: boolean;
  hasCompletedFirstShare: boolean; // True after user completes their first reflection
  _hasHydrated: boolean; // Tracks if store has been hydrated from AsyncStorage

  // Auth Flow State Machine (prevents navigation flicker)
  authStatus: "idle" | "authenticating" | "authenticated";
  postAuthCheckStatus: "idle" | "checking" | "completed";
  finalDestination: string | null;
  isProfileSynced: boolean; // Tracks if background profile sync (from useAuth) is complete
  authMode: "login" | "signup" | null;

  // Actions
  setUser: (user: User | null) => void;
  setOnboardingData: (data: Partial<OnboardingData>) => void;
  setOnboardingStep: (step: number) => void;
  completeOnboarding: () => void;
  setHasCompletedFirstShare: (value: boolean) => void;
  logout: () => void;
  reset: () => void; // Alias for logout (standard cleanup interface)
  setHasHydrated: (value: boolean) => void;

  // Auth Flow Actions
  setAuthStatus: (status: "idle" | "authenticating" | "authenticated") => void;
  setPostAuthCheckStatus: (status: "idle" | "checking" | "completed") => void;
  setFinalDestination: (destination: string | null) => void;
  setIsProfileSynced: (value: boolean) => void;
  resetAuthFlow: () => void;
  setAuthMode: (mode: "login" | "signup" | null) => void;
}

// Define the keys that should be persisted
// We do NOT persist user or isAuthenticated (sensitive session data)
type PersistedState = Pick<
  UserState,
  "onboardingData" | "onboardingStep" | "hasCompletedOnboarding" | "hasCompletedFirstShare"
>;

export const useUserStore = create<UserState>()(
  persist(
    (set) => ({
      user: null,
      isAuthenticated: false,
      onboardingData: {},
      onboardingStep: 0,
      hasCompletedOnboarding: false,
      hasCompletedFirstShare: false,
      _hasHydrated: false,

      // Auth Flow State Machine
      authStatus: "idle",
      postAuthCheckStatus: "idle",
      finalDestination: null,
      isProfileSynced: false,
      authMode: null,

      setUser: (user) =>
        set({
          user,
          isAuthenticated: !!user,
        }),

      setOnboardingData: (data) =>
        set((state) => ({
          onboardingData: { ...state.onboardingData, ...data },
        })),

      setOnboardingStep: (step) =>
        set({
          onboardingStep: step,
        }),

      completeOnboarding: () =>
        set((state) => ({
          hasCompletedOnboarding: true,
          onboardingStep: 11, // Step 11 = complete
          // We keep name, voice, sharingPreference in onboardingData so screens can still access them
          // alternatively we could move them to state.user but this is simpler for now
        })),

      setHasCompletedFirstShare: (value) =>
        set({
          hasCompletedFirstShare: value,
        }),

      logout: () =>
        set({
          user: null,
          isAuthenticated: false,
          onboardingData: {},
          onboardingStep: 0,
          hasCompletedOnboarding: false,
          hasCompletedFirstShare: false,
          authStatus: "idle",
          postAuthCheckStatus: "idle",
          finalDestination: null,
          isProfileSynced: false,
          authMode: null,
        }),

      // Alias for logout (standard cleanup interface)
      reset: () =>
        set({
          user: null,
          isAuthenticated: false,
          onboardingData: {},
          onboardingStep: 0,
          hasCompletedOnboarding: false,
          hasCompletedFirstShare: false,
          authStatus: "idle",
          postAuthCheckStatus: "idle",
          finalDestination: null,
          isProfileSynced: false,
          authMode: null,
        }),

      setHasHydrated: (value) => set({ _hasHydrated: value }),

      // Auth Flow Actions
      setAuthStatus: (status) => set({ authStatus: status }),

      setPostAuthCheckStatus: (status) => set({ postAuthCheckStatus: status }),

      setFinalDestination: (destination) => set({ finalDestination: destination }),

      setIsProfileSynced: (value) => set({ isProfileSynced: value }),

      resetAuthFlow: () =>
        set({
          authStatus: "idle",
          postAuthCheckStatus: "idle",
          finalDestination: null,
          isProfileSynced: false,
          authMode: null,
        }),

      setAuthMode: (mode) => set({ authMode: mode }),
    }),
    {
      name: "shalem-user-store",
      storage: createJSONStorage(() => AsyncStorage),
      // Only persist onboarding-related state, NOT user/session data
      partialize: (state): PersistedState => ({
        onboardingData: state.onboardingData,
        onboardingStep: state.onboardingStep,
        hasCompletedOnboarding: state.hasCompletedOnboarding,
        hasCompletedFirstShare: state.hasCompletedFirstShare,
      }),
      // Called when store finishes hydrating from AsyncStorage
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);

// Selector hook for hydration status
export const useHasHydrated = () => useUserStore((state) => state._hasHydrated);
