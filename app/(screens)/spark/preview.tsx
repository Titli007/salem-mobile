import { View, Pressable, ImageBackground, Modal, Platform, ActionSheetIOS } from "react-native";
import Share from "react-native-share";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { useState, useCallback, useRef } from "react";
import { GlowingAnimation, Button } from "@/components/ui";
import { Ionicons } from "@expo/vector-icons";
import { useUserStore } from "@/stores/userStore";
import ViewShot from "react-native-view-shot";
import { appsFlyerService } from "@/services/appsflyerService";
import { shareTrackingService } from "@/services/shareTrackingService";
import { ScreenHeader } from "@/components/shared/ScreenHeader";
import { ResponsiveText } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { BRAND } from '@/constants/brand';

// Presents the native iOS action sheet asking what to share. Resolves to the
// chosen mode, or null if the user cancels.
function chooseIosShareMode(): Promise<"image" | "link" | null> {
  return new Promise((resolve) => {
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: "Pass this spark",
        message: "What would you like to share?",
        options: ["Spark image", "Spark link", "Cancel"],
        cancelButtonIndex: 2,
      },
      (buttonIndex) => {
        if (buttonIndex === 0) resolve("image");
        else if (buttonIndex === 1) resolve("link");
        else resolve(null);
      }
    );
  });
}

