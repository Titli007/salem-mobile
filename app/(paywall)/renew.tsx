import {
  View,
  Pressable,
  Alert,
  ScrollView,
  ActivityIndicator,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { CustomAlert } from "@/components/ui";
import { PaywallFooter } from "@/components/paywall/PaywallFooter";
import { useState, useEffect, useRef } from "react";
import { useSubscription } from "@/hooks/useSubscription";
import { useUserStore } from "@/stores/userStore";
import { useSubscriptionStore } from "@/stores/subscriptionStore";
import { ScreenHeader } from "@/components/shared/ScreenHeader";
import { ResponsiveText } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { usePath } from "@/hooks/usePath";

interface PathPlanCardProps {
  plan: "yearly" | "monthly";
  price: string;
  weeklyPrice: string | null;
  selected: boolean;
  subtitle?: string;
  onPress: () => void;
}

/**
 * Plan card used inside the path-source renew flow. Differs from the
 * regular UI: outlined card with a peach border, no fill on selection —
 * matches the visual reference provided by the client.
 */
function PathPlanCard({
  plan,
  price,
  weeklyPrice,
  selected,
  subtitle,
  onPress,
}: PathPlanCardProps) {
  const { scale } = useResponsiveLayout();
  return (
    <Pressable
      onPress={onPress}
      style={{
        borderRadius: 18,
        borderWidth: 1,
        borderColor: selected ? "#FFC479" : "rgba(244, 246, 255, 0.18)",
        paddingHorizontal: 18,
        paddingVertical: 18,
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: plan === "yearly" ? "center" : "center",
        backgroundColor: "transparent",
      }}
    >
      <View style={{ flex: 1, paddingRight: 12 }}>
        <ResponsiveText
          size="heading"
          className="font-young-serif"
          style={{ color: "#F4F6FF" }}
          lineHeightRatio={1.25}
        >
          {plan === "yearly" ? "Yearly" : "Monthly"}
        </ResponsiveText>
        {subtitle ? (
          <ResponsiveText
            size="caption"
            className="font-bricolage text-light/60"
            style={{ marginTop: 4 }}
          >
            {subtitle}
          </ResponsiveText>
        ) : plan === "yearly" ? (
          <ResponsiveText
            size="caption"
            className="font-bricolage text-peach"
            style={{ marginTop: 4 }}
          >
            vs $12.99 / month
          </ResponsiveText>
        ) : null}
      </View>
      <View style={{ alignItems: "flex-end" }}>
        <View style={{ flexDirection: "row", alignItems: "baseline" }}>
          <ResponsiveText
            size="heading"
            className="font-bricolage-bold text-peach"
            style={{
              lineHeight: scale({ compact: 28, regular: 30, wide: 32 }),
            }}
          >
            {price}
          </ResponsiveText>
          {plan === "monthly" ? (
            <ResponsiveText
              size="caption"
              className="font-bricolage text-light/70"
              style={{ marginLeft: 4 }}
            >
              / month
            </ResponsiveText>
          ) : null}
        </View>
        {plan === "yearly" ? (
          <>
            <ResponsiveText
              size="caption"
              className="font-bricolage text-light/60"
              style={{ marginTop: 2 }}
            >
              per year
            </ResponsiveText>
            {weeklyPrice ? (
              <ResponsiveText
                size="caption"
                className="font-bricolage text-sky"
                style={{ marginTop: 4 }}
              >
                ~ {weeklyPrice} / week
              </ResponsiveText>
            ) : null}
          </>
        ) : null}
      </View>
    </Pressable>
  );
}

export default function PaywallRenewScreen() {
  // ?source=path arrives from the Path activate-strip CTAs (reflection /
  // practices), the home Begin-Path renewal hop, and the path-intake
  // subscription fallback. Everywhere else (settings, expired banner,
  // share-locked alert) lands on the regular renew UI.
  const params = useLocalSearchParams<{ source?: string }>();
  const isPathSource = params.source === "path";
  const { scale } = useResponsiveLayout();

  const [selectedPlan, setSelectedPlan] = useState<"yearly" | "monthly">(
    "monthly",
  );
  // V1 (choose plan) → V2 (confirm with features) inside the path-source
  // flow. Tapping a plan card in V1 advances to V2; the back arrow in V2
  // returns to V1 instead of dismissing the screen.
  const [pathConfirmStep, setPathConfirmStep] = useState(false);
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
    offerings,
    purchase,
    restore,
    isTrialEligible,
    fetchOfferings,
    getPackageByType,
    formatPrice,
    refreshBackendStatus,
    clearError,
    activeSubscriptionType,
    isBackendRefreshed,
  } = useSubscription();

  const user = useUserStore((s) => s.user);

  // Get backend status to check if subscription is expired
  const backendStatus = useSubscriptionStore((s) => s.backendStatus);
  const isExpired = backendStatus?.status === "expired";
  // Trial users have never paid for a plan, so the regular flow's
  // "Renew" CTA wording is misleading. Use "Activate subscription" for
  // them while keeping the rest of the regular screen identical.
  const isTrialNeverActivated =
    backendStatus?.status === "in_trial" || backendStatus?.status === "none";

  // Path source needs the live intention for the V2 body copy.
  const { activePath, recentCompletedPath } = usePath();
  const pathIntention =
    activePath?.intention ?? recentCompletedPath?.intention ?? null;
  const pathCurrentDay = activePath?.currentDay ?? 0;
  const pathFirstLockedDay = pathCurrentDay > 0 ? pathCurrentDay + 1 : 3;

  // Fetch offerings on mount
  useEffect(() => {
    fetchOfferings();
  }, [fetchOfferings]);

  // Get actual prices from RevenueCat offerings
  const monthlyPackage = getPackageByType("monthly");
  const yearlyPackage = getPackageByType("yearly");

  const monthlyPrice = formatPrice(monthlyPackage) || "...";
  const yearlyPrice = formatPrice(yearlyPackage) || "...";

  useEffect(() => {
    if (
      activeSubscriptionType === "yearly" ||
      activeSubscriptionType === "monthly"
    ) {
      setSelectedPlan(activeSubscriptionType);
    }
  }, [activeSubscriptionType]);

  // Calculate weekly price for the badge
  const weeklyPrice = (() => {
    if (!yearlyPackage?.product?.price) return null;
    if (isNaN(yearlyPackage.product.price)) return null;

    const weeklyValue = yearlyPackage.product.price / 52;
    const currencyCode = yearlyPackage.product.currencyCode || "USD";

    try {
      return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: currencyCode,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(weeklyValue);
    } catch (e) {
      return `${currencyCode} ${weeklyValue.toFixed(2)}`;
    }
  })();

  const handleRenew = async () => {
    // In-flight guard: ignore rapid double-taps while a purchase is running.
    if (purchaseInFlightRef.current) return;
    purchaseInFlightRef.current = true;
    setIsPurchasing(true);
    try {
    if (!user?.id) {
      Alert.alert("Error", "Please sign in to continue.");
      return;
    }

    const selectedPackage = getPackageByType(selectedPlan);

    if (!selectedPackage) {
      console.warn("[Renew] No package available");
      Alert.alert(
        "Unable to Load Plans",
        "We couldn't load subscription plans. Please check your internet connection and try again.",
        [{ text: "OK" }],
      );
      return;
    }

    clearError();

    const purchaseStartTs = Date.now();
    console.log("[Renew] Purchase flow started", {
      ts: purchaseStartTs,
      productId: selectedPackage.product?.identifier,
    });

    const result = await purchase(selectedPackage, user.id);
    const purchaseEndTs = Date.now();
    console.log("[Renew] Purchase flow completed (payment sheet dismissed)", {
      ts: purchaseEndTs,
      elapsedSecs: (purchaseEndTs - purchaseStartTs) / 1000,
      result,
    });

    if (result === "ALREADY_PURCHASED" || result === true) {
      console.log(
        "[Renew] Purchase successful or already owned, returning to main",
      );
      router.replace("/(main)");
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

    clearError();
    const success = await restore(user.id);

    if (!success) {
      setShowRestoreFailedAlert(true);
      return;
    }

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
          onPress: () => router.replace("/(main)"),
        },
      ],
    );
  };

  // Shared computed values used by both the path and regular branches.
  const selectedPriceText =
    selectedPlan === "yearly" ? yearlyPrice : monthlyPrice;
  // A user whose subscription is CURRENTLY ACTIVE on the same plan can't
  // "renew into it" — disable the CTA so they don't double-pay. Expired,
  // trial, and never-subscribed users must NOT be blocked: they need this
  // button to re-subscribe (the whole point of the renew screen). The
  // "Last plan" pill keeps showing for expired users — pure label state —
  // but the CTA stays enabled.
  const isCurrentPlanSelected =
    backendStatus?.status === "active" &&
    activeSubscriptionType === selectedPlan;

  // Regular-source primary label: "Activate subscription" for trial /
  // never-activated users (per client direction) so the wording matches
  // the actual action; "Renew Subscription" for paid users coming back.
  const regularPrimaryLabel = isTrialNeverActivated
    ? "Activate subscription"
    : "Renew Subscription";

  const handleBackPress = () => {
    // In path mode V2, the back arrow returns to V1 instead of leaving
    // the screen — the user can still cancel via "Not yet" / nav up.
    if (isPathSource && pathConfirmStep) {
      setPathConfirmStep(false);
      return;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(main)");
    }
  };

  if (!isBackendRefreshed) {
    return (
      <SafeAreaView className="flex-1 bg-dark items-center justify-center">
        <ActivityIndicator size="large" color="#95DCFF" />
        <ResponsiveText size="body" className="text-light mt-4 font-bricolage">
          Syncing your subscription...
        </ResponsiveText>
      </SafeAreaView>
    );
  }

  // ── PATH-SOURCE BRANCH ─────────────────────────────────────────────
  // Trial users hitting the activate CTA from Reflection / Practices /
  // Home Begin-Path / Path intake fallback see this two-step view:
  // V1 — choose plan (both cards selectable, no features).
  // V2 — confirm with feature bullets + only the chosen plan focused.
  if (isPathSource) {
    const v2BodyIntention = pathIntention
      ? `Days ${pathFirstLockedDay} – 7 of "${pathIntention}" are waiting — along with every Path that comes after.`
      : "Days 3 – 7 of your Path are waiting — along with every Path that comes after.";

    const handlePlanTap = (plan: "yearly" | "monthly") => {
      setSelectedPlan(plan);
      setPathConfirmStep(true);
    };

    const activateLabel = `Activate ${selectedPlan} — ${selectedPriceText}`;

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
          <View className="flex-1 px-6 pt-4">
            {/* White circular back button */}
            <Pressable
              onPress={handleBackPress}
              accessibilityRole="button"
              accessibilityLabel="Back"
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: "#F4F6FF",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 18,
              }}
            >
              <Ionicons name="chevron-back" size={22} color="#1C1F33" />
            </Pressable>

            {/* Headline */}
            {pathConfirmStep ? (
              <>
                <ResponsiveText
                  size="title"
                  className="text-peach font-young-serif"
                  style={{ marginBottom: 14 }}
                  lineHeightRatio={1.19}
                >
                  You’ve begun your Path.{"\n"}Continue your journey.
                </ResponsiveText>
                <ResponsiveText
                  size="body"
                  className="text-light font-bricolage"
                  style={{ marginBottom: 22 }}
                >
                  {v2BodyIntention}
                </ResponsiveText>

                {/* Feature bullets */}
                <View style={{ gap: 12, marginBottom: 24 }}>
                  {[
                    { title: "Your reflections", desc: "Up to three a day, whenever you need them" },
                    { title: "Your practices", desc: "Three guided practices with every reflection" },
                    { title: "Four narrated voices", desc: "Full narration across all 1,278 stories" },
                  ].map((feature) => (
                    <View key={feature.title} style={{ flexDirection: "row", gap: 12 }}>
                      <ResponsiveText size="body" className="text-peach font-bricolage">—</ResponsiveText>
                      <View style={{ flex: 1 }}>
                        <ResponsiveText size="body" className="text-light font-bricolage-semibold">
                          {feature.title}
                        </ResponsiveText>
                        <ResponsiveText size="small" className="text-light/60 font-bricolage mt-0.5" style={{ lineHeight: 18 }}>
                          {feature.desc}
                        </ResponsiveText>
                      </View>
                    </View>
                  ))}
                </View>

                {/* Selected plan card (focused) */}
                <PathPlanCard
                  plan={selectedPlan}
                  price={selectedPriceText}
                  weeklyPrice={weeklyPrice}
                  selected
                  subtitle="Your plan from signup"
                  onPress={() => {}}
                />

                <ResponsiveText
                  size="caption"
                  className="text-light/60 font-bricolage text-center"
                  style={{ marginTop: 14 }}
                >
                  Charges start today. Cancel anytime in App Store settings.
                </ResponsiveText>
              </>
            ) : (
              <>
                <ResponsiveText
                  size="title"
                  className="text-peach font-young-serif"
                  style={{ marginBottom: 14 }}
                  lineHeightRatio={1.19}
                >
                  You’ve walked your{"\n"}first Path.
                </ResponsiveText>
                <ResponsiveText
                  size="body"
                  className="text-light font-bricolage"
                  style={{ marginBottom: 22 }}
                >
                  Activate your plan to keep walking. New intentions, new stories — whenever you’re ready.
                </ResponsiveText>

                {/* Plans */}
                <View style={{ position: "relative" }}>
                  {/* SAVE 45% badge sits above the Yearly card */}
                  <View
                    style={{
                      position: "absolute",
                      top: -10,
                      left: 16,
                      zIndex: 2,
                      backgroundColor: "#FFC479",
                      borderRadius: 999,
                      paddingHorizontal: 12,
                      paddingVertical: 4,
                    }}
                  >
                    <ResponsiveText
                      size="tabLabel"
                      className="font-bricolage-bold"
                      style={{ color: "#1C1F33", letterSpacing: 0.4 }}
                    >
                      SAVE 45%
                    </ResponsiveText>
                  </View>

                  <PathPlanCard
                    plan="yearly"
                    price={yearlyPrice}
                    weeklyPrice={weeklyPrice}
                    selected={selectedPlan === "yearly"}
                    onPress={() => handlePlanTap("yearly")}
                  />
                  <View style={{ height: 14 }} />
                  <PathPlanCard
                    plan="monthly"
                    price={monthlyPrice}
                    weeklyPrice={null}
                    selected={selectedPlan === "monthly"}
                    onPress={() => handlePlanTap("monthly")}
                  />
                </View>
              </>
            )}

            {/* Spacer pushes CTAs to bottom */}
            <View className="flex-1" />

            {error && (
              <ResponsiveText size="body" className="text-center font-bricolage" style={{ color: "#FF6B6B", marginBottom: 16 }}>
                {error}
              </ResponsiveText>
            )}

            {/* Activate CTA — peach pill */}
            <Pressable
              onPress={pathConfirmStep ? handleRenew : () => setPathConfirmStep(true)}
              disabled={isPurchasing}
              style={({ pressed }) => ({
                backgroundColor: "#FFC479",
                borderRadius: 999,
                paddingVertical: 18,
                alignItems: "center",
                justifyContent: "center",
                opacity: isPurchasing ? 0.6 : pressed ? 0.9 : 1,
                marginBottom: 8,
              })}
            >
              {isPurchasing ? (
                <ActivityIndicator color="#1C1F33" />
              ) : (
                <ResponsiveText
                  size="body"
                  className="font-bricolage-bold"
                  style={{
                    color: "#1C1F33",
                  }}
                >
                  {activateLabel}
                </ResponsiveText>
              )}
            </Pressable>

            {/* Not yet — sky link */}
            <Pressable
              onPress={handleBackPress}
              accessibilityRole="button"
              style={{ paddingVertical: 14, alignItems: "center" }}
            >
              <ResponsiveText
                size="body"
                className="font-bricolage-semibold"
                style={{ color: "#95DCFF" }}
              >
                Not yet
              </ResponsiveText>
            </Pressable>
          </View>
        </ScrollView>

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
      </SafeAreaView>
    );
  }
  // ── END PATH BRANCH ────────────────────────────────────────────────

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
          <View style={{ marginTop: 12 }}>
            <ScreenHeader
              title="Subscription"
              onBackPress={() => {
                if (router.canGoBack()) {
                  router.back();
                } else {
                  router.replace("/(main)");
                }
              }}
              centerTitle
              rightAction="none"
            />
          </View>

          {/* Description Card */}
          <View
            className="bg-night items-center justify-center"
            style={{
              // height: 136,
              borderRadius: 30,
              paddingHorizontal: 16,
              paddingVertical: 16,
              marginTop: 16,
            }}
          >
            <ResponsiveText
              size="body"
              className="text-light font-bricolage-semibold text-center"
              lineHeightRatio={1.5}
            >
              Continue your Path. Receive reflections through your Rhythm. Unlock
              the full Shalem.
            </ResponsiveText>
          </View>

          {/* Feature bullets */}
          <View style={{ gap: 12, marginTop: 24, paddingHorizontal: 4 }}>
            {[
              { title: "Your reflections", desc: "Up to three a day, whenever you need them" },
              { title: "Your practices", desc: "Three guided practices with every reflection" },
              { title: "Four narrated voices", desc: "Full narration across all 1,278 stories" },
            ].map((feature) => (
              <View key={feature.title} style={{ flexDirection: "row", gap: 12 }}>
                <ResponsiveText size="body" className="text-peach font-bricolage">—</ResponsiveText>
                <View style={{ flex: 1 }}>
                  <ResponsiveText size="body" className="text-light font-bricolage-semibold">
                    {feature.title}
                  </ResponsiveText>
                  <ResponsiveText size="small" className="text-light/60 font-bricolage mt-0.5" style={{ lineHeight: 18 }}>
                    {feature.desc}
                  </ResponsiveText>
                </View>
              </View>
            ))}
          </View>

          {/* Pricing Options */}
          <View className="mt-8">
            {/* Save Badge */}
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
                minHeight: 96,
                borderRadius: 16,
                paddingHorizontal: 16,
                paddingVertical: 20,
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
                  Your journey for the full year.
                </ResponsiveText>
                {activeSubscriptionType === "yearly" && (
                  <View
                    style={{
                      alignSelf: "flex-start",
                      marginTop: 6,
                      backgroundColor:
                        selectedPlan === "yearly" ? "#1C1F33" : "#3C4362",
                      borderRadius: 999,
                      paddingHorizontal: 10,
                      paddingVertical: 4,
                    }}
                  >
                    <ResponsiveText
                      size="caption"
                      className="font-bricolage-semibold"
                      style={{ color: "#F4F6FF" }}
                      lineHeightRatio={1.33}
                    >
                      {isExpired ? "Last plan" : "Current plan"}
                    </ResponsiveText>
                  </View>
                )}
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
                minHeight: 96,
                borderRadius: 16,
                paddingHorizontal: 16,
                paddingVertical: 20,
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
                  Flexible monthly plan.
                </ResponsiveText>
                {activeSubscriptionType === "monthly" && (
                  <View
                    style={{
                      alignSelf: "flex-start",
                      marginTop: 6,
                      backgroundColor:
                        selectedPlan === "monthly" ? "#1C1F33" : "#3C4362",
                      borderRadius: 999,
                      paddingHorizontal: 10,
                      paddingVertical: 4,
                    }}
                  >
                    <ResponsiveText
                      size="caption"
                      className="font-bricolage-semibold"
                      style={{ color: "#F4F6FF" }}
                      lineHeightRatio={1.33}
                    >
                      {isExpired ? "Last plan" : "Current plan"}
                    </ResponsiveText>
                  </View>
                )}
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

          {/* Spacer — flex-grows on tall screens, but keeps a guaranteed gap
              on short ones (where flex:1 would otherwise collapse to 0 and the
              footer button would crowd the Monthly card). */}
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
              isCurrentPlanSelected ? "Current plan" : regularPrimaryLabel
            }
            onPrimaryPress={handleRenew}
            primaryDisabled={isPurchasing || isCurrentPlanSelected}
            primaryLoading={isPurchasing}
            secondaryLabel="Restore purchases"
            onSecondaryPress={handleRestorePurchases}
            captionText="Your words are never stored. Your privacy is sacred."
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
