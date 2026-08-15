/**
 * useAuth Hook
 *
 * Provides authentication state and methods.
 * Listens to Supabase auth state changes.
 */

import { useEffect, useState, useCallback, useRef } from "react";
import { Session, User } from "@supabase/supabase-js";
import { AppState } from "react-native";

import { supabase } from "@/lib/supabase";
import { identifyRevenueCatUser, logoutRevenueCatUser, updateRevenueCatSubscriberAttributes } from "@/lib/revenuecat";
import { authService, onboardingService, notificationService } from "@/services";
import { syncService } from "@/services/syncService";
import { getDeviceTimezone } from "@/utils/timezone";
import AsyncStorage from "@react-native-async-storage/async-storage";

// Key for persisted Supabase session cache (used for fast startup)
const SESSION_CACHE_KEY = "shalem_supabase_session_v1";
import { pushTokenService } from "@/services/pushTokenService";
import { useUserStore } from "@/stores/userStore";
import { useSubscriptionStore } from "@/stores/subscriptionStore";
import { useReflectionStore } from "@/stores/reflectionStore";
import { denormalizeVoicePreference } from "@/services/onboardingService";

/**
 * Tear down every authenticated realtime subscription BEFORE the Supabase
 * session is invalidated. Otherwise an orphaned channel (subscription-status,
 * reflections) can fire its handler after sign-out and hit an edge function
 * with no auth → "Edge Function returned a non-2xx status code" (401).
 */
async function teardownRealtimeForLogout() {
  try {
    await useSubscriptionStore.getState().unsubscribeFromRealtimeUpdates();
  } catch (err) {
    console.warn("[useAuth] Failed to unsubscribe subscription realtime:", err);
  }
  try {
    useReflectionStore.getState().stopRealtime();
  } catch (err) {
    console.warn("[useAuth] Failed to stop reflection realtime:", err);
  }
}