// Share - Spark Preview Screen
export default function SparkPreviewScreen() {
  const { scale } = useResponsiveLayout();
  const { sparkText, reflectionId, storyId } = useLocalSearchParams<{
    sparkText: string;
    reflectionId: string;
    storyId: string;
  }>();
  const [showThankYouModal, setShowThankYouModal] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  // Specifically covers the ViewShot capture() call — rendering the card to an
  // image can take a beat, so we surface "Preparing image…" on the button
  // while it runs (rather than the generic "Sharing…").
  const [isCapturing, setIsCapturing] = useState(false);
  const cardRef = useRef<ViewShot>(null);

  // Get user name from store
  const { user, onboardingData } = useUserStore();
  const userName = user?.name || onboardingData.name || "A friend";
  const userId = user?.id;

  const handleBack = () => {
    router.back();
  };

  const handleClose = () => {
    router.replace("/(main)/reflection" as any);
  };

  const handlePassSpark = useCallback(async () => {
    if (!userId || !reflectionId || !storyId) {
      console.error('[SparkPreview] Missing userId, reflectionId, or storyId');
      return;
    }

    try {
      setIsSharing(true);

      // Generate shortened OneLink URL
      const link = await appsFlyerService.generateShortLink({
        channel: 'direct_share',
        sparkId: storyId,
        sparkText: sparkText || 'A spark of light',
        sharerId: userId,
      });

      // Log share event to backend
      const shareEventId = await shareTrackingService.logShareEvent({
        sparkId: storyId,
        sparkText: sparkText || 'A spark of light',
        onelinkUrl: link,
        shareChannel: 'direct_share',
        sharerUserId: userId,
      });

      // Log to AppsFlyer
      await appsFlyerService.logEvent('share_initiated', {
        spark_id: storyId,
        share_channel: 'direct_share',
        event_id: shareEventId,
      });

      const shareMessage = `I'm passing a spark of light to you ✨\n\nKindle yours here: ${link}`;

      // iOS share targets (WhatsApp, Instagram, …) accept only one item and
      // drop the other, so let the user choose image vs. link instead of
      // silently losing one. Android handles image + caption together fine.
      let shareMode: "image" | "link" | "combined";
      if (Platform.OS === "ios") {
        const choice = await chooseIosShareMode();
        if (!choice) return; // user cancelled the chooser
        shareMode = choice;
      } else {
        shareMode = "combined";
      }

      // Only the image/combined paths need the captured card. Flag the capture
      // window so the button shows "Preparing image…" while ViewShot renders.
      let uri: string | undefined;
      if (shareMode === "link") {
        uri = undefined;
      } else {
        setIsCapturing(true);
        try {
          uri = await cardRef.current?.capture?.();
        } finally {
          setIsCapturing(false);
        }
      }
      if (shareMode !== "link" && !uri) return;

      // `type` is an Android-only hint (ignored on iOS). `failOnCancel: false`
      // stops a dismissed sheet from throwing (react-native-share throws a
      // generic "User did not share" Error our catch would mis-log as an error).
      let shareOptions: Record<string, unknown>;
      if (shareMode === "link") {
        shareOptions = {
          message: shareMessage,
          subject: "A spark of light for you ✨",
          failOnCancel: false,
        };
      } else if (shareMode === "image") {
        shareOptions = {
          url: uri,
          subject: "A spark of light for you ✨",
          failOnCancel: false,
        };
      } else {
        shareOptions = {
          title: "Share your spark",
          message: shareMessage,
          url: uri,
          type: "image/png",
          failOnCancel: false,
        };
      }

      const shareResult = await Share.open(shareOptions as any);

      // Treat a dismissed share sheet as a no-op, not a completion.
      if (shareResult?.dismissedAction) {
        return;
      }

      // Log share completion
      await appsFlyerService.logEvent('share_completed', {
        spark_id: storyId,
        share_channel: 'direct_share',
        share_mode: shareMode,
        event_id: shareEventId,
      });

      setShowThankYouModal(true);
    } catch (err: any) {
      console.error("Share error:", err);
      // Log error to AppsFlyer
      await appsFlyerService.logEvent('share_error', {
        spark_id: storyId,
        error: err.message,
      });
    } finally {
      setIsSharing(false);
    }
  }, [userId, reflectionId, storyId, sparkText]);

  const handleCloseThankYou = () => {
    setShowThankYouModal(false);
    router.replace("/(main)/reflection" as any);
  };

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <View className="flex-1 px-6 pt-6">
        <ScreenHeader
          title="Spark preview"
          onBackPress={handleBack}
          centerTitle
          rightAction="close"
          onRightActionPress={handleClose}
        />

        {/* Capturable Card */}
        <ViewShot
          ref={cardRef}
          options={{ format: "png", quality: 1 }}
          style={{ flex: 1 }}
        >
          {/* Main Content Container */}
          <View
            className="bg-night items-center"
            style={{
              paddingHorizontal: 16,
              paddingBottom: 32,
              gap: 24,
              width: "100%",
              flex: 1,
              borderRadius: 30
            }}
          >
            {/* Orb and App Name */}
            <View className="items-center" style={{ gap: 8, marginTop: 32 }}>
              <GlowingAnimation shape="orb" size={88} />
              <ResponsiveText
                size="body"
                className="text-light font-bricolage text-center"
                style={{
                  lineHeight: scale({ compact: 19, regular: 21, wide: 23 }),
                }}
              >
                {BRAND.name} App
              </ResponsiveText>
            </View>

            {/* Spark Preview Card */}
            <View className="flex-1 w-full justify-center">
              <ImageBackground
                source={require("@/assets/images/spark_preview_bg.png")}
                style={{
                  flex: 1,
                  maxHeight: scale({ compact: 320, regular: 360, wide: 420 }),
                  borderRadius: 24,
                  overflow: "hidden",
                  alignSelf: "stretch",
                  justifyContent: "center",
                  alignItems: "center",
                  paddingHorizontal: 28,
                }}
                imageStyle={{ borderRadius: 24 }}
                resizeMode="cover"
              >
                <ResponsiveText
                  size="heading"
                  className="text-dark font-young-serif text-center"
                  adjustsFontSizeToFit
                  minimumFontScale={0.5}
                  numberOfLines={7}
                  style={{ width: "100%" }}
                >
                  "{sparkText || "May this bring light to your neshama."}"
                </ResponsiveText>
              </ImageBackground>
            </View>

            {/* Attribution */}
            <View className="items-center" style={{ gap: 4 }}>
              <ResponsiveText
                size="body"
                className="text-light font-bricolage text-center"
                style={{
                  lineHeight: scale({ compact: 18, regular: 19, wide: 21 }),
                }}
              >
                This spark was kindled in me{"\n"}— and I'm passing it to you.
              </ResponsiveText>
              <ResponsiveText
                size="xlarge"
                className="text-light font-bricolage text-center"
                style={{
                  lineHeight: scale({ compact: 24, regular: 26, wide: 28 }),
                }}
              >
                {userName}
              </ResponsiveText>
            </View>
          </View>
        </ViewShot>

        {/* Pass Spark Button */}
        <View style={{ marginTop: 16, marginBottom: 24 }}>
          <Button onPress={handlePassSpark} disabled={isSharing}>
            {isCapturing
              ? "Preparing image..."
              : isSharing
                ? "Sharing..."
                : "Pass this spark"}
          </Button>
        </View>
      </View>

      {/* Thank You Modal */}
      <Modal
        visible={showThankYouModal}
        transparent
        animationType="fade"
        onRequestClose={handleCloseThankYou}
      >
        <View className="flex-1 bg-black/50 justify-end pb-8 px-6">
          <View className="bg-night rounded-2xl p-4 flex-row items-center justify-between border border-sky">
            <ResponsiveText
              size="xlarge"
              className="text-light font-bricolage flex-1 mr-4"
            >
              Thank you for passing{"\n"}light forward.
            </ResponsiveText>
            <Pressable
              onPress={handleCloseThankYou}
              className="w-10 h-10 items-center justify-center"
            >
              <Ionicons name="close" size={24} color="#F4F6FF" />
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
