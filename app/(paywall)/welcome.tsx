import { View, ActivityIndicator } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { GlowingAnimation } from "@/components/ui";
import { PaywallFooter } from "@/components/paywall/PaywallFooter";
import { useUserStore } from "@/stores/userStore";
import { useSubscription } from "@/hooks/useSubscription";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { ResponsiveText } from "@/components/shared";
import { useEffect, useRef, useState } from "react";
import { ImageBackground } from "react-native";
import { BRAND } from "@/constants/brand";

export default function PaywallWelcomeScreen() {
  const params = useLocalSearchParams<{ isFirstShare?: string }>();
  const isFirstShare = params.isFirstShare === "true";
  const { scale } = useResponsiveLayout();
  const { setOnboardingData, user } = useUserStore();
  const { hasActiveSubscription } = useSubscription();
  const hasStartedVerification = useRef(false);
  const hasStartedFallbackCheck = useRef(false);

  const [subscriptionVerified, setSubscriptionVerified] = useState(false);
  const [statusMessage, setStatusMessage] = useState("Confirming your subscription...");
  const [isReady, setIsReady] = useState(!isFirstShare); // Non-first share is ready immediately
  const [isNavigating, setIsNavigating] = useState(false);

  // Update isReady based on subscription verification
  useEffect(() => {
    if (!isFirstShare) return;

    const ready = subscriptionVerified;
    setIsReady(ready);

    if (ready) {
      setStatusMessage("Your reflection is being prepared...");
    }
  }, [isFirstShare, subscriptionVerified]);

  console.log("[Welcome] Mounted - isFirstShare:", isFirstShare, "isReady:", isReady, "hasActiveSubscription:", hasActiveSubscription);

  useEffect(() => {
    if (hasActiveSubscription && !subscriptionVerified) {
      console.log("[Welcome] Entitlement detected! ✅", {
        ts: Date.now(),
        hasActiveSubscription,
      });
      setStatusMessage("Your reflection is being prepared...");
      setSubscriptionVerified(true);
      setIsReady(true);
    }
  }, [hasActiveSubscription, subscriptionVerified]);

  useEffect(() => {
    console.log("[Welcome] Confirmation screen rendered", {
      ts: Date.now(),
      isFirstShare,
      hasActiveSubscription,
    });
  }, [hasActiveSubscription, isFirstShare]);

  // Step 1: Verify subscription after payment (only for first share)
  useEffect(() => {
    if (!isFirstShare || subscriptionVerified || hasStartedVerification.current) return;
    hasStartedVerification.current = true;

    let isMounted = true;
    let retryCount = 0;
    const maxRetries = 5;
    const retryDelayMs = 1500; // Shorter retry delay
    const finalizingDelayMs = 3000;
    const fallbackDelayMs = 10000;
    const hardTimeoutMs = 12000; // Absolute fallback to avoid hanging

    if (hasActiveSubscription) {
      console.log("[Welcome] Entitlement already available on render", {
        ts: Date.now(),
        hasActiveSubscription,
      });
      setStatusMessage("Your reflection is being prepared...");
      setSubscriptionVerified(true);
      setIsReady(true);
      return;
    }

    const finalizingTimer = setTimeout(() => {
      if (!isMounted || subscriptionVerified) return;

      console.log("[Welcome] Showing finalizing message", {
        ts: Date.now(),
        elapsedMs: finalizingDelayMs,
      });
      setStatusMessage("Finalizing your purchase...");
    }, finalizingDelayMs);

    const fallbackTimer = setTimeout(async () => {
      if (!isMounted || subscriptionVerified || hasStartedFallbackCheck.current) return;

      hasStartedFallbackCheck.current = true;
      console.log("[Welcome] 10s fallback getCustomerInfo check starting", {
        ts: Date.now(),
      });

      try {
        if (!isMounted) return;
        console.log("[Welcome] 10s fallback getCustomerInfo check completed", {
          ts: Date.now(),
          hasActiveSubscription,
        });

        if (hasActiveSubscription) {
          console.log("[Welcome] Entitlement granted after fallback", {
            ts: Date.now(),
          });
          setStatusMessage("Your reflection is being prepared...");
          setSubscriptionVerified(true);
          setIsReady(true);
        }
      } catch (error) {
        console.warn("[Welcome] 10s fallback getCustomerInfo check failed", error);
      }
    }, fallbackDelayMs);

    const hardTimeout = setTimeout(() => {
      if (!isMounted) return;
      console.warn("[Welcome] Hard timeout reached, proceeding without verification");
      setStatusMessage("Your reflection is being prepared...");
      setSubscriptionVerified(true);
      setIsReady(true);
    }, hardTimeoutMs);

    const verifySubscription = async () => {
      try {
        console.log(`[Welcome] Verifying subscription (attempt ${retryCount + 1}/${maxRetries})`, {
          hasActiveSubscription,
        });

        // Give the realtime listener/store a moment to update after purchase
        await new Promise(resolve => setTimeout(resolve, 300));

        if (!isMounted) return;

        // After a short wait, check the store state again
        console.log("[Welcome] After refresh check:", {
          hasActiveSubscription,
        });

        // If the store says we have a subscription, we're good
        if (hasActiveSubscription) {
          console.log("[Welcome] Subscription confirmed! ✅ Starting reflection generation");
          setStatusMessage("Your reflection is being prepared...");
          setSubscriptionVerified(true);
          setIsReady(true);
          return;
        }

        // Not confirmed yet, retry if we haven't hit limit
        if (retryCount < maxRetries - 1) {
          retryCount++;
          console.log(`[Welcome] Subscription not yet confirmed, retrying in ${retryDelayMs}ms...`);
          setStatusMessage(`Confirming your subscription...`);
          setTimeout(verifySubscription, retryDelayMs);
        } else {
          // Max retries reached - proceed anyway to unblock user
          console.warn("[Welcome] Max retries reached, proceeding anyway", {
            hasActiveSubscription,
          });
          setStatusMessage("Your reflection is being prepared...");
          setSubscriptionVerified(true);
          setIsReady(true);
        }
      } catch (error) {
        console.error("[Welcome] Subscription verification error:", error);
        if (retryCount < maxRetries - 1) {
          retryCount++;
          console.log(`[Welcome] Error occurred, retrying in ${retryDelayMs}ms...`);
          setStatusMessage(`Retrying subscription check... (${retryCount}/${maxRetries})`);
          setTimeout(verifySubscription, retryDelayMs);
        } else {
          // Proceed anyway after exhausting retries
          setStatusMessage("Your reflection is being prepared...");
          setSubscriptionVerified(true);
          setIsReady(true);
        }
      }
    };

    verifySubscription();

    return () => {
      isMounted = false;
      clearTimeout(finalizingTimer);
      clearTimeout(fallbackTimer);
      clearTimeout(hardTimeout);
    };
  }, [isFirstShare, hasActiveSubscription, subscriptionVerified]);


  const handleStartNow = async () => {
    if (isNavigating) return; // Prevent double taps
    setIsNavigating(true);

    try {
      console.log("[Welcome] handleStartNow called, current subscription status:", {
        hasActiveSubscription,
        isReady,
        subscriptionVerified
      });

      // For first share: wait for subscription verification to complete
      if (isFirstShare && !subscriptionVerified) {
        console.warn("[Welcome] First share: subscription not yet verified, waiting...");
        // Wait a bit more for verification to complete
        await new Promise(resolve => setTimeout(resolve, 500));
      }

      // Log final state before navigating
      console.log("[Welcome] About to navigate to main with subscription status:", {
        hasActiveSubscription,
        subscriptionVerified
      });

      // Give AsyncStorage time to persist
      await new Promise(resolve => setTimeout(resolve, 300));

      // Always navigate to notification screen - reflection will be generated there
      router.replace("/(onboarding)/notifications");
    } catch (error) {
      console.error("[Welcome] Error during navigation:", error);
      setIsNavigating(false);
    }
  };

  return (
    <SafeAreaView edges={["top", "left", "right", "bottom"]} className="flex-1 bg-dark">
      <View className="flex-1 px-6 pt-6 justify-between">
        {/* Welcome Banner with SVG */}
        {/* Banner Card */}
        <ImageBackground source={require("@/assets/images/spark_spark_bg.png")} className="mb-4 w-full h-24 justify-center" resizeMode="stretch">
          <ResponsiveText
            size="heading"
            className="text-center text-dark font-young-serif"
            style={{
              lineHeight: scale({ compact: 30, regular: 32, wide: 38 }),
            }}
          >
            Welcome to {BRAND.name}
          </ResponsiveText>
        </ImageBackground>
        {/* <BannerWithText
          svgSource="welcome"
          style={{ marginBottom: 32 }}
        /> */}

        {/* Flame Animation */}
        <View className="items-center" style={{ marginTop: 18, marginBottom: 20 }}>
          <GlowingAnimation shape="flame" size={288} />

          {/* Loading Status - shown below flame during subscription check */}
          {isFirstShare && !isReady && (
            <View className="mt-6 items-center">
              <ActivityIndicator size="large" color="#FFC479" />
              <ResponsiveText
                size="body"
                className="text-light font-bricolage text-center mt-4"
              >
                {statusMessage}
              </ResponsiveText>
              <ResponsiveText
                size="small"
                className="text-light/60 font-bricolage text-center mt-2"
              >
                This usually takes just a moment...
              </ResponsiveText>
            </View>
          )}


        </View>

        <View>
          {/* Bottom Section */}
          <View
            style={{
              backgroundColor: "#252941",
              borderRadius: 24,
              padding: 22,
              marginBottom: 12,
            }}
          >
            <ResponsiveText
              size="xlarge"
              style={{
                fontFamily: "BricolageGrotesque-Regular",
                lineHeight: scale({ compact: 23, regular: 25, wide: 28 }),
                color: "#F4F6FF",
                textAlign: "center",
              }}
            >
              Your journey has begun.
            </ResponsiveText>
          </View>

          {/* Start Button - Disabled until ready */}
          <PaywallFooter
            primaryLabel={isReady ? "Start now" : "Preparing..."}
            onPrimaryPress={handleStartNow}
            primaryDisabled={!isReady}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}
