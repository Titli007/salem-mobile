import { View, Alert, Linking } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { GlowingAnimation, Button, CustomAlert } from "@/components/ui";
import { useEffect, useRef, useCallback, useState } from "react";
import { useSharingStore } from "@/stores/sharingStore";
import { useUserStore } from "@/stores/userStore";
import { useReflectionStore } from "@/stores/reflectionStore";
import { queryClient } from "@/lib/queryClient";
import {
  ProcessingStatusCard,
  ProcessingStatusText,
  TrialUserQueueView,
  RegularUserQueueView,
  BoostActiveQueueView,
  BoostExpiredQueueView,
} from "@/components/processing";
import { FEATURE_FLAGS } from "@/constants/featureFlags";
import { appsFlyerService } from "@/services/appsflyerService";
import { useUnifiedProcessingStatus } from "@/hooks/useUnifiedProcessingStatus";
import * as Notifications from "expo-notifications";
import { ScreenHeader } from "@/components/shared/ScreenHeader";
import { useLockBoostStatus } from "@/hooks/useLockBoostStatus";

// User type classification - using backend computed value
type UserType = "trial" | "regular" | "boostActive" | "boostExpired";

type ProcessingDebugOverrides = {
  enabled: boolean;
  isFirstShare?: boolean;
  processingType?: "realtime" | "queued" | "ready" | "loading";
  reflectionId?: string | null;
  userType?: UserType | null;
  isActivatingBoost?: boolean;
  isProcessing?: boolean;
  queuedCount?: number;
  boostDay?: number | null;
};

type ProcessingDebugPreset =
  | "none"
  | "loading"
  | "ready"
  | "trial"
  | "regular"
  | "boostActive"
  | "boostExpired"
  | "boostActivating";

const PROCESSING_DEBUG_PRESETS: Record<Exclude<ProcessingDebugPreset, "none">, Omit<ProcessingDebugOverrides, "enabled">> = {
  loading: {
    isFirstShare: false,
    processingType: "loading",
    reflectionId: null,
    userType: "regular",
    isActivatingBoost: false,
    isProcessing: true,
    queuedCount: 0,
    boostDay: null,
  },
  ready: {
    isFirstShare: false,
    processingType: "ready",
    reflectionId: "debug-reflection-id",
    userType: "regular",
    isActivatingBoost: false,
    isProcessing: false,
    queuedCount: 0,
    boostDay: null,
  },
  trial: {
    isFirstShare: false,
    processingType: "queued",
    reflectionId: null,
    userType: "trial",
    isActivatingBoost: false,
    isProcessing: false,
    queuedCount: 1,
    boostDay: null,
  },
  regular: {
    isFirstShare: false,
    processingType: "queued",
    reflectionId: null,
    userType: "regular",
    isActivatingBoost: false,
    isProcessing: false,
    queuedCount: 1,
    boostDay: null,
  },
  boostActive: {
    isFirstShare: false,
    processingType: "queued",
    reflectionId: null,
    userType: "boostActive",
    isActivatingBoost: false,
    isProcessing: false,
    queuedCount: 1,
    boostDay: 3,
  },
  boostExpired: {
    isFirstShare: false,
    processingType: "queued",
    reflectionId: null,
    userType: "boostExpired",
    isActivatingBoost: false,
    isProcessing: false,
    queuedCount: 1,
    boostDay: 7,
  },
  boostActivating: {
    isFirstShare: false,
    processingType: "queued",
    reflectionId: null,
    userType: "regular",
    isActivatingBoost: true,
    isProcessing: false,
    queuedCount: 1,
    boostDay: null,
  },
};

