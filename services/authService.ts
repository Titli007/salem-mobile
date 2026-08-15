/**
 * Authentication Service
 *
 * Handles all auth-related operations using Supabase Auth.
 */

import { supabase } from "@/lib/supabase";
import Constants from "expo-constants";
import * as Application from "expo-application";
import { Platform } from "react-native";
import {
  Purchases,
  identifyRevenueCatUser,
  logoutRevenueCatUser,
  updateRevenueCatSubscriberAttributes,
} from "@/lib/revenuecat";
import type { SignUpRequest, SignInRequest, OnboardingData, User } from "@/types";
import { syncService } from "@/services/syncService";
import { notificationService } from "./notificationService";
import { onboardingService } from "@/services/onboardingService";
import { getDeviceTimezone } from "@/utils/timezone";
import { retryOnAuthNetworkError } from "@/utils/retryAuthOp";
import { useUserStore } from "@/stores/userStore";

const normalizeVoicePreference = (voice: string | undefined | null): string => {
  if (!voice) return "voice4";

  const allowed = new Set(["voice1", "voice2", "voice3", "voice4"]);
  if (allowed.has(voice)) return voice;

  const byName: Record<string, string> = {
    liora: "voice1",
    talia: "voice2",
    eitan: "voice3",
    noam: "voice4",
  };

  return byName[String(voice).toLowerCase()] ?? "voice4";
};

const getPreferredName = (fallback?: string | null): string | undefined => {
  const state = useUserStore.getState();
  const onboardingName = state.onboardingData.name?.trim();
  const userName = state.user?.name?.trim();
  const fallbackName = fallback?.trim();

  return onboardingName || userName || fallbackName || undefined;
};

const getSignupAppMetadata = () => {
  const config = Constants.expoConfig;
  const configuredPackage =
    Platform.OS === "ios" ? config?.ios?.bundleIdentifier : config?.android?.package;

  return {
    appName: Application.applicationName ?? config?.name ?? "Shalem",
    packageName: Application.applicationId ?? configuredPackage ?? null,
    platform: Platform.OS,
  };
};

// Per-process cache of the last push token successfully written per user.
// Centralized dedupe so any caller (watcher, useNotificationToken,
// completeOnboarding) re-uploading the same token is a cheap no-op.
const lastUploadedPushToken = new Map<string, string>();

