/**
 * usePostAuthFlow Hook
 * 
 * Manages the post-authentication flow state machine.
 * Prevents navigation flicker by running all async checks BEFORE navigating.
 * 
 * State Machine Flow:
 * 1. authStatus: "idle" → "authenticating" → "authenticated"
 * 2. postAuthCheckStatus: "idle" → "checking" → "completed"
 * 3. finalDestination: null → "/some/route"
 * 
 * Only when ALL conditions are met:
 *   - authStatus === "authenticated"
 *   - postAuthCheckStatus === "completed"
 *   - finalDestination !== null
 * → Navigation is triggered
 */

import { useEffect, useRef } from "react";
import { router } from "expo-router";
import { useUserStore } from "@/stores/userStore";
import { useSubscriptionStore, selectHasActiveSubscription } from "@/stores/subscriptionStore";
import {
    computeAppState,
    getTargetRoute,
    TOTAL_ONBOARDING_STEPS,
    type UserProfile
} from "@/lib/appState";
import type { Session } from "@supabase/supabase-js";



/**
 * Hook to manage post-authentication flow
 * Call this in login/signup screens after authentication succeeds
 */
export function usePostAuthFlow() {
    const authStatus = useUserStore((s) => s.authStatus);
    const postAuthCheckStatus = useUserStore((s) => s.postAuthCheckStatus);
    const finalDestination = useUserStore((s) => s.finalDestination);
    const shouldBlockPostAuthFlow = useUserStore((s) => s.shouldBlockPostAuthFlow);
    const isAuthenticated = useUserStore((s) => s.isAuthenticated);
    const user = useUserStore((s) => s.user);

    const setAuthStatus = useUserStore((s) => s.setAuthStatus);
    const setPostAuthCheckStatus = useUserStore((s) => s.setPostAuthCheckStatus);
    const setFinalDestination = useUserStore((s) => s.setFinalDestination);
    const resetAuthFlow = useUserStore((s) => s.resetAuthFlow);

    const hasRunChecks = useRef(false);

    // Step 1: Run post-auth checks when authenticated
    useEffect(() => {
        // Only run once when user becomes authenticated and not blocked
        if (
            !isAuthenticated ||
            !user?.id ||
            authStatus !== "authenticated" ||
            postAuthCheckStatus !== "idle" ||
            hasRunChecks.current ||
            shouldBlockPostAuthFlow // <-- Check the blocking flag
        ) {
            return;
        }

        hasRunChecks.current = true;

        const runPostAuthChecks = async () => {
            console.log("[usePostAuthFlow] Starting post-auth checks...");
            setPostAuthCheckStatus("checking");

            try {
                const MAX_WAIT_MS = 2000;
                const START_TIME = Date.now();

                console.log("[usePostAuthFlow] Waiting for background syncs...");

                // Wait for Profile Sync and Subscription Refresh if needed
                while (Date.now() - START_TIME < MAX_WAIT_MS) {
                    const freshUserState = useUserStore.getState();
                    const freshSubscriptionState = useSubscriptionStore.getState();

                    // Condition 1: Profile must be synced (from useAuth)
                    const isProfileSynced = freshUserState.isProfileSynced;

                    // Condition 2: If we think we are onboarded, subscription MUST be refreshed
                    // Note: If onboarding is NOT completed, we don't need to wait for subscription
                    const isSubRefreshed = !freshUserState.hasCompletedOnboarding || freshSubscriptionState.isRefreshed;

                    if (isProfileSynced && isSubRefreshed) {
                        console.log("[usePostAuthFlow] All truths known. Sync time:", Date.now() - START_TIME, "ms");
                        break;
                    }

                    // Poll every 100ms
                    await new Promise((resolve) => setTimeout(resolve, 100));
                }

                // Get FINAL fresh state from stores
                const userState = useUserStore.getState();
                const subscriptionState = useSubscriptionStore.getState();

                const hasActiveSubscription = selectHasActiveSubscription(subscriptionState);
                const hasCompletedOnboarding = userState.hasCompletedOnboarding;
                const onboardingStep = userState.onboardingStep;

                // Use the official logic from lib/appState to compute the target
                const profile = {
                    onboarding_completed: hasCompletedOnboarding,
                    onboarding_step: onboardingStep,
                } as unknown as UserProfile;

                // Mock a context for computeAppState
                const appState = computeAppState({
                    isLoading: false,
                    session: { user: { id: user?.id } } as Session,
                    profile,
                    hasActiveSubscription,
                });

                const destination = getTargetRoute(appState, {
                    onboardingStep,
                    hasCompletedFirstShare: userState.hasCompletedFirstShare,
                    subscriptionStatus: subscriptionState.backendStatus?.isValid ? "active" : "none",
                });

                console.log("[usePostAuthFlow] Post-auth checks completed:", {
                    appState,
                    destination,
                    onboardingStep,
                    hasCompletedOnboarding,
                    hasActiveSubscription
                });

                setFinalDestination(destination || "/(main)");
                setPostAuthCheckStatus("completed");
            } catch (error) {
                console.error("[usePostAuthFlow] Error during post-auth checks:", error);
                // Fallback: navigate to main on error
                setFinalDestination("/(main)");
                setPostAuthCheckStatus("completed");
            }
        };

        runPostAuthChecks();
    }, [
        isAuthenticated,
        user?.id,
        authStatus,
        postAuthCheckStatus,
        setPostAuthCheckStatus,
        setFinalDestination,
    ]);

    // Step 2: Navigate when all conditions are met
    useEffect(() => {
        if (
            authStatus === "authenticated" &&
            postAuthCheckStatus === "completed" &&
            finalDestination
        ) {
            console.log(
                "[usePostAuthFlow] All checks complete. Navigating to:",
                finalDestination
            );

            // Small delay to ensure UI is ready
            setTimeout(() => {
                router.replace(finalDestination as any);
                // Reset flow after navigation
                setTimeout(() => {
                    resetAuthFlow();
                    hasRunChecks.current = false;
                }, 500);
            }, 100);
        }
    }, [authStatus, postAuthCheckStatus, finalDestination, resetAuthFlow]);

    // Return loading state for UI
    const isCheckingAuth =
        authStatus === "authenticating" || postAuthCheckStatus === "checking";

    return {
        isCheckingAuth,
        authStatus,
        postAuthCheckStatus,
        finalDestination,
    };
}

/**
 * Helper function to start the auth flow
 * Call this immediately after successful login/signup
 */
export function startAuthFlow() {
    const { setAuthStatus, setPostAuthCheckStatus } = useUserStore.getState();
    setAuthStatus("authenticating");
    setPostAuthCheckStatus("idle");
}

/**
 * Helper function to mark authentication as complete
 * Call this after the auth provider confirms the session
 */
export function completeAuthentication() {
    const { setAuthStatus } = useUserStore.getState();
    setAuthStatus("authenticated");
}
