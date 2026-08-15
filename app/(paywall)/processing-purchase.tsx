import { View, Text, Alert, Linking } from "react-native";
import { router, useLocalSearchParams, Href } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useEffect, useRef, useState } from "react";
import { GlowingAnimation, Button } from "@/components/ui";
import { ResponsiveText } from "@/components/shared";
import { useSubscription } from "@/hooks/useSubscription";
import { useUserStore } from "@/stores/userStore";
import { clientLogService } from "@/services/clientLogService";
import { BRAND } from "@/constants/brand";

const LONG_WAIT_MS = 5 * 60 * 1000;

export default function ProcessingPurchaseScreen() {
  const params = useLocalSearchParams<{ isFirstShare?: string }>();
  const isFirstShare = params.isFirstShare === "true";

  const user = useUserStore((s) => s.user);
  const { hasActiveSubscription, restore, isLoading } = useSubscription();

  const hasNavigated = useRef(false);
  const [showLongWaitMessage, setShowLongWaitMessage] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);

  const navigateToWelcome = (reason: "listener" | "restore") => {
    if (hasNavigated.current) return;
    hasNavigated.current = true;

    void clientLogService.log({
      level: "info",
      event: "processing_purchase_navigation",
      message: `Pending purchase resolved via ${reason}, navigating to welcome`,
      tag: "processing-purchase",
      context: { isFirstShare, reason },
    });

    const target = isFirstShare
      ? "/(paywall)/welcome?isFirstShare=true"
      : "/(paywall)/welcome";
    router.replace(target as Href);
  };

  useEffect(() => {
    void clientLogService.log({
      level: "info",
      event: "processing_purchase_screen_mounted",
      message: "User is waiting for bank to confirm pending purchase",
      tag: "processing-purchase",
      context: { isFirstShare },
    });

    const timer = setTimeout(() => setShowLongWaitMessage(true), LONG_WAIT_MS);
    return () => clearTimeout(timer);
  }, [isFirstShare]);

  // The customerInfoUpdate listener in SubscriptionProvider feeds setCustomerInfo,
  // which (via the in-flight guard) flips hasActiveSubscription as soon as the
  // bank confirms the capture. This effect is the auto-unlock path.
  useEffect(() => {
    if (hasActiveSubscription) {
      navigateToWelcome("listener");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasActiveSubscription]);

  const handleRestore = async () => {
    if (!user?.id) {
      Alert.alert("Sign in required", "Please sign in to restore purchases.");
      return;
    }

    setIsRestoring(true);
    void clientLogService.log({
      level: "info",
      event: "processing_purchase_restore_pressed",
      message: "Restore Purchase pressed from processing-purchase screen",
      tag: "processing-purchase",
      context: { isFirstShare },
    });

    try {
      const success = await restore(user.id);
      if (success) {
        // restore() sets customerInfo and the listener-driven effect will
        // navigate, but call it directly too so the user gets immediate feedback.
        navigateToWelcome("restore");
      } else {
        Alert.alert(
          "Not confirmed yet",
          "Your bank hasn't confirmed the purchase yet. Please try again in a few minutes.",
        );
      }
    } finally {
      setIsRestoring(false);
    }
  };

  const handleContactSupport = () => {
    const subject = encodeURIComponent("Pending purchase — need help");
    const body = encodeURIComponent(
      `Hi Shalem team,\n\nMy purchase has been pending for a while and I need help unlocking the app.\n\nUser ID: ${user?.id ?? "(not signed in)"}\n`,
    );
    Linking.openURL(`mailto:${BRAND.supportEmail}?subject=${subject}&body=${body}`).catch(() => {
      Alert.alert("Contact support", `Email us at ${BRAND.supportEmail}`);
    });
  };

  // Always-visible copy on the waiting screen
  const headline = "Confirming your purchase";
  const baseBody =
    "Google Play has accepted your payment and is waiting for your bank to confirm. This usually takes seconds — but some debit cards (Revolut, Wise, and similar neobanks) can take a few minutes.";
  const longWaitBody =
    "Still waiting on your bank to confirm the payment. This is sometimes slow for debit cards from neobanks (Revolut, Wise, etc). Tap Restore Purchase to check again, or contact support if you've been charged.";

  return (
    <SafeAreaView edges={["top", "left", "right", "bottom"]} className="flex-1 bg-dark">
      <View className="flex-1 px-6 justify-between">
        <View className="flex-1 items-center justify-center">
          <GlowingAnimation shape="flame" size={240} />

          <ResponsiveText size="heading" className="mt-8 font-bricolage-bold text-light text-center">
            {headline}
          </ResponsiveText>

          <ResponsiveText
            size="body"
            className="mt-4 font-bricolage text-light/80 text-center"
          >
            {showLongWaitMessage ? longWaitBody : baseBody}
          </ResponsiveText>
        </View>

        <View className="pb-4" style={{ gap: 12 }}>
          <Button
            variant="primary"
            color="sky"
            onPress={handleRestore}
            loading={isRestoring || isLoading}
          >
            Restore Purchase
          </Button>

          {showLongWaitMessage && (
            <Button
              variant="tertiary"
              color="light"
              onPress={handleContactSupport}
            >
              Contact support
            </Button>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}
