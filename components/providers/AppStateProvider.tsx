import {
  useEffect,
  useState,
  useRef,
  createContext,
  useContext,
  memo,
} from "react";
import BootSplash from "react-native-bootsplash";
import { useRouter, useSegments, useRootNavigationState, Href, usePathname } from "expo-router";
import { useAuthContext } from "./AuthProvider";
import { GLOBAL_LOADING_TIMEOUT_MS, PAYWALL_GRACE_MS } from "@/constants/timeouts";
import {
  useSubscriptionStore,
  selectHasActiveSubscription,
} from "@/stores/subscriptionStore";
import { useNotificationToken } from "@/hooks/useNotificationToken";
import { useActivityTracking } from "@/hooks/useActivityTracking";
import { useNotificationNavigation } from "@/hooks/useNotificationNavigation";
import { useUserStore } from "@/stores/userStore";
import { syncService } from "@/services/syncService";
import {
  AppState,
  computeAppState,
  getTargetRoute,
  isRouteAllowed,
  ONBOARDING_STEP_ROUTES,
  getStepFromRoute,
  UserProfile, // Add this export if not already exported, or just import it
} from "@/lib/appState";
import * as Linking from "expo-linking";

interface AppStateContextValue {
  appState: AppState;
  isNavigationReady: boolean;
}

const AppStateContext = createContext<AppStateContextValue>({
  appState: "LOADING",
  isNavigationReady: false,
});

export function useAppState() {
  return useContext(AppStateContext);
}

interface AppStateProviderProps {
  children: React.ReactNode;
  onReady?: () => void;
}

