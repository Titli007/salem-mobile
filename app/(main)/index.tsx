import {
  View,
  Pressable,
  Image,
  AppState,
  BackHandler,
  ImageBackground,
  Platform,
  ScrollView,
} from "react-native";
import { ResponsiveRefreshControl, ResponsiveText } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useCallback, useMemo, useState } from "react";
import { useRouter } from "expo-router";
import { useIsFocused, useFocusEffect } from "@react-navigation/native";
import {
  usePaywallGate,
  useLiveCountdown,
} from "@/hooks";
import { useAuthContext } from "@/components/providers";
import { useUserStore } from "@/stores/userStore";
import { HomeBoostIndicator } from "@/components/boost/HomeBoostIndicator";
import { FEATURE_FLAGS } from "@/constants/featureFlags";
import { useBoostStatus } from "@/hooks/useBoostStatus";
import { useLockBoostStatus } from "@/hooks/useLockBoostStatus";
import { useSubscription } from "@/hooks/useSubscription";
import { CustomAlert } from "@/components/ui/CustomAlert";
import { useSubscriptionStore } from "@/stores/subscriptionStore";
import { ensureOnboardingPath } from "@/utils/ensureOnboardingPath";
import { resolvePathIntention } from "@/utils/pathIntention";

import { usePath } from "@/hooks/usePath";
import { useHomeViewModel } from "@/hooks/useHomeViewModel";
import { usePathRealtime } from "@/hooks/usePathRealtime";
import { useShareStatusRealtime } from "@/hooks/useShareStatusRealtime";
import { PathActiveRow } from "@/components/path";
import { HomeCenterCardSwitch } from "@/components/home";
import { pathService } from "@/services/pathService";

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { scale, isCompactHeight } = useResponsiveLayout();
  const headerTopPadding = Math.max(insets.top > 0 ? 6 : 4, isCompactHeight ? 4 : 6);
  const nameLineHeight = scale({ compact: 28, regular: 32, wide: 38 });
  const isFocused = useIsFocused();
  const { user, session } = useAuthContext();
  const { gate, hasActiveSubscription } = usePaywallGate();
  const { backendStatus, refreshBackendStatus, resubscribeRealtimeUpdates } =
    useSubscription();
  const {
    onboardingData,
    user: storeUser,
    hasCompletedOnboarding,
  } = useUserStore();
  const { lockBoostStatus, isError: isErrorLockBoost, isLoading: isLoadingLockBoostStatus, refetch: refetchLockBoostStatus } = useLockBoostStatus();
  const [showRenewAlert, setShowRenewAlert] = useState(false);
  // Guards against double-taps while the subscription pre-check network call
  // is in flight (the press handler is async and otherwise re-entrant).
  const sharePressInFlightRef = useRef(false);
  const [showNameTooltip, setShowNameTooltip] = useState(false);
  const [showQaBoostBanner, setShowQaBoostBanner] = useState(false);

  // Use the shared boost status hook
  const { boostStatus, refetch: refetchBoostStatus } = useBoostStatus(user?.id);

  // Path v0.1 — active Path overlay + Begin/Walk-another center card.
  const {
    activePath,
    intention: activeIntention,
    currentDay: activePathCurrentDay,
    dismiss: dismissPath,
    setActivePath,
    setRecentCompletedPath,
  } = usePath();
  const pathRecoveryKeyRef = useRef<string | null>(null);

  // Home is the root of the authenticated app. After a logout→login cycle the
  // onboarding/journey screen still sits underneath (main) in the root stack,
  // and the bottom tabs funnel Android's hardware back to Home (first route),
  // which would then pop to journey. Block that by exiting the app on back from
  // Home instead — matching the journey/paywall screens' pattern. (iOS has no
  // hardware back; its cross-group swipe is disabled in the root layout.)
  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener(
        "hardwareBackPress",
        () => {
          BackHandler.exitApp();
          return true;
        },
      );
      return () => subscription.remove();
    }, []),
  );

  const [isRefreshing, setIsRefreshing] = useState(false);
  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([
        refetchLockBoostStatus(),
        refetchBoostStatus(),
        Promise.all([
          pathService.getActivePath(),
          pathService.getRecentTerminalPath(),
        ]).then(([active, terminal]) => {
          setActivePath(active);
          setRecentCompletedPath(terminal);
        }),
      ]);
    } finally {
      setIsRefreshing(false);
    }
  }, [
    refetchLockBoostStatus,
    refetchBoostStatus,
    setActivePath,
    setRecentCompletedPath,
  ]);

  // Cold-start hydration: fetch the active Path AND the most recent
  // completed/expired Path (for walk_another) once when auth becomes ready.
  // Subsequent updates flow in via the realtime subscription below.
  const lastPathHydrateRef = useRef<string | null>(null);
  useEffect(() => {
    if (!user?.id) return;
    if (lastPathHydrateRef.current === user.id) return;
    lastPathHydrateRef.current = user.id;
    let cancelled = false;
    void Promise.all([
      pathService.getActivePath(),
      pathService.getRecentTerminalPath(),
    ])
      .then(([active, terminal]) => {
        if (cancelled) return;
        setActivePath(active);
        setRecentCompletedPath(terminal);
      })
      .catch((err) => {
        console.warn("[HomeScreen] Path hydration failed", err);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id, setActivePath, setRecentCompletedPath]);

  // Live updates while the user is on home — covers the ~30-40s "preparing"
  // window, cron-driven day deliveries, and background-failure transitions.
  usePathRealtime(user?.id, setActivePath, setRecentCompletedPath);

  // Invalidate the lockBoostStatus query whenever a reflection row changes
  // so the share UI surfaces the brief "processing" window between the user
  // submitting a share and the reflection landing as ready.
  useShareStatusRealtime(user?.id);

  // Phase 3 — typed combined view model. Drives the center card switch
  // alongside the existing walkthrough tooltip wrapper.
  const homeViewModel = useHomeViewModel();

  const navigateToActivePathDay = useCallback(() => {
    const nextDay = activePath?.days.find(
      (d) => d.day === Math.max(activePath.currentDay, 1),
    );
    const reflectionId = nextDay?.reflectionId;
    if (reflectionId && !reflectionId.startsWith("mock-")) {
      router.push(`/(screens)/reflection/${reflectionId}` as any);
    } else {
      router.push("/(main)/reflection");
    }
  }, [activePath, router]);

  // Do NOT pre-emptively send expired/cancelled users to the paywall here.
  // Free tier = Days 1–2 of one Path for ANY user (incl. lapsed users who
  // never used their free Path). `create-path` is the single source of truth:
  // it allows the free preview and only returns `trial_path_used` /
  // `subscription_required` when payment is genuinely required. The intake
  // screen (routeForError) already routes those cases to the trial-limit /
  // renew screens. Gating here blocked the free preview for anyone who ever
  // touched the paywall — the exact behaviour the client did not want.
  const navigateToPathIntake = useCallback(() => {
    router.push("/(screens)/path/intake" as any);
  }, [router]);

  useEffect(() => {
    if (
      !isFocused ||
      !user?.id ||
      !hasCompletedOnboarding ||
      !hasActiveSubscription ||
      activePath
    ) {
      return;
    }

    const pathIntention = resolvePathIntention(
      onboardingData.pathIntention,
      onboardingData.pathIntentionKind,
    );
    if (!pathIntention) return;

    const recoveryKey = `${user.id}:${pathIntention}`;
    if (pathRecoveryKeyRef.current === recoveryKey) return;
    pathRecoveryKeyRef.current = recoveryKey;

    const recoverOnboardingPath = async () => {
      console.log("[HomeScreen] Checking onboarding Path recovery", {
        userId: user.id,
        intention: pathIntention,
      });

      await ensureOnboardingPath(onboardingData, {
        retries: 1,
        source: "HomeScreen",
      });
    };

    void recoverOnboardingPath();
  }, [
    activePath,
    hasCompletedOnboarding,
    hasActiveSubscription,
    isFocused,
    onboardingData.pathIntention,
    onboardingData.pathIntentionKind,
    user?.id,
  ]);

  // Navigation helpers - simplified without home state hook
  const navigateToCheckIn = useCallback(() => {
    router.push("/(main)/checkin");
  }, []);

  const navigateToSharing = useCallback(() => {
    router.push("/(sharing)/recording");
  }, []);

  const navigateToReflection = useCallback(() => {
    router.push("/(main)/reflection");
  }, []);

  const navigateToProfile = useCallback(() => {
    router.push("/(main)/profile");
  }, []);

  // Passive subscription check on mount
  useEffect(() => {
    // Check if subscription expired and show paywall if needed (debounced)
    // We delay slightly to let the UI settle
    const timer = setTimeout(() => {
      gate(undefined, "passive");
    }, 1500);
    return () => clearTimeout(timer);
  }, [gate]);

  useEffect(() => {
    if (session?.access_token) {
      console.log("[HomeScreen] Auth token", session.access_token);
    } else {
      console.log("[HomeScreen] No access token available");
    }
  }, [session?.access_token]);

  useFocusEffect(
    useCallback(() => {
      refetchLockBoostStatus();
      refetchBoostStatus();
      // Pull a fresh subscription row whenever the screen regains focus —
      // realtime is the primary signal, but focus-refresh is the safety net
      // for users returning after a backgrounded webhook (e.g. expired
      // overnight). Without this, an expired user can still tap "Share"
      // until they cold-start the app.
      void refreshBackendStatus();
    }, [refreshBackendStatus])
  );

  // Debug: log backend lock/boost payload for initial render investigation
  // useEffect(() => {
  //   if (lockBoostStatus) {
  //     console.log("Reflection backend metadata", lockBoostStatus);
  //   }
  // }, [lockBoostStatus]);

  useEffect(() => {
    const listener = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        refetchLockBoostStatus();
        refetchBoostStatus();
        // On resume: (1) force-resubscribe the realtime channel — iOS can
        // suspend the WebSocket during long background periods and the
        // Supabase JS client doesn't always detect the silent drop, so
        // subsequent webhook updates never land. resubscribeRealtimeUpdates
        // tears it down and rebuilds, and its SUBSCRIBED callback also
        // fires a fresh fetch — so we don't need to call refreshBackendStatus
        // separately here. (2) If the user id isn't ready yet (cold-start
        // hydrating), fall back to the plain refresh.
        if (user?.id) {
          void resubscribeRealtimeUpdates(user.id);
        } else {
          void refreshBackendStatus();
        }
      }
    });
    return () => listener.remove();
  }, [refreshBackendStatus, resubscribeRealtimeUpdates, user?.id])

  // Gated sharing navigation with renew prompt when expired. Re-checks
  // subscription against the backend on every press — never trusts cached
  // `hasActiveSubscription` here, because that flag can be stale for users
  // who expired while backgrounded and didn't trigger a realtime event.
  const handleSharePress = useCallback(() => {
    // No subscription pre-check on tap — `hasActiveSubscription` is kept
    // fresh by realtime + AppState foreground + useFocusEffect, and the
    // sharing flow is server-gated downstream. Calling `gate("active")`
    // here would re-introduce the network round-trip (and worse: it
    // returns early when the store is `isLoading`, so a tap during that
    // window does nothing).
    if (sharePressInFlightRef.current) return;
    sharePressInFlightRef.current = true;
    try {
      if (hasActiveSubscription) {
        navigateToSharing();
      } else {
        setShowRenewAlert(true);
      }
    } finally {
      sharePressInFlightRef.current = false;
    }
  }, [hasActiveSubscription, navigateToSharing]);

  // Get user's first name from store (only user-provided name, never Google name)
  const getFirstName = () => {
    // Priority: Manual onboarding data > store user > fallback
    const fullName = onboardingData?.name || storeUser?.name || "";

    // Return first name only, or "there" as fallback
    return fullName.split(" ")[0] || "there";
  };

  // Build action button based on edge function response
  const getStateAction = () => {
    // If there's an unviewed reflection ID from backend, navigate directly to it
    if (lockBoostStatus?.unviewedReflectionId) {
      return () => {
        router.push(`/(screens)/reflection/${lockBoostStatus.unviewedReflectionId}` as any);
      };
    }
    // If user can share (no lock period), use gated action
    if (!lockBoostStatus?.isLockInPeriod) {
      return handleSharePress;
    }
    // Default: navigate to reflection list
    return navigateToReflection;
  };

  const isLockBoostLoading = isLoadingLockBoostStatus;


  const queueCount = lockBoostStatus?.queueCount ?? 0;
  const queueTarget = queueCount > 0
    ? lockBoostStatus?.queuedReflectionDueAt ?? lockBoostStatus?.lastReflectionAvailableIn ?? null
    : null;
  const shouldEnableCountdown = queueCount > 0 && Boolean(queueTarget) && !isLockBoostLoading && !isErrorLockBoost && Boolean(lockBoostStatus);
  const queueCountdown = useLiveCountdown(queueTarget, shouldEnableCountdown);
  const [hasQueueCountdownStarted, setHasQueueCountdownStarted] = useState(false);
  const queueTargetRef = useRef<string | null>(null);

  // Only show countdown UI once we have a real formatted value
  const shouldShowQueueCountdown = shouldEnableCountdown && (queueCountdown.formatted !== "" || queueCountdown.isReady);
  const queueReadyForShare =
    shouldShowQueueCountdown && queueCountdown.isReady && hasQueueCountdownStarted;

  useEffect(() => {
    if (queueTarget !== queueTargetRef.current) {
      setHasQueueCountdownStarted(false);
      queueTargetRef.current = queueTarget ?? null;
    }
  }, [queueTarget]);

  useEffect(() => {
    if (queueCountdown.remainingMs > 0) {
      setHasQueueCountdownStarted(true);
    }
  }, [queueCountdown.remainingMs]);


  const lockBoostCardContent = useMemo(() => {
    // Priority 1: Use homeMessage from backend if available
    if (lockBoostStatus?.homeMessage && !isLockBoostLoading && !isErrorLockBoost) {
      let buttonText = "See last reflection";

      // If there's an unviewed reflection, show "Open reflection"
      if (lockBoostStatus?.unviewedReflectionId) {
        buttonText = "Open reflection";
      }
      // If user can share, show "Share"
      else if (!lockBoostStatus?.isLockInPeriod) {
        buttonText = "Share";
      }

      return {
        text: lockBoostStatus.homeMessage,
        buttonText: buttonText,
        isLoading: false,
      };
    }

    // Fallback to loading state
    if (isLockBoostLoading) {
      return {
        text: "Loading...",
        buttonText: undefined,
        isLoading: true,
      };
    }

    // Fallback message
    return {
      text: "Loading...",
      buttonText: undefined,
      isLoading: false,
    };
  }, [lockBoostStatus, isLockBoostLoading, isErrorLockBoost]);

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <ScrollView
        className="flex-1"
        contentContainerStyle={{
          flexGrow: 1,
          paddingHorizontal: 24,
          paddingTop: headerTopPadding,
          paddingBottom: 24,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <ResponsiveRefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
          />
        }
      >
        {/* Header */}
        <View className="flex-row items-center justify-between mb-3">
          <View className="flex-1 mr-4">
            <ResponsiveText
              size="small"
              className="text-light font-young-serif"
            >
              Welcome,
            </ResponsiveText>
            <Pressable onPress={() => setShowNameTooltip(true)}>
              <ResponsiveText
                size="heading"
                className="text-light font-young-serif"
                style={{
                  lineHeight: nameLineHeight,
                  maxWidth: '100%'
                }}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {getFirstName()}
              </ResponsiveText>
            </Pressable>
          </View>
          <Pressable
            onPress={navigateToProfile}
            className="w-11 h-11 rounded-full bg-sky items-center justify-center"
          >
            <Ionicons name="person" size={22} color="#1C1F33" />
          </Pressable>
        </View>

        <View style={{ gap: 20, flexGrow: 1 }}>
          {/* QA Debug: Toggle Boost Banner */}
          {useSubscriptionStore.getState().isBackdoorActive && (
            <View style={{ flexDirection: "row" }}>
              <Pressable
                onPress={() => setShowQaBoostBanner(!showQaBoostBanner)}
                style={{
                  backgroundColor: "#252941",
                  borderWidth: 1,
                  borderColor: "rgba(255, 196, 121, 0.4)",
                  paddingVertical: 8,
                  borderRadius: 12,
                  flex: 1,
                }}
              >
                <ResponsiveText size="caption" className="text-peach text-center font-bricolage">
                  {showQaBoostBanner ? "Hide QA Boost Indicator (AFTER)" : "Show QA Boost Indicator (BEFORE)"}
                </ResponsiveText>
              </Pressable>
            </View>
          )}

          {/* Boost Indicator - show when boost is active or QA override is active */}
          {((FEATURE_FLAGS.SEVEN_DAYS_OF_LIGHT && boostStatus?.isActive && boostStatus.boostStartedAt) ||
            (useSubscriptionStore.getState().isBackdoorActive && showQaBoostBanner)) && (
            <HomeBoostIndicator
              boostStartedAt={boostStatus?.boostStartedAt || new Date().toISOString()}
              daysRemaining={boostStatus?.daysRemaining ?? 5}
              userId={user?.id || ''}
              onBoostEnded={async () => {
                setShowQaBoostBanner(false);
                await refetchBoostStatus();
                await refetchLockBoostStatus();
              }}
            />
          )}

          {/* Path active row — its own section, slim pill matching the
              boost banner's footprint. Sits above the warm hero. */}
          {activePath ? (
            <PathActiveRow
              currentDay={Math.max(activePathCurrentDay, 1)}
              intention={activeIntention ?? ""}
              onPress={navigateToActivePathDay}
            />
          ) : null}

          {/* Hero — always rendered. */}
          <ImageBackground
            source={require("@/assets/images/spark_spark_bg.png")}
            className="w-full h-24 justify-center"
            resizeMode="stretch"
          >
            <ResponsiveText size="heading" className="text-center text-dark font-young-serif">
              Return to your wholeness
            </ResponsiveText>
          </ImageBackground>

          {/* Action Buttons Row */}
          <View
            className="flex-row items-stretch"
            style={{ gap: 20, height: scale({ compact: 64, regular: 76, wide: 84 }) }}
          >
            <Pressable
              onPress={navigateToCheckIn}
              className="flex-1 flex-row items-center justify-center gap-2 bg-night border border-peach rounded-3xl"
            >
              <Image
                source={require("@/assets/icons/Check-in.png")}
                className="w-6 h-6"
                resizeMode="contain"
              />
              <ResponsiveText
                size="subheading"
                className="text-peach font-bricolage font-semibold"
              >
                Check in
              </ResponsiveText>
            </Pressable>

            <Pressable
              onPress={handleSharePress}
              className="flex-1 flex-row items-center justify-center gap-2 bg-night border border-peach rounded-3xl"
            >
              <Image
                source={require("@/assets/icons/Microphone.png")}
                className="w-6 h-6"
                resizeMode="contain"
              />
              <ResponsiveText
                size="subheading"
                className="text-sky font-bricolage font-semibold"
              >
                Share
              </ResponsiveText>
            </Pressable>
          </View>

          {/* State-specific Content Card — grows with content; fills extra
              vertical space on tall devices and lets the ScrollView take over
              once total content exceeds the viewport. */}
          <View
            className="w-full bg-night rounded-3xl px-8 py-6 justify-center"
            style={{
              marginTop: 4,
              marginBottom: 8,
              minHeight: 260,
              flexGrow: 1,
            }}
          >
            <HomeCenterCardSwitch
              descriptor={homeViewModel.centerCard}
              onSharePrimary={getStateAction()}
              onShareSeeAll={() => router.push("/(main)/reflection")}
              onRetry={() => void refetchLockBoostStatus()}
              onPathPrimary={() => {
                if (homeViewModel.centerCard.variant === "open_path_day") {
                  navigateToActivePathDay();
                  return;
                }
                if (homeViewModel.centerCard.variant === "when_youre_ready") {
                  dismissPath();
                }
                navigateToPathIntake();
              }}
              onPathSecondary={
                homeViewModel.centerCard.variant === "open_path_day"
                  ? () => router.push("/(main)/reflection")
                  : homeViewModel.centerCard.variant === "begin_a_path"
                    ? dismissPath
                    : undefined
              }
              showBeginPathShortcut={homeViewModel.beginPathShortcutVisible}
              onBeginPathShortcut={navigateToPathIntake}
            />
          </View>
        </View>
      </ScrollView>

      <CustomAlert
        visible={showRenewAlert}
        title="Subscription needed"
        message="Please subscribe to continue sharing. Renew now to unlock your next reflection."
        primaryButton={{
          text: "Renew",
          onPress: () => {
            setShowRenewAlert(false);
            router.push("/(paywall)/renew");
          },
        }}
        secondaryButton={{
          text: "Cancel",
          onPress: () => setShowRenewAlert(false),
        }}
        onRequestClose={() => setShowRenewAlert(false)}
      />
    </SafeAreaView>
  );
}