export function useAuth() {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const setStoreUser = useUserStore((s) => s.setUser);
  const setOnboardingData = useUserStore((s) => s.setOnboardingData);
  const storeLogout = useUserStore((s) => s.logout);
  const completeOnboarding = useUserStore((s) => s.completeOnboarding);

  const lastTimezoneSyncedRef = useRef<string | null>(null);

  const seedFreshAuthUser = useCallback((authUser: User) => {
    // Clear derived flags first so a previous account cannot leak into the new session
    useUserStore.getState().setIsProfileSynced(false);
    useUserStore.getState().setHasCompletedFirstShare(false);

    setStoreUser({
      id: authUser.id,
      email: authUser.email ?? "",
      name: "",
      createdAt: new Date(authUser.created_at),
    });
  }, [setStoreUser]);

  const syncUserProfile = useCallback(
    async (userId: string, authUser: any) => {
      try {
        const profile = await authService.getProfile(userId);
        if (!profile) {
          const { authStatus, authMode } = useUserStore.getState();
          const inActiveAuthFlow = authStatus !== "idle" || authMode !== null;

          if (inActiveAuthFlow) {
            // Legitimate mid-signup window: the session exists the instant a
            // provider returns a token, but the profile row hasn't been written
            // yet (it's created later in the flow). Leave the session alone.
            console.warn("[useAuth] No profile yet during active auth flow; deferring", {
              userId,
              authStatus,
              authMode,
            });
            useUserStore.getState().setHasCompletedFirstShare(false);
            return;
          }

          // Orphaned / restored session with no profile — e.g. a signup that
          // never completed. Treating it as authenticated strands the user on
          // home with no data (and skips the paywall), and both routers trust
          // local flags rather than the DB. Sign out instead of falling back to
          // "safe defaults" so the app returns to a clean unauthenticated state.
          console.warn("[useAuth] Session has no profile and no auth flow in progress; signing out orphaned session", {
            userId,
          });
          try {
            await authService.signOut();
          } catch (signOutErr) {
            console.warn("[useAuth] Failed to sign out orphaned session:", signOutErr);
          }
          return;
        }

        console.log("[useAuth] Syncing profile for user:", userId);
        console.log("[useAuth] Database profile values:", {
          sharing_preference: profile.sharing_preference,
          voice_preference: profile.voice_preference,
          name: profile.name,
          timezone: profile.timezone,
        });

        // Sync profile data to store
        const voice = denormalizeVoicePreference(profile.voice_preference);

        // Get current store state to preserve onboarding data
        const currentOnboardingData = useUserStore.getState().onboardingData;
        console.log("[useAuth] Current store sharingPreference:", currentOnboardingData.sharingPreference);

        const localManualName = currentOnboardingData.name?.trim() || "";
        const profileName = profile.name?.trim() || "";
        // For an onboarded user the DB profile is the source of truth, so the
        // saved name wins — otherwise a stale, locally-persisted onboarding
        // name (onboardingData is persisted across sessions) can shadow it.
        // While onboarding is still in progress the local name wins, since the
        // profile row may not have been written yet.
        const preferredName = profile.onboarding_completed
          ? profileName || localManualName
          : localManualName || profileName;

        // Only use database values if they're not null/undefined
        // Otherwise preserve existing store values (from onboarding)
        const sharingPreference = profile.sharing_preference || currentOnboardingData.sharingPreference;
        console.log("[useAuth] Final sharingPreference to set:", sharingPreference);

        setStoreUser({
          id: userId,
          email: authUser.email ?? "",
          name: preferredName,
          createdAt: new Date(authUser.created_at),
          voicePreference: voice,
          sharingPreference: sharingPreference as
            | "speak"
            | "write"
            | undefined,
        });

        // Also sync to onboardingData so old components still work
        setOnboardingData({
          name: preferredName,
          voice: voice,
          sharingPreference: sharingPreference as
            | "speak"
            | "write"
            | undefined,
        });

        console.log("[useAuth] Profile sync complete. Updated onboardingData to:", {
          sharingPreference,
          voice,
        });

        const deviceTimezone = getDeviceTimezone();
        if (deviceTimezone && profile.timezone !== deviceTimezone) {
          if (lastTimezoneSyncedRef.current !== deviceTimezone) {
            console.log("[useAuth] Updating timezone", {
              previous: profile.timezone,
              next: deviceTimezone,
            });
            try {
              await authService.updateProfile(userId, { timezone: deviceTimezone });
              lastTimezoneSyncedRef.current = deviceTimezone;
            } catch (tzError) {
              console.warn("[useAuth] Failed to update timezone", tzError);
            }
          }
        }

        try {
          await updateRevenueCatSubscriberAttributes({
            email: authUser.email ?? undefined,
            name: preferredName || undefined,
          });
        } catch (rcAttrError) {
          console.warn("[useAuth] Failed to sync RevenueCat attributes", rcAttrError);
        }

        if (profile.onboarding_completed) {
          console.log("[useAuth] Profile sync: onboarding completed");
          completeOnboarding();
        }

        // Sync first share completion status
        if (profile.has_completed_first_share) {
          useUserStore.getState().setHasCompletedFirstShare(true);
        } else {
          // Fallback/Backfill: Check if user actually has shares but flag is false
          // (Handle pre-migration users)
          const { count } = await supabase
            .from("share_events")
            .select("*", { count: "exact", head: true })
            .eq("sharer_user_id", userId);

          if (count && count > 0) {
            console.log("[useAuth] Found previous shares, backfilling has_completed_first_share");
            useUserStore.getState().setHasCompletedFirstShare(true);

            // Backfill the DB flag
            await supabase
              .from("users")
              .update({ has_completed_first_share: true })
              .eq("id", userId);
          } else {
            // Explicitly set to false if profile says false and no shares found
            useUserStore.getState().setHasCompletedFirstShare(false);
          }
        }
      } catch (error) {
        console.warn("[useAuth] Profile sync failed:", error);
      } finally {
        useUserStore.getState().setIsProfileSynced(true);
      }
    },
    [setStoreUser, setOnboardingData, completeOnboarding],
  );

  const applySignedOutState = useCallback(async () => {
    // Stop authenticated realtime channels first (same reason as manual signOut).
    await teardownRealtimeForLogout();

    try {
      await AsyncStorage.removeItem(SESSION_CACHE_KEY);
    } catch (err) {
      console.warn("[useAuth] Failed to clear session cache:", err);
    }

    setSession(null);
    setUser(null);
    setIsLoading(false);
    storeLogout();

    // Keep behavior aligned with manual logout by clearing app caches.
    syncService.clearAllCaches().catch((err) => {
      console.warn("[useAuth] Failed to clear caches after forced logout:", err);
    });
  }, [storeLogout]);

  const isRemoteSessionInvalidError = useCallback((error: any): boolean => {
    const message = String(error?.message || "").toLowerCase();
    const code = String(error?.code || "").toLowerCase();
    const status = Number(error?.status || 0);

    if (status === 401 || status === 403) return true;
    if (code.includes("user_not_found") || code.includes("invalid_grant")) {
      return true;
    }
    return (
      message.includes("user not found") ||
      message.includes("invalid jwt") ||
      message.includes("jwt expired") ||
      message.includes("refresh token")
    );
  }, []);

  const validateRemoteAuthState = useCallback(
    // `isActive` lets the caller (the interval/AppState effect) abort this
    // in-flight validation if the component unmounts mid-await, so we don't
    // waste a network round-trip or — worse — call applySignedOutState() and
    // setState after unmount. Defaults to always-active for any other caller.
    async (isActive: () => boolean = () => true) => {
      try {
        const {
          data: { session: currentSession },
        } = await supabase.auth.getSession();

        if (!isActive()) return;
        if (!currentSession) {
          return;
        }

        const { data, error } = await supabase.auth.getUser();

        if (!isActive()) return;
        if (data?.user) {
          return;
        }

        if (error && isRemoteSessionInvalidError(error)) {
          console.warn(
            "[useAuth] Remote auth invalid (possibly deleted user). Forcing local logout.",
          );
          await applySignedOutState();
        }
      } catch (error) {
        // Network failures should not force logout.
        console.warn("[useAuth] Remote auth validation skipped:", error);
      }
    },
    [applySignedOutState, isRemoteSessionInvalidError],
  );

  // Prevent duplicate initialization in development (Strict Mode)
  const initializedRef = useRef(false);

  // Initialize and listen to auth changes
  useEffect(() => {
    // Prevent duplicate initialization (React Strict Mode in development)
    if (initializedRef.current) {
      console.log("[useAuth] Already initialized, skipping");
      return;
    }
    initializedRef.current = true;

    // Get initial session and sync onboarding status
    supabase.auth
      .getSession()
      .then(async ({ data: { session } }) => {
        console.log(
          `[useAuth] getSession completed. Session present: ${!!session}, User ID: ${session?.user?.id} ${Date.now()}`,
        );
        setSession(session);
        setUser(session?.user ?? null);

        if (session?.user) {
          seedFreshAuthUser(session.user);

          // Sync profile in background
          syncUserProfile(session.user.id, session.user);
        }

        setIsLoading(false);
      })
      .catch((err) => {
        console.error("[useAuth] getSession failed:", err);
        setIsLoading(false);
      });

    // Listen for auth changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, session) => {
      // Skip if not initialized yet
      if (!initializedRef.current) return;

      // Check if we should block auth state changes (during social auth checks)
      const shouldBlockPostAuthFlow = useUserStore.getState().shouldBlockPostAuthFlow;
      if (shouldBlockPostAuthFlow && _event === "SIGNED_IN") {
        console.log("[useAuth] Blocking auth state change due to social auth check in progress");
        return;
      }

      console.log("[useAuth] onAuthStateChange:", {
        event: _event,
        hasSession: !!session,
        userId: session?.user?.id,
      });

      setSession(session);
      setUser(session?.user ?? null);

      if (_event === "SIGNED_OUT") {
        await applySignedOutState();
        return;
      }

      if (session?.user) {
        seedFreshAuthUser(session.user);

        // Sync onboarding status and profile on auth state change (e.g., sign in)
        syncUserProfile(session.user.id, session.user);
      } else {
        let isMounted = true;

        const writeCache = async (s: Session | null) => {
          try {
            if (s) {
              await AsyncStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(s));
              console.log("[useAuth] Cached session for user:", s.user?.id);
            } else {
              await AsyncStorage.removeItem(SESSION_CACHE_KEY);
              console.log("[useAuth] Cleared cached session");
            }
          } catch (err) {
            console.warn("[useAuth] Failed to write session cache:", err);
          }
        };

        const restoreAndRefresh = async () => {
          // The cached-session read (AsyncStorage) and the authoritative
          // getSession() call are independent — getSession does not consume the
          // cached value — so kick both off together and await jointly to shave
          // a serial round-trip off cold startup. Ordering of *effects* is
          // preserved below: cached session is applied first (instant paint),
          // then the authoritative session overwrites it (cache-first wins).
          const [cachedRawResult, freshSessionResult] = await Promise.allSettled([
            AsyncStorage.getItem(SESSION_CACHE_KEY),
            supabase.auth.getSession(),
          ]);

          // 1) Apply cached session for instant startup (if present)
          try {
            const raw =
              cachedRawResult.status === "fulfilled" ? cachedRawResult.value : null;
            if (raw) {
              const cachedSession = JSON.parse(raw) as Session;
              if (isMounted) {
                setSession(cachedSession);
                setUser((cachedSession as any)?.user ?? null);
                setIsLoading(false);

                if ((cachedSession as any)?.user) {
                  const u = (cachedSession as any).user as User;
                  seedFreshAuthUser(u);

                  // Sync profile in background
                  syncUserProfile(u.id, u);
                }
              }
            } else if (cachedRawResult.status === "rejected") {
              console.warn(
                "[useAuth] Failed to restore session cache:",
                cachedRawResult.reason,
              );
            }
          } catch (err) {
            console.warn("[useAuth] Failed to restore session cache:", err);
          }

          // 2) Apply authoritative session from Supabase and update cache
          try {
            if (freshSessionResult.status === "rejected") {
              throw freshSessionResult.reason;
            }
            const {
              data: { session: fresh },
            } = freshSessionResult.value;
            if (!isMounted) return;

            setSession(fresh);
            setUser(fresh?.user ?? null);
            // Persist authoritative session
            await writeCache(fresh ?? null);

            if (fresh?.user) {
              setStoreUser({
                id: fresh.user.id,
                email: fresh.user.email ?? "",
                name: "",
                createdAt: new Date(fresh.user.created_at),
              });

              // Fetch user profile to sync onboarding completion status
              syncUserProfile(fresh.user.id, fresh.user);
            }

            setIsLoading(false);
          } catch (err) {
            console.error("[useAuth] getSession failed:", err);
            // If we previously restored cache we already setLoading(false)
            setIsLoading((prev) => prev && false);
          }
        };

        restoreAndRefresh();
      }
    });

    return () => subscription.unsubscribe();
  }, [setStoreUser, storeLogout, completeOnboarding, syncUserProfile, applySignedOutState]);

  // Validate that the authenticated user still exists server-side.
  // This catches remote account deletion from Supabase dashboard and logs out locally.
  useEffect(() => {
    let isMounted = true;

    const validateIfMounted = async () => {
      if (!isMounted) return;
      // Pass the mounted flag so validation aborts after any await if the
      // component unmounts mid-flight (prevents post-unmount setState / logout).
      await validateRemoteAuthState(() => isMounted);
    };

    const appStateSubscription = AppState.addEventListener(
      "change",
      (nextState) => {
        if (nextState === "active") {
          void validateIfMounted();
        }
      },
    );

    const intervalId = setInterval(() => {
      void validateIfMounted();
    }, 30000);

    // Run once after mount as well.
    void validateIfMounted();

    return () => {
      isMounted = false;
      appStateSubscription.remove();
      clearInterval(intervalId);
    };
  }, [validateRemoteAuthState]);

  // Sign in
  const signIn = useCallback(async (email: string, password: string) => {
    setIsLoading(true);
    try {
      const result = await authService.signIn({ email, password });
      return result;
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Sign up
  const signUp = useCallback(
    async (email: string, password: string, name?: string) => {
      setIsLoading(true);
      try {
        const result = await authService.signUp({ email, password, name });
        return result;
      } finally {
        setIsLoading(false);
      }
    },
    [],
  );

  // Sign out
  const signOut = useCallback(async () => {
    // Remove cached session (best-effort)
    try {
      await AsyncStorage.removeItem(SESSION_CACHE_KEY);
    } catch (err) {
      console.warn("[useAuth] Failed to remove session cache:", err);
    }
    setIsLoading(true);
    try {
      // Stop authenticated realtime channels BEFORE invalidating the session
      // so none of their handlers fire a post-logout edge-function call (401).
      await teardownRealtimeForLogout();

      // Clear push token before signing out (security: don't leave stale tokens)
      if (user?.id) {
        await pushTokenService.clear(user.id).catch(console.error);
      }

      // Remove any locally scheduled notifications
      await notificationService.clearAllLocalNotifications().catch(console.error);
      // authService.signOut() handles clearing all caches via syncService
      await authService.signOut();
      storeLogout();
    } finally {
      setIsLoading(false);
    }
  }, [storeLogout, user?.id]);

  // Reset password (send email)
  const resetPassword = useCallback(async (email: string) => {
    setIsLoading(true);
    try {
      await authService.resetPassword(email);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Update password
  const updatePassword = useCallback(async (newPassword: string) => {
    setIsLoading(true);
    try {
      await authService.updatePassword(newPassword);
    } finally {
      setIsLoading(false);
    }
  }, []);

  return {
    session,
    user,
    isLoading,
    isAuthenticated: !!session,
    signIn,
    signUp,
    signOut,
    resetPassword,
    updatePassword,
  };
}