export const AppStateProvider = memo(function AppStateProvider({
  children,
  onReady,
}: AppStateProviderProps) {
  const { isLoading: isAuthLoading, session, user } = useAuthContext();
  // console.log(
  //   `[Perf] AppStateProvider render. isAuthLoading=${isAuthLoading} session=${!!session} ${Date.now()}`,
  // );
  // Use stable selectors for each piece of state
  const hasActiveSubscription = useSubscriptionStore(
    selectHasActiveSubscription,
  );
  const isSubscriptionHydrated = useSubscriptionStore((s) => s._hasHydrated);
  const isRefreshed = useSubscriptionStore((s) => s.isRefreshed);
  const isBackendRefreshed = useSubscriptionStore((s) => s.isBackendRefreshed);
  const backendStatus = useSubscriptionStore((s) => s.backendStatus);
  const hasCompletedOnboarding = useUserStore((s) => s.hasCompletedOnboarding);
  const onboardingStep = useUserStore((s) => s.onboardingStep) as number;
  const hasCompletedFirstShare = useUserStore((s) => s.hasCompletedFirstShare);
  const isFirstShareFlow = useUserStore((s) => s.onboardingData.isFirstShareFlow);
  const isUserStoreHydrated = useUserStore((s) => s._hasHydrated);
  const isProfileSynced = useUserStore((s) => s.isProfileSynced);
  // Post-auth navigation guard: if a post-auth final destination exists, we are about to navigate
  // from the auth flow (usePostAuthFlow). Skip our aggressive early redirect to avoid double navigation.
  const finalDestination = useUserStore((s) => s.finalDestination);

  // Auth Flow State Machine (barrier synchronization)
  const authStatus = useUserStore((s) => s.authStatus);
  const postAuthCheckStatus = useUserStore((s) => s.postAuthCheckStatus);
  const isAuthFlowInProgress =
    authStatus !== "idle" && postAuthCheckStatus !== "completed";

  const segments = useSegments();
  const pathname = usePathname();
  const router = useRouter();
  const navigationState = useRootNavigationState();

  // Track if we've detected a TrackPlayer URL
  const [isTrackPlayerUrl, setIsTrackPlayerUrl] = useState(false);

  const [isNavigationReady, setIsNavigationReady] = useState(false);
  const lastRedirectTarget = useRef<string | null>(null);
  // Always-fresh copy of the current path so deferred callbacks (e.g. the
  // post-logout rescue) can read where we actually are, not a stale closure.
  const currentPathRef = useRef<string>("/");
  currentPathRef.current =
    (segments as string[]).length === 0 ? "/" : "/" + segments.join("/");
  const navigationFromPaywallRef = useRef(false);
  const navigationFromPaywallTimeRef = useRef(0);
  const [subscriptionFetchTimedOut, setSubscriptionFetchTimedOut] =
    useState(false);
  const [isRedirecting, setIsRedirecting] = useState(false); // Track if we just called router.replace()
  const redirectingTimeoutRef = useRef<number | null>(null);
  const [authFlowGracePeriodActive, setAuthFlowGracePeriodActive] = useState(false); // Track if we're in grace period after auth flow navigation

  // Prevent duplicate onReady calls
  const onReadyCalledRef = useRef(false);
  const bootSplashHiddenRef = useRef(false);

  // Compute app state
  // We must wait for stores to be hydrated to avoid false states
  // customerInfo is already selected above via useSubscriptionStore

  // Wait for subscription data on fresh login
  // If authenticated, hydrated, but invalid/expired/missing subscription = verify with RevenueCat first
  // Unless we timed out waiting (fallback to cached state)
  // OPTIMIZATION: Skip subscription fetch for unauthenticated users and onboarding users
  const isLikelyPayingUser = hasCompletedOnboarding || hasCompletedFirstShare;
  const waitingForInitialSubscriptionFetch =
    !!session &&
    isLikelyPayingUser && // Only wait for paying users
    isSubscriptionHydrated &&
    !isAuthLoading &&
    !subscriptionFetchTimedOut &&
    // Wait if we don't have an active subscription locally AND haven't refreshed yet
    !hasActiveSubscription &&
    !isBackendRefreshed &&
    !isRefreshed;

  // OPTIMIZATION: Skip subscription checks for unauthenticated users
  // This prevents RevenueCat initialization delays for new/returning users
  // For onboarding users: only wait for user store hydration (no subscription checks)
  // For paying users: wait for full subscription hydration and optional refresh
  // BARRIER: Also wait if an explicit manual auth flow is in progress (Login/Signup)
  const isLoading =
    isAuthLoading ||
    isAuthFlowInProgress ||
    (!!session &&
      (!isUserStoreHydrated || // Always wait for user store
        !isProfileSynced || // Wait for profile sync from Supabase
        (isLikelyPayingUser && !isSubscriptionHydrated) || // Only wait for sub if paying user
        (isLikelyPayingUser && waitingForInitialSubscriptionFetch))); // Only wait for refresh if paying user

  // Safety timeout for the entire loading state - if we're still loading after the configured timeout,
  // we force ready to avoid being stuck at splash. Use `GLOBAL_LOADING_TIMEOUT_MS` for easier tweaking
  // and testing across environments.
  const [globalLoadingTimedOut, setGlobalLoadingTimedOut] = useState(false);
  useEffect(() => {
    if (isLoading) {
      const timer = setTimeout(() => {
        console.warn(
          "[AppStateProvider] CRITICAL: Global loading timeout reached! Forcing ready state.",
        );
        setGlobalLoadingTimedOut(true);
      }, GLOBAL_LOADING_TIMEOUT_MS);
      return () => clearTimeout(timer);
    }
  }, [isLoading, GLOBAL_LOADING_TIMEOUT_MS]);

  const finalIsLoading = isLoading && !globalLoadingTimedOut;

  const shouldTrackActivity = Boolean(
    session &&
      user?.id &&
      isUserStoreHydrated &&
      isProfileSynced &&
      !finalIsLoading &&
      isNavigationReady,
  );

  // Track when manual auth flow completes for grace period
  // This prevents double-redirects when usePostAuthFlow navigates and then resets the auth state


  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (redirectingTimeoutRef.current) clearTimeout(redirectingTimeoutRef.current);
    };
  }, []);

  // Manage push notification token lifecycle
  // Wait until app is fully ready (splash screen hidden) to avoid permission prompt over splash
  useNotificationToken({
    userId: user?.id ?? null,
    isAuthenticated: !!session,
    isReady: !isLoading && isNavigationReady,
  });

  useActivityTracking({ userId: user?.id ?? null, enabled: shouldTrackActivity });

  // Handle TrackPlayer notification clicks - intercept and block them
  useEffect(() => {
    const NOTIFICATION_URL = "neshama://notification.click";

    // Check if the app was opened via TrackPlayer notification
    Linking.getInitialURL()
      .then((initialUrl) => {
        if (initialUrl?.toLowerCase().startsWith(NOTIFICATION_URL)) {
          console.log("[AppStateProvider] App opened via notification - blocking URL");
          setIsTrackPlayerUrl(true);
          // Clear the flag after a short delay
          setTimeout(() => setIsTrackPlayerUrl(false), 2000);
          return;
        }
      })
      .catch(() => undefined);

    // Intercept any subsequent notification URLs
    const subscription = Linking.addEventListener("url", (event) => {
      if (event.url?.toLowerCase().startsWith(NOTIFICATION_URL)) {
        console.log("[AppStateProvider] Notification clicked - blocking URL:", event.url);
        setIsTrackPlayerUrl(true);
        // Clear the flag after a short delay
        setTimeout(() => setIsTrackPlayerUrl(false), 2000);
        return;
      }
    });

    return () => {
      subscription.remove();
    };
  }, []);

  const appState = computeAppState({
    isLoading,
    session,
    profile: user?.id ? {
      onboarding_completed: hasCompletedOnboarding,
      onboarding_step: onboardingStep,
    } as UserProfile : null,
    hasActiveSubscription,
  });

  // CRITICAL: Force fresh subscription check on app start (but only for likely paying users)
  // For onboarding/new users, skip fresh check to speed up startup
  // Don't rely on cached data - always verify with RevenueCat API for authenticated users past onboarding
  useEffect(() => {
    const isLikelyPayingUser = hasCompletedOnboarding || hasCompletedFirstShare;
    if (
      session &&
      isSubscriptionHydrated &&
      !isRefreshed &&
      !subscriptionFetchTimedOut &&
      isLikelyPayingUser
    ) {
      console.log(
        "[AppStateProvider] Forcing fresh subscription check from RevenueCat API...",
      );
      // This will trigger SubscriptionProvider to fetch fresh data
      // We wait for isRefreshed to become true before proceeding
    }
  }, [
    session,
    isSubscriptionHydrated,
    isRefreshed,
    subscriptionFetchTimedOut,
    hasCompletedOnboarding,
    hasCompletedFirstShare,
  ]);

  // Safety timeout for subscription fetch - increased to 5s for slow networks
  useEffect(() => {
    if (waitingForInitialSubscriptionFetch) {
      const timeout = setTimeout(() => {
        console.warn(
          "[AppStateProvider] Subscription fetch timed out after 5s, proceeding with cached data",
        );
        setSubscriptionFetchTimedOut(true);
      }, 5000); // Increased from 3000ms

      return () => clearTimeout(timeout);
    }
  }, [waitingForInitialSubscriptionFetch]);

  // Reset timeout status when session or refresh status updates successfully
  useEffect(() => {
    setSubscriptionFetchTimedOut(false);
  }, [session, isRefreshed]);

  // Handle notification navigation (Redirect to practice/reflection when notification tapped)
  // We only enable this when app is fully ready and user is authenticated
  useNotificationNavigation(appState, !!isNavigationReady);

  useEffect(() => {
    if (navigationState?.key) {
      console.log(`[Perf] Navigation ready ${Date.now()}`);
      setIsNavigationReady(true);
    }
  }, [navigationState?.key]);

  useEffect(() => {
    const isReady = !finalIsLoading && isNavigationReady && !isRedirecting;

    // Log state changes to help debug hangs on specific devices
    console.log(`[AppStateProvider] Check Ready: 
      finalIsLoading=${finalIsLoading} 
      (isAuthLoading=${isAuthLoading}, 
       isUserHydrated=${isUserStoreHydrated}, 
       isLikelyPayingUser=${isLikelyPayingUser},
       isSubHydrated=${isSubscriptionHydrated} (${isLikelyPayingUser ? "BLOCKING" : "skipped"}),
       waitingForSubFetch=${waitingForInitialSubscriptionFetch} (${isLikelyPayingUser ? "BLOCKING" : "skipped"}))
      isNavigationReady=${isNavigationReady}
      isRedirecting=${isRedirecting}
      isAuthFlowInProgress=${isAuthFlowInProgress}
      globalTimeout=${globalLoadingTimedOut}`);

    if (isReady) {
      if (!onReadyCalledRef.current) {
        onReadyCalledRef.current = true;
        console.log(`[AppStateProvider] Signal onReady! ${Date.now()}`);
        onReady?.();
      }

      // Hide BootSplash once auth is resolved, route is set, and redirect has completed
      if (!bootSplashHiddenRef.current) {
        bootSplashHiddenRef.current = true;
        console.log(
          `[AppStateProvider] Hiding BootSplash - auth resolved + routing complete ${Date.now()}`,
        );
        BootSplash.hide({ fade: true }).catch((err) => {
          console.warn("[AppStateProvider] BootSplash.hide failed:", err);
        });
      }
    }
  }, [finalIsLoading, isNavigationReady, onReady, isRedirecting]);

  // Clear redirect target when we've arrived at destination
  useEffect(() => {
    const currentPath =
      (segments as string[]).length === 0 ? "/" : "/" + segments.join("/");
    if (
      lastRedirectTarget.current &&
      currentPath.startsWith(lastRedirectTarget.current)
    ) {
      lastRedirectTarget.current = null;

      // Add delay (300ms) to ensure new route has fully rendered before clearing redirect state
      if (redirectingTimeoutRef.current) clearTimeout(redirectingTimeoutRef.current);
      redirectingTimeoutRef.current = setTimeout(() => {
        setIsRedirecting(false); // Route transition completed + rendered
        redirectingTimeoutRef.current = null;
      }, 300);
    }
  }, [segments]);

  // FAILSAFE: never let isRedirecting stay stuck. If a router.replace() never
  // lands (navigation aborted, target route errored, deep-link race, etc.) the
  // normal "arrived at destination" effect can't fire and isReady would stay
  // false indefinitely — the exact mechanism behind the stuck dark screen.
  // After a generous window, force-clear so the app can recover on its own.
  useEffect(() => {
    if (!isRedirecting) return;
    const failsafe = setTimeout(() => {
      console.warn(
        "[AppStateProvider] Failsafe: clearing stuck isRedirecting after timeout",
      );
      lastRedirectTarget.current = null;
      setIsRedirecting(false);
    }, 5000);
    return () => clearTimeout(failsafe);
  }, [isRedirecting]);

  // Track when manual auth flow completes and start grace period
  // Grace period prevents AppStateProvider from redirecting during the auth navigation
  useEffect(() => {
    if (authStatus === "idle" && postAuthCheckStatus === "idle" && session) {
      // Auth flow just reset - we just navigated, so start grace period
      // Set the flag to true
      setAuthFlowGracePeriodActive(true);
      console.log("[AppStateProvider] Auth flow completed, starting 1200ms grace period");

      // Clear the flag after grace period expires
      const timer = setTimeout(() => {
        setAuthFlowGracePeriodActive(false);
        console.log("[AppStateProvider] Auth flow grace period expired");
      }, 1200);

      return () => clearTimeout(timer);
    }
  }, [authStatus, postAuthCheckStatus, session]);

  // Track navigation from paywall to allow grace period for subscription status update
  useEffect(() => {
    const currentSegment = segments[0];

    // If user navigated to main from paywall, mark the transition
    if (
      currentSegment === "(main)" &&
      navigationFromPaywallRef.current === false
    ) {
      console.log(
        "[AppStateProvider] User navigated to main from paywall, starting grace period",
      );
      navigationFromPaywallRef.current = true;
      navigationFromPaywallTimeRef.current = Date.now();

      // Grace period: allow configured time for subscription status to update before enforcing redirects
      // This gives time for: refresh call + store update + AsyncStorage persist
      const graceTimer = setTimeout(() => {
        navigationFromPaywallRef.current = false;
        console.log(
          `[AppStateProvider] Grace period expired (${PAYWALL_GRACE_MS}ms), resume normal redirect enforcement`,
        );
      }, PAYWALL_GRACE_MS);

      return () => clearTimeout(graceTimer);
    }
  }, [segments]);

  // AGGRESSIVE EARLY REDIRECT: Immediately redirect away from "/" if user is NOT unauthenticated
  // This prevents "/" (welcome screen) from ever rendering for authenticated/onboarding users
  useEffect(() => {
    if (!isNavigationReady || appState === "LOADING" || isAuthFlowInProgress) return;

    const currentPath =
      (segments as string[]).length === 0 ? "/" : "/" + segments.join("/");

    // If we're at "/" but shouldn't be (user is not unauthenticated), redirect IMMEDIATELY
    // FIX: Also redirect unauthenticated users away from "/" to their target welcome screen
    if (currentPath === "/") {
      // If the post-auth flow has already set a final destination, skip our early redirect to avoid
      // issuing a second router.replace() which causes double navigation (e.g., double paywall redirect).
      // TRACKPLAYER: Skip redirects if this is a TrackPlayer notification URL
      if (finalDestination || isTrackPlayerUrl) {
        if (isTrackPlayerUrl) {
          console.log("[AppStateProvider] Skipping early redirect because TrackPlayer URL detected");
        } else {
          console.log(
            "[AppStateProvider] Skipping early redirect because post-auth finalDestination exists:",
            finalDestination,
          );
        }
        return;
      }

      console.log(`[AppStateProvider] EARLY REDIRECT: User at / and appState=${appState}, targetRoute should be ${getTargetRoute(appState, {
        onboardingStep,
        subscriptionStatus: backendStatus?.status ?? "none",
        hasCompletedFirstShare,
      })}`);
      const targetRoute = getTargetRoute(appState, {
        onboardingStep,
        subscriptionStatus: backendStatus?.status ?? "none",
        hasCompletedFirstShare,
      });

      if (targetRoute && targetRoute !== "/" && !isRedirecting) {
        console.log(`[AppStateProvider] Executing EARLY REDIRECT to ${targetRoute}`);
        // CRITICAL: record the redirect target. The "arrived at destination"
        // effect only clears isRedirecting when lastRedirectTarget.current is
        // set and the path matches it. Previously this path set isRedirecting
        // WITHOUT setting lastRedirectTarget, so isRedirecting could never be
        // cleared — isReady stayed false forever and the user was stranded on
        // the blank "/" screen (the reported "stuck dark screen, must restart").
        lastRedirectTarget.current = targetRoute;
        setIsRedirecting(true);
        router.replace(targetRoute as Href);
      }
    }
  }, [appState, segments, isNavigationReady, isTrackPlayerUrl]);

  useEffect(() => {
    // BARRIER: Also don't redirect if a manual auth flow is in progress
    // GRACE PERIOD: Skip redirects while in auth flow grace period to prevent double-redirects
    // TRACKPLAYER: Skip redirects if this is a TrackPlayer notification URL
    if (!isNavigationReady || appState === "LOADING" || isAuthFlowInProgress || authFlowGracePeriodActive || isTrackPlayerUrl) return;

    // If post-auth flow has a pending final destination, skip redirects so we don't race it
    if (finalDestination) {
      console.log(
        "[AppStateProvider] Skipping redirect because post-auth finalDestination exists:",
        finalDestination,
      );
      return;
    }

    // Build current path from segments
    const currentSegment = segments[0];
    // Normalize path: /index and / are both the welcome screen
    let currentPath =
      (segments as string[]).length === 0 ? "/" : "/" + segments.join("/");
    if (currentPath === "/index") {
      currentPath = "/";
    }

    // Grace period: if user just navigated from paywall to main, give subscription status time to update
    // Don't redirect them back during this window
    if (navigationFromPaywallRef.current && currentSegment === "(main)") {
      const timeSinceNavigation =
        Date.now() - navigationFromPaywallTimeRef.current;
      if (timeSinceNavigation < PAYWALL_GRACE_MS) {
        console.log(
          `[AppStateProvider] Grace period active (${timeSinceNavigation}ms/${PAYWALL_GRACE_MS}ms), state=${appState}, skipping redirect`,
        );
        return;
      }
    }

    // Check if current route is allowed for this state
    const routeAllowed = isRouteAllowed(appState, currentPath);

    if (routeAllowed) {
      // Route is allowed - DO NOT redirect to default target route
      // This allows deep links and notification navigations to persist

      // Special case: check if we need to redirect to correct onboarding step
      if (appState === "ONBOARDING" && currentSegment === "(onboarding)") {
        const currentStep = getStepFromRoute(currentPath);
        if (
          currentStep > 0 &&
          onboardingStep > 0 &&
          currentStep !== onboardingStep
        ) {
          const targetRoute = ONBOARDING_STEP_ROUTES[onboardingStep];
          if (targetRoute && lastRedirectTarget.current !== targetRoute) {
            lastRedirectTarget.current = targetRoute;
            setIsRedirecting(true);
            router.replace(targetRoute as Href);
          }
        }
      }
      return;
    }

    // Allow authenticated users without first share to access notifications screen
    // This handles both first-share flow and users with subscriptions who haven't completed first share
    if (
      appState === "AUTHENTICATED" &&
      !hasCompletedFirstShare &&
      currentPath.startsWith("/(onboarding)/notifications")
    ) {
      console.log(
        "[AppStateProvider] Allowing notifications screen for authenticated user without first share",
      );
      return;
    }

    // Route NOT allowed - redirect to default target for this state
    // TRACKPLAYER: Skip redirects if this is a TrackPlayer notification URL
    if (isTrackPlayerUrl) {
      console.log("[AppStateProvider] Skipping route protection redirect because TrackPlayer URL detected");
      return;
    }

    const targetRoute = getTargetRoute(appState, {
      onboardingStep,
      subscriptionStatus: backendStatus?.status ?? "none",
      hasCompletedFirstShare,
    });

    if (targetRoute) {
      // Check if we are already at the target (handling normalizations)
      const isAtTarget =
        currentPath === targetRoute ||
        (targetRoute === "/" && currentPath === "/index") ||
        currentPath.startsWith(targetRoute + "/"); // Handle nested routes if target is a group root? No, target is usually specific.

      // Official pattern: simply redirect if we're not where we should be
      if (!isAtTarget) {
        console.log(
          `[AppStateProvider] State: ${appState}, redirecting from ${currentPath} to ${targetRoute}`,
        );
        setIsRedirecting(true);
        router.replace(targetRoute as Href);
      }
    }
  }, [
    appState,
    segments,
    isNavigationReady,
    onboardingStep,
    router,
    backendStatus,
    hasCompletedFirstShare,
    isFirstShareFlow,
    authFlowGracePeriodActive,
    // Added to ensure we re-check when post-auth flow sets finalDestination or when
    // auth flow progress changes so we don't race post-auth navigation.
    finalDestination,
    isAuthFlowInProgress,
    isTrackPlayerUrl,
  ]);
  // Track previous app state for detecting logout
  const prevAppStateRef = useRef<AppState>(appState);
  // The userId we've already kicked a background sync for. Gates the sync to
  // ONCE per authenticated session: this effect's deps include object values
  // (backendStatus) and flags that churn during/after login and on every
  // subscription realtime refresh, so without this guard syncAll re-fired on
  // every render — the runaway "starting background sync" loop. Reset on logout
  // so a fresh login (or account switch) syncs again.
  const lastSyncedUserIdRef = useRef<string | null>(null);

  // Sync data on authentication, clear on logout
  useEffect(() => {
    // Ignore transient LOADING blips. signOut() flips isLoading true→false
    // around its async teardown, so appState passes AUTHENTICATED→LOADING→
    // UNAUTHENTICATED. If we updated prevState on the LOADING frame, the logout
    // transition (AUTHENTICATED→UNAUTHENTICATED) would never be detected here.
    if (appState === "LOADING") return;

    const prevState = prevAppStateRef.current;
    prevAppStateRef.current = appState;

    // User became authenticated - trigger background sync ONCE per session.
    // Gated on lastSyncedUserIdRef rather than just `appState === AUTHENTICATED`
    // so dependency churn (a new backendStatus object from a realtime refresh,
    // isLoading flicker flipping appState AUTHENTICATED↔LOADING, etc.) can't
    // re-fire syncAll on every render. A genuine account switch still re-syncs
    // because the userId differs; logout resets the ref below.
    if (
      appState === "AUTHENTICATED" &&
      user?.id &&
      lastSyncedUserIdRef.current !== user.id
    ) {
      lastSyncedUserIdRef.current = user.id;
      console.log(
        "[AppStateProvider] User authenticated, starting background sync",
      );
      syncService.syncAll(user.id).catch((err) => {
        console.error("[AppStateProvider] Background sync failed:", err);
      });
    }

    // User logged out - clear all caches and guarantee the redirect home.
    if (prevState === "AUTHENTICATED" && appState === "UNAUTHENTICATED") {
      console.log("[AppStateProvider] User logged out, clearing caches");
      // Allow the next login (or a different account) to sync again.
      lastSyncedUserIdRef.current = null;
      syncService.clearAllCaches().catch((err) => {
        console.error("[AppStateProvider] Cache clear failed:", err);
      });

      // Post-logout RESCUE redirect. The reactive route-protection effect is
      // the primary driver and handles this in the common case; we must NOT
      // redirect again when it works or the user sees journey navigate twice.
      // But that effect's router.replace() can occasionally be dropped while
      // the authenticated stack tears down, stranding the user until they tap.
      // So we wait briefly for the primary redirect to commit, then ONLY
      // redirect if we still haven't arrived.
      const target = getTargetRoute("UNAUTHENTICATED", {
        onboardingStep,
        subscriptionStatus: backendStatus?.status ?? "none",
        hasCompletedFirstShare,
      });
      if (target) {
        setTimeout(() => {
          if (!currentPathRef.current.startsWith(target)) {
            console.log(
              "[AppStateProvider] Post-logout rescue redirect →",
              target,
            );
            router.replace(target as Href);
          }
        }, 350);
      }
    }
  }, [
    appState,
    user?.id,
    router,
    onboardingStep,
    backendStatus,
    hasCompletedFirstShare,
  ]);

  // Render Stack normally - BootSplash will keep everything hidden while auth resolves.
  // Once auth/subscription are resolved, AppStateProvider will hide BootSplash and
  // route user to the correct screen.
  // During redirects, BootSplash stays visible to prevent flashing intermediate screens
  return (
    <AppStateContext.Provider value={{ appState, isNavigationReady }}>
      {children}
    </AppStateContext.Provider>
  );
});
