import {
  View,
  Pressable,
  Alert,
  ScrollView,
  ImageBackground,
  Platform,
} from "react-native";
import { router, useLocalSearchParams, Href } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { CustomAlert } from "@/components/ui";
import { PaywallFooter } from "@/components/paywall/PaywallFooter";
import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useSubscription } from "@/hooks/useSubscription";
import { useUserStore } from "@/stores/userStore";
import { useSubscriptionStore } from "@/stores/subscriptionStore";
import { ScreenHeader } from "@/components/shared/ScreenHeader";
import { ResponsiveText } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { clientLogService } from "@/services/clientLogService";

export default function PaywallPricingScreen() {
  const params = useLocalSearchParams<{ isFirstShare?: string }>();
  const isFirstShare = params.isFirstShare === "true";
  const { scale } = useResponsiveLayout();

  const [selectedPlan, setSelectedPlan] = useState<"yearly" | "monthly">(
    "monthly",
  );
  const [showRestoreFailedAlert, setShowRestoreFailedAlert] = useState(false);
  // In-flight guard: prevents a double-tap from firing two purchase flows.
  const purchaseInFlightRef = useRef(false);
  // Local loading for the purchase button only — deliberately NOT the store's
  // shared isLoading. Dismissing the native purchase dialog (cancel) brings the
  // app to foreground, which fires a background refreshBackendStatus that flips
  // the shared isLoading back to true and would leave the button stuck. This
  // resets in `finally`, so cancel clears the button instantly.
  const [isPurchasing, setIsPurchasing] = useState(false);

  const {
    error,
    purchase,
    restore,
    refresh,
    isTrialEligible,
    fetchOfferings,
    getPackageByType,
    formatPrice,
    refreshBackendStatus,
    clearError,
    trialEligibilityMap,
  } = useSubscription();

  const user = useUserStore((s) => s.user);

  useEffect(() => {
    void clientLogService.log({
      level: "info",
      event: "paywall_pricing_screen_mounted",
      message: "Pricing paywall mounted",
      tag: "pricing",
      context: {
        isFirstShare,
      },
    });
  }, [isFirstShare]);

  // Fetch offerings on mount
  useEffect(() => {
    fetchOfferings();
  }, [fetchOfferings]);

  // Get actual prices from RevenueCat offerings
  const monthlyPackage = getPackageByType("monthly");
  const yearlyPackage = getPackageByType("yearly");

  const selectedIdentifier = useMemo(() => {
    if (selectedPlan === "monthly") {
      return monthlyPackage?.product.identifier;
    }
    return yearlyPackage?.product.identifier;
  }, [
    monthlyPackage?.product.identifier,
    yearlyPackage?.product.identifier,
    selectedPlan,
  ]);

  const isSelectedTrialEligible = useMemo(() => {
    if (!selectedIdentifier) return isTrialEligible;
    const status = trialEligibilityMap?.[selectedIdentifier];
    if (status === "eligible") return true;
    if (status === "ineligible" || status === "unknown") return false;
    return isTrialEligible;
  }, [selectedIdentifier, trialEligibilityMap, isTrialEligible]);

  const syncBackendState = useCallback(() => {
    void refreshBackendStatus().catch((error) => {
      console.warn(
        "[Pricing] Failed to refresh backend status after purchase",
        error,
      );
    });
  }, [refreshBackendStatus]);

  const monthlyPrice = formatPrice(monthlyPackage) || "...";
  const yearlyPrice = formatPrice(yearlyPackage) || "...";

  // Toggle to preview trial UI regardless of actual eligibility (set true when demoing for client)
  const trialPreviewOverride = true;
  const showTrialUI = trialPreviewOverride ? true : isSelectedTrialEligible;

  const storeCancelText =
    Platform.OS === "ios"
      ? "Cancel in App Store settings before trial ends to avoid charges."
      : "Cancel in Google Play settings before trial ends to avoid charges.";

  const selectedTrialCopy: string | null = useMemo(() => {
    if (!showTrialUI) return null;
    const priceString = selectedPlan === "yearly" ? yearlyPrice : monthlyPrice;
    if (!priceString || priceString === "...") return null;
    const cadenceLabel = selectedPlan === "yearly" ? "/year" : "/month";
    return `Free for 7 days, then ${priceString}${cadenceLabel} for full access to all reflections, guided practices, and journal support. ${storeCancelText}.`;
  }, [showTrialUI, selectedPlan, yearlyPrice, monthlyPrice, storeCancelText]);

  // Calculate weekly price for the badge based on actual localized price
  const weeklyPrice = (() => {
    if (!yearlyPackage?.product?.price) return null;

    // Safety check: ensure price is a valid number
    if (isNaN(yearlyPackage.product.price)) return null;

    const weeklyValue = yearlyPackage.product.price / 52;
    const currencyCode = yearlyPackage.product.currencyCode || "USD";

    try {
      // Use localized formatting if available
      return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: currencyCode,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(weeklyValue);
    } catch (e) {
      // Fallback: If Intl fails, standard "CODE 123.45" format
      return `${currencyCode} ${weeklyValue.toFixed(2)}`;
    }
  })();

  const handleStartTrial = async () => {
    // In-flight guard: ignore rapid double-taps while a purchase is running.
    if (purchaseInFlightRef.current) return;
    purchaseInFlightRef.current = true;
    setIsPurchasing(true);
    try {
    if (!user?.id) {
      Alert.alert("Error", "Please sign in to continue.");
      return;
    }

    void clientLogService.log({
      level: "info",
      event: "paywall_purchase_button_pressed",
      message: "Purchase button pressed on pricing screen",
      tag: "pricing",
      context: {
        isFirstShare,
        selectedPlan,
      },
    });

    const selectedPackage = getPackageByType(selectedPlan);

    if (!selectedPackage) {
      // If RevenueCat offerings aren't available, show error
      console.warn("[Pricing] No package available");
      Alert.alert(
        "Unable to Load Plans",
        "We couldn't load subscription plans. Please check your internet connection and try again.",
        [{ text: "OK" }],
      );
      return;
    }

    clearError();

    const purchaseStartTs = Date.now();
    console.log("[Pricing] Purchase flow started", {
      ts: purchaseStartTs,
      productId: selectedPackage.product?.identifier,
    });

    const result = await purchase(selectedPackage, user.id);
    const purchaseEndTs = Date.now();
    console.log("[Pricing] Purchase flow completed (payment sheet dismissed)", {
      ts: purchaseEndTs,
      elapsedSecs: (purchaseEndTs - purchaseStartTs) / 1000,
      result,
      isFirstShare,
    });

    void clientLogService.log({
      level: "info",
      event: "paywall_purchase_result",
      message: `Purchase flow completed with result: ${String(result)}`,
      tag: "pricing",
      context: {
        isFirstShare,
        selectedPlan,
        result: String(result),
        elapsedSecs: (purchaseEndTs - purchaseStartTs) / 1000,
      },
    });

    if (result === "ALREADY_PURCHASED") {
      console.log("[Pricing] Product already purchased, syncing state");
      void clientLogService.log({
        level: "info",
        event: "paywall_navigation_main_already_purchased",
        message: "Already purchased flow navigated to main",
        tag: "pricing",
        context: {
          isFirstShare,
          selectedPlan,
        },
      });
      syncBackendState();
      router.replace("/(main)");
      return;
    }

    if (result === "PENDING") {
      console.log("[Pricing] Purchase is PENDING (bank not yet confirmed), routing to waiting screen");
      void clientLogService.log({
        level: "info",
        event: "paywall_navigation_processing_purchase",
        message: "Purchase pending bank confirmation, navigating to processing screen",
        tag: "pricing",
        context: {
          isFirstShare,
          selectedPlan,
        },
      });
      router.replace(
        `/(paywall)/processing-purchase?isFirstShare=${isFirstShare ? "true" : "false"}` as Href,
      );
      return;
    }

    if (result === true) {
      // Navigate to welcome screen (Paywall 4) after payment
      console.log("[Pricing] Purchase successful, navigating now");
      void clientLogService.log({
        level: "info",
        event: "paywall_purchase_success",
        message: "Purchase succeeded on pricing screen",
        tag: "pricing",
        context: {
          isFirstShare,
          selectedPlan,
        },
      });

      if (isFirstShare) {
        void clientLogService.log({
          level: "info",
          event: "paywall_navigation_welcome",
          message: "Navigating to welcome screen after purchase",
          tag: "pricing",
          context: {
            isFirstShare: true,
            selectedPlan,
          },
        });
        router.replace("/(paywall)/welcome?isFirstShare=true" as Href);
      } else {
        void clientLogService.log({
          level: "info",
          event: "paywall_navigation_welcome",
          message: "Navigating to welcome screen after purchase",
          tag: "pricing",
          context: {
            isFirstShare: false,
            selectedPlan,
          },
        });
        router.replace("/(paywall)/welcome" as Href);
      }
    }
    } finally {
      purchaseInFlightRef.current = false;
      setIsPurchasing(false);
    }
  };

  const handleRestorePurchases = async () => {
    if (!user?.id) {
      Alert.alert("Error", "Please sign in to restore purchases.");
      return;
    }

    void clientLogService.log({
      level: "info",
      event: "paywall_restore_button_pressed",
      message: "Restore purchases pressed on pricing screen",
      tag: "pricing",
      context: {
        isFirstShare,
        selectedPlan,
      },
    });

    clearError();
    const success = await restore(user.id);

    void clientLogService.log({
      level: "info",
      event: "paywall_restore_result",
      message: `Restore result: ${String(success)}`,
      tag: "pricing",
      context: {
        isFirstShare,
        selectedPlan,
        success: String(success),
      },
    });

    if (!success) {
      setShowRestoreFailedAlert(true);
      return;
    }

    await refresh();
    await refreshBackendStatus(true); // force: just purchased/restored — bypass TTL cache

    const subscriptionState = useSubscriptionStore.getState();
    const hasActiveSubscription =
      subscriptionState.backendStatus?.isValid === true ||
      Object.keys(subscriptionState.customerInfo?.entitlements.active ?? {})
        .length > 0;

    if (!hasActiveSubscription) {
      setShowRestoreFailedAlert(true);
      return;
    }

    Alert.alert(
      "Purchases Restored",
      "Your subscription has been restored successfully!",
      [
        {
          text: "OK",
          onPress: () => {
            void clientLogService.log({
              level: "info",
              event: "paywall_restore_navigation",
              message: "Navigating after successful restore",
              tag: "pricing",
              context: {
                isFirstShare,
                selectedPlan,
              },
            });
            if (isFirstShare) {
              router.replace(
                "/(paywall)/preparation?isFirstShare=true" as Href,
              );
            } else {
              router.replace("/(main)" as Href);
            }
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView
      edges={["top", "left", "right", "bottom"]}
      className="flex-1 bg-dark"
    >
      <ScrollView
        contentContainerStyle={{ flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <View className="flex-1 px-6">
          <View style={{ marginTop: 0 }}>
            <ScreenHeader
              title=""
              onBackPress={() => {
                if (isFirstShare) {
                  router.back();
                } else {
                  router.replace("/(main)");
                }
              }}
              centerTitle
              // rightAction="close"
              // onRightActionPress={() => {
              //   if (isFirstShare) {
              //     router.replace("/(sharing)/text?isFirstShare=true");
              //   } else {
              //     router.navigate("/(main)");
              //   }
              // }}
            />
          </View>

          {/* Title Banner with Background Image */}
          {showTrialUI ? (
            <ImageBackground
              source={require("@/assets/images/spark_spark_bg.png")}
              className="mb-0 w-full justify-center py-8"
              resizeMode="stretch"
            >
              <ResponsiveText
                size="heading"
                className="text-center text-dark font-young-serif"
              >
                Begin Your Free{"\n"}7-Day Trial
              </ResponsiveText>
            </ImageBackground>
          ) : (
            <View style={{ marginBottom: 20 }} />
          )}

          {/* Demo Section - Ananya-build-check */}
          <Pressable
            style={({ pressed }) => ({
              borderRadius: 16,
              marginVertical: 12,
              borderWidth: 1,
              borderColor: "#FFC479",
              overflow: "hidden",
              opacity: pressed ? 0.8 : 1,
            })}
            onPress={() => {
              console.log("Backdoor: forcing active subscription and routing to home...");
              // 1. Force the subscription to be active in the client store
              useSubscriptionStore.setState({
                backendStatus: {
                  isValid: true,
                  status: "active",
                  tier: "yearly",
                } as any,
                isBackdoorActive: true,
              });

              // 2. Ensure onboarding is marked complete and first share is true so they go straight to home
              useUserStore.setState({
                hasCompletedOnboarding: true,
                hasCompletedFirstShare: true,
              });

              // 3. Navigate directly to Home
              router.replace("/(main)" as any);
            }}
          >
            <ImageBackground
              source={require("@/assets/images/spark_spark_bg.png")}
              style={{
                paddingVertical: 24,
                paddingHorizontal: 20,
                alignItems: "center",
                justifyContent: "center",
                minHeight: 80,
                margin:30
              }}
              resizeMode="stretch"
            >
              <ResponsiveText
                size="xlarge"
                className="text-dark font-bricolage-semibold text-center"
              >
                Build check-Ananya
              </ResponsiveText>
            </ImageBackground>
          </Pressable>

          {/* QA Debug Navigation Panel */}
          <View style={{ marginVertical: 12, padding: 16, backgroundColor: "#171D22", borderRadius: 22, borderWidth: 1, borderColor: "#333" }}>
            <ResponsiveText size="body" className="text-[#FFC479] font-bricolage-semibold text-center mb-3">
              QA DEBUG NAVIGATION
            </ResponsiveText>
            
            <View style={{ gap: 8 }}>
              <Pressable
                onPress={() => router.push("/(paywall)" as any)}
                className="bg-night border border-light/20 py-2 rounded-xl"
              >
                <ResponsiveText size="caption" className="text-white text-center font-bricolage">
                  2. How Shalem Works
                </ResponsiveText>
              </Pressable>

              <Pressable
                onPress={() => router.push("/(paywall)/pricing" as any)}
                className="bg-night border border-light/20 py-2 rounded-xl"
              >
                <ResponsiveText size="caption" className="text-white text-center font-bricolage">
                  4. Subscription Pricing
                </ResponsiveText>
              </Pressable>
            </View>
          </View>

          {/* Description Card */}
          <View
            className="bg-night items-center justify-center"
            style={{
              borderRadius: 30,
              paddingHorizontal: 16,
              paddingVertical: 16,
              marginVertical: 16,
            }}
          >
            <ResponsiveText
              size="body"
              className="text-light font-bricolage-semibold text-center"
              style={{ lineHeight: 24 }}
            >
              Begin walking your first Path. Receive personalized reflections.{" "}
              <ResponsiveText size="body" style={{ color: "#FFC479" }}>Free for 7 days.</ResponsiveText>
            </ResponsiveText>
          </View>

          {/* Pricing Options */}
          <View style={{ marginTop: 16 }}>
            {/* Save Badge - positioned above Yearly card */}
            <View
              style={{
                position: "absolute",
                top: -16,
                right: 0,
                zIndex: 1,
                backgroundColor: "#FFC479",
                borderRadius: 8,
                paddingHorizontal: 8,
                paddingVertical: 8,
                borderWidth: 1,
                borderColor: "#FFC479",
              }}
            >
              <ResponsiveText
                size="caption"
                className="font-bricolage-bold"
                style={{ color: "#1C1F33" }}
                lineHeightRatio={1.33}
              >
                SAVE 45% {weeklyPrice ? `(less than ${weeklyPrice}/week)` : ""}
              </ResponsiveText>
            </View>

            {/* Yearly Plan */}
            <Pressable
              onPress={() => setSelectedPlan("yearly")}
              style={{
                minHeight: 92,
                borderRadius: 16,
                paddingHorizontal: 16,
                paddingVertical: 24,
                backgroundColor:
                  selectedPlan === "yearly" ? "#FFC479" : "#252941",
                borderWidth: 1,
                borderColor: "#FFC479",
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <View style={{ flex: 1 }}>
                <ResponsiveText
                  size="xlarge"
                  className="font-bricolage-semibold"
                  style={{
                    lineHeight: scale({ compact: 24, regular: 26, wide: 28 }),
                    color: selectedPlan === "yearly" ? "#1C1F33" : "#FFC479",
                  }}
                >
                  Yearly
                </ResponsiveText>
                <ResponsiveText
                  size="small"
                  className="font-bricolage"
                  style={{
                    lineHeight: scale({ compact: 17, regular: 18, wide: 20 }),
                    color: selectedPlan === "yearly" ? "#1C1F33" : "#F4F6FF",
                  }}
                >
                  Full access to your Path, your reflections, and every story.
                </ResponsiveText>
              </View>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 2 }}
              >
                <ResponsiveText
                  size="heading"
                  className="font-bricolage-semibold"
                  style={{
                    lineHeight: scale({ compact: 29, regular: 31, wide: 36 }),
                    color: selectedPlan === "yearly" ? "#1C1F33" : "#95DCFF",
                  }}
                >
                  {yearlyPrice}
                </ResponsiveText>
                <ResponsiveText
                  size="caption"
                  className="font-bricolage"
                  style={{
                    color: selectedPlan === "yearly" ? "#1C1F33" : "#F4F6FF",
                  }}
                  lineHeightRatio={1.33}
                >
                  /year
                </ResponsiveText>
              </View>
            </Pressable>

            {/* Monthly Plan */}
            <Pressable
              onPress={() => setSelectedPlan("monthly")}
              style={{
                minHeight: 92,
                borderRadius: 16,
                paddingHorizontal: 16,
                paddingVertical: 24,
                marginTop: 16,
                backgroundColor:
                  selectedPlan === "monthly" ? "#FFC479" : "#252941",
                borderWidth: 1,
                borderColor: "#FFC479",
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <View style={{ flex: 1 }}>
                <ResponsiveText
                  size="xlarge"
                  className="font-bricolage-semibold"
                  style={{
                    lineHeight: scale({ compact: 24, regular: 26, wide: 28 }),
                    color: selectedPlan === "monthly" ? "#1C1F33" : "#F4F6FF",
                  }}
                >
                  Monthly
                </ResponsiveText>
                <ResponsiveText
                  size="small"
                  className="font-bricolage"
                  style={{
                    lineHeight: scale({ compact: 17, regular: 18, wide: 20 }),
                    color: selectedPlan === "monthly" ? "#1C1F33" : "#F4F6FF",
                  }}
                >
                  Full access, billed monthly
                </ResponsiveText>
              </View>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 2 }}
              >
                <ResponsiveText
                  size="heading"
                  className="font-bricolage-semibold"
                  style={{
                    lineHeight: scale({ compact: 29, regular: 31, wide: 36 }),
                    color: selectedPlan === "monthly" ? "#1C1F33" : "#95DCFF",
                  }}
                >
                  {monthlyPrice}
                </ResponsiveText>
                <ResponsiveText
                  size="caption"
                  className="font-bricolage"
                  style={{
                    color: selectedPlan === "monthly" ? "#1C1F33" : "#F4F6FF",
                  }}
                  lineHeightRatio={1.33}
                >
                  /month
                </ResponsiveText>
              </View>
            </Pressable>
          </View>

          {showTrialUI && (
            <ResponsiveText
              size="body"
              className="font-bricolage-semibold text-center"
              style={{
                marginVertical: 16,
                color: "#FFC479",
                letterSpacing: 0.5,
              }}
            >
              Free trial for eligible new members
            </ResponsiveText>
          )}

          {/* Spacer — flex-grows on tall screens, keeps a guaranteed gap on
              short ones so the footer button doesn't crowd the pricing cards. */}
          <View style={{ flex: 1, minHeight: 24 }} />

          {/* Error Message */}
          {error && (
            <ResponsiveText
              size="body"
              className="text-center font-bricolage"
              style={{ color: "#FF6B6B", marginBottom: 16 }}
            >
              {error}
            </ResponsiveText>
          )}

          <PaywallFooter
            primaryLabel={
              showTrialUI
                ? `Start my free trial (${selectedPlan})`
                : "Subscribe now"
            }
            onPrimaryPress={handleStartTrial}
            primaryDisabled={isPurchasing}
            primaryLoading={isPurchasing}
            secondaryLabel="Restore purchases"
            onSecondaryPress={handleRestorePurchases}
            captionText={
              showTrialUI
                ? (selectedTrialCopy ??
                  "Free for 7 days, then your plan renews automatically unless canceled in the App Store settings.")
                : "Your subscription includes personalized reflections, guided practices, and journal support."
            }
          />

          <CustomAlert
            visible={showRestoreFailedAlert}
            title="Restore Unavailable"
            message="We couldn't confirm an active subscription to restore."
            primaryButton={{
              text: "OK",
              onPress: () => setShowRestoreFailedAlert(false),
              style: "destructive",
            }}
            onRequestClose={() => setShowRestoreFailedAlert(false)}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