export const authService = {
  /**
   * Sign up a new user
   */
  async signUp({ email, password, name }: SignUpRequest) {
    console.log("[authService.signUp] Starting signup for email:", email);
    // Cold-start network blips are the #1 cause of "Network request failed"
    // toasts on first signup attempt. retryOnAuthNetworkError retries only on
    // transient network errors (3 attempts, 500ms × attempt backoff); auth
    // errors like "user already registered" bypass the retry and surface
    // immediately.
    const { data, error } = await retryOnAuthNetworkError(
      () =>
        supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              name,
              full_name: name, // Supabase displays this in the Users table
            },
            // Email confirmation disabled - users go directly to paywall after signup
          },
        }),
      { label: "supabase.auth.signUp" },
    );

    if (error) {
      console.error("[authService.signUp] Error:", error);
      throw error;
    }

    console.log("[authService.signUp] Success:", {
      hasUser: !!data.user,
      hasSession: !!data.session,
      userId: data.user?.id,
      sessionExpiresAt: data.session?.expires_at,
    });

    // Ensure users table row exists immediately after signup
    if (data.user?.id) {
      const userId = data.user.id;
      const userEmail = data.user.email ?? email;

      try {
        // Same retry treatment for the public.users upsert — this fails
        // with a network error on cold start more often than the auth call
        // itself because it can race with the JWT propagating to the
        // PostgREST client.
        await retryOnAuthNetworkError(
          () => onboardingService.createInitialProfile(userId, userEmail),
          { label: "createInitialProfile" },
        );
        console.log("[authService.signUp] Created initial profile for user:", userId);
      } catch (profileError) {
        console.error("[authService.signUp] Failed to create initial profile:", profileError);
        throw profileError;
      }

      try {
        await identifyRevenueCatUser(userId);
        console.log("[authService.signUp] Identified user with RevenueCat:", userId);

        await updateRevenueCatSubscriberAttributes({
          email: userEmail ?? undefined,
          name: getPreferredName(name),
        });

      } catch (rcError) {
        console.error("[authService.signUp] Failed to identify with RevenueCat:", rcError);
        // Don't block signup flow for this
      }
    }

    return data;
  },

  /**
   * Look up an account's existence AND its original sign-in provider in one
   * round-trip, via the get_account_status RPC. Used by the login flows to
   * enforce single-provider login.
   *
   * `provider` is null when there is no auth user for the email, or when the
   * RPC is unavailable (older deploy) — callers fail-open on a null provider
   * so a lookup hiccup never locks a real user out.
   */
  async getAccountStatus(
    email: string,
  ): Promise<{ exists: boolean; provider: string | null }> {
    const normalizedEmail = email.trim().toLowerCase();

    try {
      // Cast: get_account_status isn't in the generated Database types until
      // `supabase gen types` is re-run after the migration is deployed.
      const { data, error } = await (supabase.rpc as any)("get_account_status", {
        p_email: normalizedEmail,
      });

      if (error) {
        console.error("[getAccountStatus] RPC error:", error);
        // Fall back to the existence-only check; provider unknown.
        return { exists: await this.doesUserExist(normalizedEmail), provider: null };
      }

      const row = Array.isArray(data) ? data[0] : data;

      return {
        exists: !!row?.account_exists,
        provider: (row?.provider as string | null) ?? null,
      };
    } catch (err) {
      console.error("[getAccountStatus] Failed to call RPC:", err);
      return { exists: await this.doesUserExist(normalizedEmail), provider: null };
    }
  },

  /**
   * Fill in a profile's email ONLY when it is currently blank. Used to
   * recover the email for Apple users created before email persistence
   * existed — Apple won't resend it, but the identity-token JWT / Keychain
   * can. Never overwrites an existing email. Must be called while the user is
   * authenticated (RLS: own row).
   */
  async backfillProfileEmail(userId: string, email: string): Promise<void> {
    const normalized = email.trim().toLowerCase();
    if (!userId || !normalized) return;

    const { data, error } = await supabase
      .from("users")
      .select("email")
      .eq("id", userId)
      .maybeSingle();

    if (error && error.code !== "PGRST116") {
      console.warn("[backfillProfileEmail] lookup failed:", error);
      return;
    }

    if ((data?.email ?? "").trim()) {
      return; // Already has an email — don't clobber.
    }

    const { error: updateError } = await supabase
      .from("users")
      .update({
        email: normalized,
        updated_at: new Date().toISOString(),
      } as any)
      .eq("id", userId);

    if (updateError) {
      console.warn("[backfillProfileEmail] update failed:", updateError);
    } else {
      console.log("[backfillProfileEmail] recovered blank email for user", userId);
    }
  },

  /**
   * Check if a user profile exists for the provided email
   */
  async doesUserExist(email: string): Promise<boolean> {
    const normalizedEmail = email.trim().toLowerCase();

    try {
      const { data, error } = await supabase.functions.invoke('check-user-exists', {
        body: { email: normalizedEmail }
      });

      if (error) {
        console.error('[doesUserExist] Edge function error:', error);
        // Fallback to regular client (will be limited by RLS)
        return await this.doesUserExistWithRLS(normalizedEmail);
      }

      return data?.exists || false;
    } catch (error) {
      console.error('[doesUserExist] Failed to call edge function:', error);
      // Fallback to regular client (will be limited by RLS)
      return await this.doesUserExistWithRLS(normalizedEmail);
    }
  },

  /**
   * Fallback method using regular client (limited by RLS)
   * Only works when user is authenticated
   */
  async doesUserExistWithRLS(email: string): Promise<boolean> {
    const { data, error } = await supabase
      .from("users")
      .select("id")
      .eq("email", email)
      .maybeSingle();

    console.log("data (RLS fallback)", email, data, error);

    if (error && error.code !== "PGRST116") {
      throw error;
    }

    return !!data?.id;
  },

  async doesAppleIdentifierExist(appleIdentifier: string): Promise<boolean> {
    const normalized = appleIdentifier.trim();
    if (!normalized) return false;

    const { data, error } = await supabase
      .from("users")
      .select("id")
      .eq("apple_user_identifier", normalized)
      .maybeSingle();

    if (error && error.code !== "PGRST116") {
      throw error;
    }

    return !!data?.id;
  },

  async ensureAppleUserProfile(params: {
    userId: string;
    email?: string | null;
    appleIdentifier: string;
  }) {
    const { userId, email, appleIdentifier } = params;
    if (!userId) {
      throw new Error("User ID is required to persist Apple identifier.");
    }

    const normalizedIdentifier = appleIdentifier.trim();
    if (!normalizedIdentifier) {
      throw new Error("Apple identifier is missing.");
    }

    const { data: existingProfile, error: selectError } = await supabase
      .from("users")
      .select("id, apple_user_identifier")
      .eq("id", userId)
      .maybeSingle();

    if (selectError && selectError.code !== "PGRST116") {
      throw selectError;
    }

    if (existingProfile) {
      if (existingProfile.apple_user_identifier === normalizedIdentifier) {
        return;
      }

      const { error: updateError } = await supabase
        .from("users")
        .update({
          apple_user_identifier: normalizedIdentifier,
          updated_at: new Date().toISOString(),
        } as any)
        .eq("id", userId);

      if (updateError) {
        throw updateError;
      }

      return;
    }

    const storeState = useUserStore.getState();
    const hasCompletedOnboarding = storeState.hasCompletedOnboarding;

    const { error: insertError } = await supabase
      .from("users")
      .insert({
        id: userId,
        email: email ?? "",
        name: null,
        onboarding_step: hasCompletedOnboarding ? 11 : 0,
        onboarding_completed: hasCompletedOnboarding,
        voice_preference: "voice4",
        sharing_preference: null,
        apple_user_identifier: normalizedIdentifier,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      } as any);

    if (insertError) {
      throw insertError;
    }
  },

  /**
   * Sign in existing user
   */
  async signIn({ email, password }: SignInRequest) {
    console.log("[authService.signIn] Starting signin for email:", email);
    // Same cold-start retry treatment as signUp — covers regular sign-in
    // and the post-signup recovery path used by recoverSignupBySigningIn.
    const { data, error } = await retryOnAuthNetworkError(
      () =>
        supabase.auth.signInWithPassword({
          email,
          password,
        }),
      { label: "supabase.auth.signInWithPassword" },
    );

    if (error) {
      console.error("[authService.signIn] Error:", error);
      throw error;
    }

    console.log("[authService.signIn] Success:", {
      hasUser: !!data.user,
      hasSession: !!data.session,
      userId: data.user?.id,
      sessionExpiresAt: data.session?.expires_at,
    });

    // Identify user with RevenueCat
    if (data.user?.id) {
      try {
        await identifyRevenueCatUser(data.user.id);
        console.log("[authService.signIn] Identified user with RevenueCat:", data.user.id);

        await updateRevenueCatSubscriberAttributes({
          email: data.user.email ?? undefined,
          name: getPreferredName(data.user.user_metadata?.name),
        });

      } catch (rcError) {
        console.error("[authService.signIn] Failed to identify with RevenueCat:", rcError);
      }
    }

    return data;
  },

  /**
   * Sign out current user
   */
  async signOut() {
    // Clear all local caches first
    await syncService.clearAllCaches();

    // Logout from RevenueCat
    try {
      await logoutRevenueCatUser();
      console.log("[authService.signOut] Logged out from RevenueCat");
    } catch (rcError) {
      console.error("[authService.signOut] Failed to logout from RevenueCat:", rcError);
    }

    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  },

  /**
   * Get current session
   */
  async getSession() {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    return data.session;
  },

  /**
   * Get current user
   */
  async getCurrentUser() {
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error) throw error;
    return user;
  },

  /**
   * Send password reset email
   */
  async resetPassword(email: string) {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: 'https://auth.shalemapp.com/reset-password'
    });
    if (error) throw error;
  },

  /**
   * Update user password
   */
  async updatePassword(newPassword: string) {
    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    });
    if (error) throw error;
  },

  /**
   * Sign in with Google ID token
   */
  async signInWithGoogle(idToken: string) {
    const { data, error } = await supabase.auth.signInWithIdToken({
      provider: "google",
      token: idToken,
    });

    if (error) throw error;

    // CRITICAL: Ensure users table row exists and clear Google name
    // User's name will come ONLY from name.tsx input during onboarding
    if (data.user?.id) {
      try {
        // First check if user profile exists
        const { data: existingProfile } = await supabase
          .from("users")
          .select("onboarding_completed, onboarding_step")
          .eq("id", data.user.id)
          .single();

        if (existingProfile) {
          // Existing user - just clear the name field, preserve onboarding status
          const { error: updateError } = await supabase
            .from("users")
            .update({
              name: null,
              updated_at: new Date().toISOString()
            })
            .eq("id", data.user.id);

          if (updateError) {
            console.warn("[authService.signInWithGoogle] Failed to clear name:", updateError);
          } else {
            console.log("[authService.signInWithGoogle] Cleared Google name for existing user");
          }
        } else {
          // New user - check if they completed onboarding already (in store before signup)
          // This happens when user goes through onboarding THEN signs up with Google
          const storeState = useUserStore.getState();
          const hasCompletedOnboarding = storeState.hasCompletedOnboarding;

          console.log("[authService.signInWithGoogle] Creating new profile. Onboarding completed:", hasCompletedOnboarding);

          // Create initial profile - use store's onboarding state
          const { error: insertError } = await supabase
            .from("users")
            .insert({
              id: data.user.id,
              email: data.user.email,
              name: null, // No Google name - will be set from store data
              onboarding_step: hasCompletedOnboarding ? 11 : 0,
              onboarding_completed: hasCompletedOnboarding,
              voice_preference: 'voice4',
              sharing_preference: null,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            } as any);

          if (insertError) {
            console.warn("[authService.signInWithGoogle] Failed to create profile:", insertError);
          } else {
            console.log("[authService.signInWithGoogle] Created new user profile. Completed:", hasCompletedOnboarding);
          }
        }
      } catch (profileError) {
        console.warn("[authService.signInWithGoogle] Error managing profile:", profileError);
      }

      // Also clear user metadata (for good measure)
      try {
        await supabase.auth.updateUser({
          data: {
            name: null,
            full_name: null,
          },
        });
        console.log("[authService.signInWithGoogle] Cleared Google metadata");
      } catch (metadataError) {
        console.warn("[authService.signInWithGoogle] Failed to clear metadata:", metadataError);
      }

      // Identify user with RevenueCat
      try {
        await identifyRevenueCatUser(data.user.id);
        console.log("[authService.signInWithGoogle] Identified user with RevenueCat:", data.user.id);

        await updateRevenueCatSubscriberAttributes({
          email: data.user.email ?? undefined,
          name: getPreferredName(null),
        });
      } catch (rcError) {
        console.error("[authService.signInWithGoogle] Failed to identify with RevenueCat:", rcError);
      }
    }

    return data;
  },

  /**
   * Complete onboarding - save user preferences
   *
   * IMPORTANT: This registers for push notifications and saves ALL data
   * in a single atomic UPSERT to prevent race conditions.
   */
  async completeOnboarding(userId: string, data: OnboardingData) {
    // Get the user's email from Supabase auth (required for users table)
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError) throw authError;

    // Fetch the existing profile once. welcome_email_sent_at is the
    // purpose-built marker that this account already went through first-time
    // signup (stamped once when the welcome email is claimed; backfilled for
    // pre-existing users). If it is set, this is a RETURNING user who re-entered
    // the signup screen after logging out and signing back in with another
    // method that GoTrue linked to the same account (one account, multiple
    // methods). Do NOT overwrite their real profile with re-entered/empty
    // onboarding data and do NOT resend the welcome email — no-op so the
    // post-auth router takes them straight to home/dashboard as a returning user.
    const existingProfile = await this.getProfile(userId);
    if ((existingProfile as any)?.welcome_email_sent_at) {
      console.log(
        "[completeOnboarding] Returning user (already welcomed) - skipping onboarding write + welcome email",
      );
      return;
    }

    let email = user?.email?.trim() || "";
    if (!email) {
      // Apple users may have no email on the Supabase auth record (Apple only
      // shares it on first authorization / uses private relay). The Apple flow
      // backfills the profile row from the identity token / Keychain, so fall
      // back to that before giving up.
      email = existingProfile?.email?.trim() || "";
    }
    if (!email) {
      throw new Error("User email not found");
    }

    // Register for push notifications FIRST (before the upsert)
    // ONLY if the user didn't explicitly opt out ("Maybe Later")
    let pushToken: string | null = null;
    if (data.notificationsEnabled !== false) {
      try {
        pushToken = await notificationService.registerForPushNotifications(true); // Skip permission request - user should have granted on notification screen
        console.log("[completeOnboarding] Got push token:", pushToken);
      } catch (error) {
        console.error("[completeOnboarding] Failed to get push token:", error);
        // Continue without token
      }
    } else {
      console.log("[completeOnboarding] Skipping push token - user opted out");
    }

    // Single atomic UPSERT with ALL data
    // Only include push_token if we got one (don't overwrite existing token with null)
    const upsertData: Record<string, any> = {
      id: userId,
      email: email,
      name: data.name,
      identity: data.identity,
      identity_other: data.identityOther || null,
      needs: data.needs,
      challenges: data.challenges,
      voice_preference: normalizeVoicePreference(data.voice),
      sharing_preference: data.sharingPreference,
      onboarding_completed: true,
      // Clear the "new user" marker on completion. Leaving it true makes
      // returning sessions look like fresh signups to downstream logic.
      is_new_user: false,
      updated_at: new Date().toISOString(),
    };

    const timezone = getDeviceTimezone();
    if (timezone) {
      upsertData.timezone = timezone;
    }

    // Only set push_token if we got a valid token (don't overwrite with null)
    if (pushToken) {
      upsertData.push_token = pushToken;
      upsertData.push_enabled = true;
      // platform tracks the device that owns the current token (last-device-wins).
      upsertData.platform = Platform.OS;
      console.log("[completeOnboarding] Including push token in upsert");
    } else {
      console.log("[completeOnboarding] No push token obtained - not overwriting existing");
    }

    const { error } = await supabase.from("users").upsert(upsertData as any);

    if (error) throw error;

    // Also sync name/email to RevenueCat so dashboards stop showing anonymous users
    try {
      await updateRevenueCatSubscriberAttributes({
        email,
        name: data.name?.trim() || null,
      });
    } catch (rcAttrError) {
      console.warn("[completeOnboarding] Failed to sync RevenueCat attributes", rcAttrError);
    }

    // Send welcome email — first onboarding completion only. Returning users
    // already returned early above, so reaching here means this is a genuinely
    // new account. The send-welcome-email function also dedupes server-side via
    // welcome_email_sent_at as a backstop against races.
    try {
      const { error } = await supabase.functions.invoke('send-welcome-email', {
        body: {
          userId,
          email,
          name: data.name?.trim() || null,
          ...getSignupAppMetadata(),
        }
      });

      if (error) {
        console.error("[completeOnboarding] Failed to send welcome email:", error);
      } else {
        console.log("[completeOnboarding] Welcome email sent successfully");
      }
    } catch (emailError) {
      console.error("[completeOnboarding] Error sending welcome email:", emailError);
      // Don't block onboarding flow
    }
  },

  /**
   * Get user profile
   */
  async getProfile(userId: string): Promise<User | null> {
    const { data, error } = await supabase
      .from("users")
      .select("*")
      .eq("id", userId)
      .maybeSingle();

    if (error) {
      if (error.code === "PGRST116") {
        console.warn("[authService.getProfile] No profile row found yet for user:", userId);
        return null;
      }

      throw error;
    }

    return data ?? null;
  },

  /**
   * Update user profile
   */
  async updateProfile(
    userId: string,
    updates: Partial<{
      name: string;
      voice_preference: string;
      sharing_preference: "speak" | "write";
      timezone: string | null;
    }>
  ) {
    const dbUpdates: any = { ...updates };
    if (updates.voice_preference) {
      dbUpdates.voice_preference = normalizeVoicePreference(updates.voice_preference);
    }

    const { data, error } = await (supabase.from("users") as any)
      .update({
        ...dbUpdates,
        updated_at: new Date().toISOString(),
      })
      .eq("id", userId)
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  /**
   * Save push notification token for batch reflection notifications
   * Called when user grants notification permissions
   *
   * Uses UPSERT to handle both:
   * - New users (row doesn't exist yet) → creates minimal row with push_token
   * - Existing users → updates push_token field
   */
  async savePushToken(userId: string, pushToken: string) {
    // Get user email from auth (required for users table)
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError) {
      console.error("[savePushToken] Failed to get auth user:", authError);
      throw authError;
    }

    const email = user?.email;
    if (!email) {
      console.error("[savePushToken] No email found for user");
      throw new Error("User email not found");
    }

    // Use UPSERT to handle both new users (row doesn't exist) and existing users
    const { error } = await (supabase.from("users") as any).upsert(
      {
        id: userId,
        email: email,
        push_token: pushToken,
        push_enabled: true,
        platform: Platform.OS,
        updated_at: new Date().toISOString(),
      },
      {
        onConflict: "id",
        ignoreDuplicates: false,
      }
    );

    if (error) {
      console.error("[savePushToken] Failed to save push token:", error);
      throw error;
    }

    console.log(
      "[savePushToken] Push token saved successfully for user:",
      userId
    );
  },

  /**
   * Update push token for an existing user (simpler than savePushToken)
   * Does not require email lookup, just updates the field
   */
  async updatePushToken(userId: string, pushToken: string) {
    // Defense-in-depth dedupe: skip the write if this exact token was already
    // persisted for this user in the current process. Protects against any
    // caller looping/retrying with an unchanged token.
    if (lastUploadedPushToken.get(userId) === pushToken) {
      console.log("[updatePushToken] Token unchanged, skipping write for:", userId);
      return;
    }

    const { error } = await (supabase.from("users") as any)
      .update({
        push_token: pushToken,
        push_enabled: true,
        platform: Platform.OS,
        updated_at: new Date().toISOString(),
      })
      .eq("id", userId);

    if (error) {
      // Caller (usePushTokenWatcher) catches and retries on next tick.
      // No Sentry event needed — console.warn is a noop in production.
      console.warn("[updatePushToken] Failed to update push token:", error);
      throw error;
    }

    lastUploadedPushToken.set(userId, pushToken);
    console.log("[updatePushToken] Successfully updated push token for:", userId);
  },

  /**
   * Remove push notification token (on sign out or permission revoke)
   */
  async removePushToken(userId: string) {
    const { error } = await (supabase.from("users") as any)
      .update({
        push_token: null,
        push_enabled: false,
        updated_at: new Date().toISOString(),
      })
      .eq("id", userId);

    if (error) throw error;

    // Clear the dedupe cache so a later re-registration actually writes.
    lastUploadedPushToken.delete(userId);
  },

  async setPushPermission(userId: string, enabled: boolean) {
    const { error } = await (supabase.from("users") as any)
      .update({
        push_enabled: enabled,
        updated_at: new Date().toISOString(),
      })
      .eq("id", userId);

    if (error) {
      console.error("[setPushPermission] Failed to update push_enabled", error);
      throw error;
    }
  },

  /**
   * Delete user account and all associated data
   *
   * Calls the 'delete-account' Edge Function which handles:
   * - Deleting user data from all tables (reflections, check-ins, etc.)
   * - Deleting the user from auth.users
   */
  async deleteAccount(userId: string) {
    try {
      console.log("[authService] invoking delete-account function...");

      const { data, error } = await supabase.functions.invoke('delete-account');

      if (error) {
        console.error("[authService] Delete account function failed:", error);
        throw error;
      }

      console.log("[authService] Account deleted successfully, signing out...");

      // Force local sign out
      await this.signOut();

    } catch (error: any) {
      console.error("[authService] Failed to delete account:", error);

      if (error && typeof error === 'object') {
        console.error("[authService] Error details:", {
          message: error.message,
          status: error.status,
          context: error.context
        });
      }
      throw error;
    }
  },

  /**
   * Delete an auth user using admin privileges
   * Used to clean up auto-created users during login flow
   */
  async deleteAuthUser(userId: string): Promise<boolean> {
    try {
      const { data, error } = await supabase.functions.invoke('delete-auth-user', {
        body: { userId }
      });

      if (error) {
        console.error('[deleteAuthUser] Edge function error:', error);
        throw error;
      }

      return data?.success || false;
    } catch (error) {
      console.error('[deleteAuthUser] Failed to delete auth user:', error);
      throw error;
    }
  },

  async linkAppleToExistingUser({
    userId,
    email,
    appleIdentifier
  }: {
    userId: string;
    email?: string | null;
    appleIdentifier: string;
  }) {
    try {

      if (!appleIdentifier) {
        throw new Error("Apple identifier missing");
      }

      /* Check if mapping already exists */

      const exists = await this.doesAppleIdentifierExist(
        appleIdentifier
      );

      if (exists) {
        return;
      }

      /* Create mapping */

      await this.ensureAppleUserProfile({
        userId,
        email,
        appleIdentifier
      });

    } catch (error) {
      console.error(
        "Apple account linking failed",
        error
      );
      throw error;
    }
  }
};