// Processing - Listening Screen
export default function ProcessingScreen() {
  const {
    isProcessing: isProcessingReal,
    reflectionId: reflectionIdReal,
    wasQueued: wasQueuedReal,
    syncFromServer,
  } = useSharingStore();
  const { user } = useUserStore();
  const { reflections, syncFromServer: syncReflections } =
    useReflectionStore();

  const { refetch } = useLockBoostStatus()

  // Unified processing status hook - backend handles all calculations
  const {
    status: unifiedStatus,
    isLoading,
    isError,
    error: unifiedError,
    activateBoost,
    isActivating: isActivatingBoostReal,
    refetch: refetchUnifiedStatus,
  } = useUnifiedProcessingStatus();
  const hasStarted = useRef(false);

  // debug UI here
  const PROCESSING_DEBUG: { enabled: boolean; preset: ProcessingDebugPreset } | null = __DEV__
    ? {
      enabled: false,
      preset: "loading",
    }
    : null;

  const activeProcessingDebugPreset =
    PROCESSING_DEBUG?.enabled && PROCESSING_DEBUG.preset !== "none"
      ? PROCESSING_DEBUG_PRESETS[PROCESSING_DEBUG.preset]
      : null;

  const debugEnabled = Boolean(activeProcessingDebugPreset);
  const overrideValue = <T,>(value: T, override: T | undefined): T =>
    debugEnabled && override !== undefined ? override : value;

  // Dynamic state based on current processing status
  const [lockState, setLockState] = useState<{
    isLocked: boolean;
    queuedCount: number;
    remainingMs: number;
    isReady: boolean;
  }>({
    isLocked: wasQueuedReal,
    queuedCount: wasQueuedReal ? 1 : 0,
    remainingMs: 0,
    isReady: Boolean(reflectionIdReal),
  });
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [showBoostConfirmModal, setShowBoostConfirmModal] = useState(false);
  const [showBoostSuccessModal, setShowBoostSuccessModal] = useState(false);
  // Loading state for the async notification-permission request in handleNotifyMe.
  const [isRequestingNotify, setIsRequestingNotify] = useState(false);

  const refreshReflectionsAfterBoostActivation = useCallback(
    async (startingCount: number) => {
      if (!user?.id) return;

      const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
      const maxAttempts = 8;
      const initialDelayMs = 1500;

      await wait(initialDelayMs);

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          await syncReflections(user.id);
          await queryClient.invalidateQueries({ queryKey: ["reflections", user.id] });

          const latestCount = useReflectionStore.getState().reflections.length;
          console.log("[ProcessingScreen] Boost reflection refresh attempt", {
            attempt,
            startingCount,
            latestCount,
          });

          if (latestCount > startingCount) {
            return;
          }
        } catch (error) {
          console.warn("[ProcessingScreen] Boost reflection refresh attempt failed", error);
        }

        if (attempt < maxAttempts) {
          await wait(1500);
        }
      }
    },
    [syncReflections, user?.id]
  );

  // Get navigation params first
  const params = useLocalSearchParams<{
    isFirstShare?: string;
    processingType?: "realtime" | "queued";
  }>();
  const isFirstShare = overrideValue(
    params.isFirstShare === "true",
    activeProcessingDebugPreset?.isFirstShare,
  );
  const navigationProcessingType = params.processingType;

  const isProcessing = overrideValue(
    isProcessingReal,
    activeProcessingDebugPreset?.isProcessing,
  );
  const isActivatingBoost = overrideValue(
    isActivatingBoostReal,
    activeProcessingDebugPreset?.isActivatingBoost,
  );
  // navigationProcessingType is the truth about the share THIS session just
  // submitted (passed from text.tsx via router params). Trust it over the
  // backend's processingType when it's "queued": the backend reports "ready"
  // whenever ANY unviewed reflection exists for the user — so a previously-
  // unviewed reflection (e.g., during a lock-in period) makes the backend
  // mis-classify a newly queued share as "ready" and route the user to the
  // OLD reflection instead of showing the queued-state UI for the new share.
  const justSubmittedAsQueued = navigationProcessingType === "queued";

  const reflectionId = overrideValue(
    // When the just-submitted share is queued, suppress any unviewed
    // reflection ID — it would belong to a previous session and would
    // mis-route the "Go to reflection" CTA to the wrong reflection.
    justSubmittedAsQueued
      ? null
      : unifiedStatus?.unviewedReflectionId || reflectionIdReal,
    activeProcessingDebugPreset?.reflectionId,
  );

  // All state comes directly from backend - no frontend calculations needed
  const backendProcessingType = unifiedStatus?.processingType ?? "loading";
  const backendIsLocked = unifiedStatus?.isLocked ?? false;
  const backendUserType = unifiedStatus?.userType ?? null;
  const backendBoostDay = unifiedStatus?.boostDay ?? null;
  const backendQueuedCount = unifiedStatus?.queueCount ?? 0;
  const backendCanShowBoostOffer = unifiedStatus?.canShowBoostOffer ?? false;
  const lockBoostStatus = unifiedStatus; // Use unified status as lock status

  // For processing screen: prioritize backend status since processing is
  // already complete — except when the user just submitted a queued share,
  // in which case the navigation param wins (see justSubmittedAsQueued above).
  const baseProcessingType = justSubmittedAsQueued
    ? "queued"
    : backendProcessingType;
  const processingType = overrideValue(
    (isProcessing && baseProcessingType !== "ready") ? "loading" : baseProcessingType,
    activeProcessingDebugPreset?.processingType,
  );

  const isReady = processingType === "ready";
  const isLocked = backendIsLocked;
  const userType: UserType | null = overrideValue(
    backendUserType,
    activeProcessingDebugPreset?.userType,
  );
  const boostDay = overrideValue(
    backendBoostDay,
    activeProcessingDebugPreset?.boostDay,
  );
  const queuedCount = overrideValue(
    backendQueuedCount,
    activeProcessingDebugPreset?.queuedCount,
  );

  // Helper: Format remaining time dynamically
  const formatRemainingTime = useCallback((ms: number) => {
    if (ms <= 0) return "soon";
    const hours = ms / (1000 * 60 * 60);
    const days = hours / 24;
    const weeks = days / 7;
    const months = days / 30;

    if (months >= 1)
      return `${Math.ceil(months)} month${Math.ceil(months) > 1 ? "s" : ""}`;
    if (weeks >= 1)
      return `${Math.ceil(weeks)} week${Math.ceil(weeks) > 1 ? "s" : ""}`;
    if (days >= 1)
      return `${Math.ceil(days)} day${Math.ceil(days) > 1 ? "s" : ""}`;
    return `${Math.ceil(hours)} hour${Math.ceil(hours) > 1 ? "s" : ""}`;
  }, []);

  // View state helpers - using backend computed values
  const isQueueView = processingType === "queued";
  const isRealtimeComplete = processingType === "ready" && Boolean(reflectionId);
  const isCurrentlyProcessing = isProcessing || processingType === "loading";

  // Timeout safety net. The realtime path completes in seconds; if it's still
  // "processing" after a generous window the generation was almost certainly
  // killed server-side. reconcile_stuck_reflections() + the hook's polling
  // recover it, but in the meantime DON'T trap the user behind a disabled
  // spinner with no way out — let them leave the screen.
  const [processingTimedOut, setProcessingTimedOut] = useState(false);
  useEffect(() => {
    if (!isCurrentlyProcessing) {
      setProcessingTimedOut(false);
      return;
    }
    const timer = setTimeout(() => setProcessingTimedOut(true), 120000);
    return () => clearTimeout(timer);
  }, [isCurrentlyProcessing]);

  // Still generating AND not past the timeout — this is the only state that
  // should block the action button.
  const blockedByProcessing =
    (isProcessing || processingType === "loading") && !processingTimedOut;

  const orbSize = userType === "boostActive" || userType === "boostExpired" ? 160 : 150;

  // Loading state for UI
  // Treat "no status yet" the same as loading so we don't briefly render the regular view
  const isLockBoostLoading = isLoading || !unifiedStatus;

  const shouldShowActions = !isFirstShare && !isLockBoostLoading;

  const hasLockBoostError = isError;

  // Update local state to match backend values
  useEffect(() => {
    setLockState(prev => ({
      ...prev,
      isLocked,
      queuedCount,
      isReady,
    }));
    setLoadingStatus(isProcessing);
  }, [isLocked, queuedCount, isReady, isProcessing]);

  // Track boost offer shown when appropriate
  useEffect(() => {
    if (backendCanShowBoostOffer && wasQueuedReal && user?.id && unifiedStatus?.subscriptionStatus) {
      appsFlyerService.trackBoostOfferShown(user.id, unifiedStatus.subscriptionStatus);
    }
  }, [backendCanShowBoostOffer, wasQueuedReal, user?.id, unifiedStatus?.subscriptionStatus]);


  // Handle errors from unified hook
  useEffect(() => {
    if (isError && unifiedError) {
      console.error("[ProcessingScreen] Unified status error:", unifiedError);
    }
  }, [isError, unifiedError]);

  // Initialize status on mount
  useEffect(() => {
    if (hasStarted.current) return;
    hasStarted.current = true;

    // If this is the first share flow, background processing already started in welcome screen
    // We just wait for completion and auto-redirect
    if (isFirstShare) {
      return;
    }

    // For regular flow, the request was already triggered and completed in text.tsx
    // Force refresh to get the latest status including the newly created reflection
    console.log("[ProcessingScreen] Initialized, forcing refresh of unified status");
    refetchUnifiedStatus();
  }, [isFirstShare, refetchUnifiedStatus]);

  const handleGoToReflection = () => {
    // Prefer the just-generated reflection's id (from unifiedStatus or the
    // sharing store), fall back to the most recent in the local store.
    const targetId = reflectionId || reflections[0]?.id;

    // Fire-and-forget sync so the reflection list catches up to the new
    // reflection in the background — if the user navigates to the list
    // tab after viewing this detail, the entry will be there.
    if (user?.id) {
      void syncReflections(user.id);
    }

    if (targetId) {
      // ALWAYS go to the detail of the target reflection. The previous
      // "1 → detail, >1 → list" branch dropped the targetId in the list
      // path, which meant a user with a prior reflection AND a fresh one
      // landed on the list view (sometimes without the new entry, if the
      // store hadn't synced yet) instead of the new reflection they just
      // generated.
      router.replace(`/(screens)/reflection/${targetId}` as any);
    } else {
      // No known target id at all (rare race — backend hadn't reported
      // unviewedReflectionId yet and local store is empty). Drop into the
      // list so the user can still find it once the sync completes.
      router.replace("/(main)/reflection");
    }
  };

  const handleConfirmActivateBoost = () => {
    if (isActivatingBoost) return;
    setShowBoostConfirmModal(true);
  };

  const handleNotifyMe = async () => {
    if (isRequestingNotify) return;
    setIsRequestingNotify(true);
    // Track offer dismissal
    if (user?.id && unifiedStatus?.canActivate) {
      await appsFlyerService.trackBoostOfferDismissed(user.id);
    }

    try {
      // 1. Check current permission status
      const { status: existingStatus, canAskAgain } = await Notifications.getPermissionsAsync();

      let finalStatus = existingStatus;

      // 2. If not granted, try to request
      if (existingStatus !== 'granted' && canAskAgain) {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }

      // 3. If permanently denied (not granted and can't ask again)
      if (finalStatus !== 'granted') {
        Alert.alert(
          "Notifications Disabled",
          "To notify you when your reflection is ready, we need notification permissions. Would you like to enable them in settings?",
          [
            {
              text: "Skip",
              onPress: () => router.replace("/(main)"),
              style: "cancel"
            },
            {
              text: "Go to Settings",
              onPress: () => {
                Linking.openSettings();
                router.replace("/(main)");
              }
            }
          ]
        );
        return;
      }

      // 4. If granted (or already had them), just go home
      router.replace("/(main)");
    } catch (err) {
      console.error("Error handling notification permissions:", err);
      router.replace("/(main)");
    } finally {
      setIsRequestingNotify(false);
    }
  };

  const handleGoHome = () => {
    router.replace("/(main)");
  };

  const handleActivateBoost = async () => {
    if (!user?.id || isActivatingBoost) return;

    try {
      const startingReflectionCount = reflections.length;
      const result = await activateBoost(user.id);
      if (result.success) {
        refetch()

        // Track activation
        await appsFlyerService.trackBoostActivated(user.id);

        // Refresh home state data (sharings and reflections)
        await syncFromServer(user.id);

        if (result.immediateProcessingStarted) {
          void refreshReflectionsAfterBoostActivation(startingReflectionCount);
        } else {
          await syncReflections(user.id);
          await queryClient.invalidateQueries({ queryKey: ["reflections", user.id] });
        }

        // Navigate back to home first
        router.replace("/(main)");

        // Show success message after navigation
        setTimeout(() => {
          setShowBoostSuccessModal(true);
        }, 100);
      } else {
        Alert.alert("Error", result.error || "Could not activate boost. Please try again.");
      }
    } catch (error: any) {
      console.error('[ProcessingScreen] Error activating boost:', error);
      Alert.alert("Error", "Could not activate boost. Please try again.");
    }
  };


  console.log(userType);


  return (
    <SafeAreaView className="flex-1 bg-dark">
      <View className="flex-1 justify-between px-6 pt-4 pb-8">

        <View>
          <ScreenHeader
            title="Share"
            onBackPress={() => router.back()}
            centerTitle
          />

          {/* Status Card */}
          <ProcessingStatusCard isReady={lockState.isReady} isQueued={isQueueView} />
        </View>

        <View className="items-center">
          <GlowingAnimation shape="orb" size={orbSize} />
        </View>

        {/* Status Text Block */}
        {isQueueView ? (
          // QUEUED STATE - Show user-type-specific queue view
          (() => {
            if (isLockBoostLoading || !userType) {
              return <ProcessingStatusText isReady={false} isLoading={true} />;
            }

            const remainingCopy = !hasLockBoostError && lockBoostStatus?.queuedReflectionDueIn
              ? `Your reflection arrives in ${lockBoostStatus.queuedReflectionDueIn}.`
              : !hasLockBoostError && lockBoostStatus?.queuedReflectionDueAt
                ? `Reflection due at ${lockBoostStatus.queuedReflectionDueAt}.`
                : !hasLockBoostError && lockBoostStatus?.lockInExpiresIn
                  ? `Lock lifts in ${lockBoostStatus.lockInExpiresIn}.`
                  : `Your reflection arrives in ${formatRemainingTime(lockState.remainingMs)}.`;

            switch (userType) {
              case "boostActive":
                return FEATURE_FLAGS.SEVEN_DAYS_OF_LIGHT ? (
                  <BoostActiveQueueView
                    queuedCount={Math.max(1, lockState.queuedCount || 0)}
                    boostDay={boostDay}
                    remainingText={remainingCopy}
                  />
                ) : (
                  <RegularUserQueueView queuedCount={lockState.queuedCount} remainingText={remainingCopy} />
                );
              case "boostExpired":
                return <BoostExpiredQueueView queuedCount={lockState.queuedCount} remainingText={remainingCopy} />;
              case "trial":
                return <TrialUserQueueView queuedCount={lockState.queuedCount} remainingText={remainingCopy} />;
              case "regular":
              default:
                return (
                  <RegularUserQueueView
                    queuedCount={lockState.queuedCount}
                    remainingText={remainingCopy}
                    showUpsell={true}
                    isActivatingBoost={isActivatingBoost}
                  />
                );
            }
          })()
        ) : isRealtimeComplete ? (
          // READY STATE - Reflection complete
          <ProcessingStatusText isReady={true} isLoading={false} />
        ) : isCurrentlyProcessing && !processingTimedOut ? (
          // PROCESSING STATE - Generating reflection now
          <ProcessingStatusText isReady={false} isLoading={true} />
        ) : (
          // FALLBACK STATE - Default loading
          <ProcessingStatusText isReady={false} isLoading={false} />
        )}

        {shouldShowActions && (
          <View className="">
            {/* Action Buttons */}
            {!isFirstShare && (
              <>
                {/* Regular user in queued state: show two buttons */}
                {userType === "regular" && processingType === "queued" && !loadingStatus && !isCurrentlyProcessing ? (
                  <>
                    <Button
                      onPress={handleNotifyMe}
                      className="mb-4"
                      disabled={isActivatingBoost || isRequestingNotify}
                      loading={isRequestingNotify}
                      variant="primary"
                      color="peach"
                    >
                      Notify me when it's ready
                    </Button>
                    <Button
                      onPress={handleConfirmActivateBoost}
                      className="mb-4"
                      disabled={isActivatingBoost}
                      variant="secondary"
                      color="sky"
                    >
                      {isActivatingBoost ? "Activating..." : "Begin 7 Days of Light"}
                    </Button>
                  </>
                ) : (
                  <Button
                    onPress={
                      blockedByProcessing
                        ? undefined
                        : isRealtimeComplete
                          ? handleGoToReflection
                          : processingType === "queued"
                            ? handleNotifyMe
                            : handleGoHome
                    }
                    className="mb-4"
                    disabled={blockedByProcessing}
                  >
                    {blockedByProcessing
                      ? "Processing..."
                      : isRealtimeComplete
                        ? "Go to reflection"
                        : processingType === "queued"
                          ? "Notify me when it's ready"
                          : "Go home"
                    }
                  </Button>
                )}
              </>
            )}
          </View>
        )}
      </View>

      <CustomAlert
        visible={showBoostConfirmModal}
        title="Begin 7 Days of Light?"
        message="For 7 days, your story reflections arrive within 24 hours instead of 3 days. Use this when life feels heavier and you need wisdom sooner."
        primaryButton={{
          text: "Begin",
          onPress: () => {
            setShowBoostConfirmModal(false);
            handleActivateBoost();
          },
          loading: isActivatingBoost,
        }}
        secondaryButton={{
          text: "Cancel",
          onPress: () => setShowBoostConfirmModal(false),
        }}
        onRequestClose={() => setShowBoostConfirmModal(false)}
      />

      <CustomAlert
        visible={showBoostSuccessModal}
        title="7 Days of Light Activated"
        message="Your reflections will arrive within 24 hours for the next 7 days."
        primaryButton={{
          text: "OK",
          onPress: () => setShowBoostSuccessModal(false),
        }}
        onRequestClose={() => setShowBoostSuccessModal(false)}
      />
    </SafeAreaView>
  );
}
