import { View, Pressable, Platform, Linking, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import * as StoreReview from "expo-store-review";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Button, GlowingAnimation, Input } from "@/components/ui";
import { ScreenHeader, ResponsiveText } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { storyFeedbackService } from "@/services/storyFeedbackService";
import { BRAND } from '@/constants/brand';

const REVIEW_STORAGE_KEY = "@neshama_review_state";
const STORY_COMPLETION_STORAGE_KEY = "@neshama_story_completion_state";

interface ReviewState {
  hasReviewed: boolean;
  lastDismissedAt: string | null;
  dismissCount: number;
}

type CompletionState = {
  story_completion_count: number;
  positive_rating_count: number;
  last_feedback_shown_at: string | null;
  store_review_prompt_count: number;
};

const defaultCompletionState: CompletionState = {
  story_completion_count: 0,
  positive_rating_count: 0,
  last_feedback_shown_at: null,
  store_review_prompt_count: 0,
};

const Star = ({ filled, onPress }: { filled: boolean; onPress: () => void }) => {
  return (
    <Pressable onPress={onPress} style={{ padding: 8 }}>
      <ResponsiveText
        size="title"
        style={{
          color: filled ? "#FFC479" : "rgba(244,246,255,0.25)",
        }}
      >
        ★
      </ResponsiveText>
    </Pressable>
  );
};

export default function ReviewScreen() {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { scale } = useResponsiveLayout();
  const { nextAction, reflectionId, completionType } = useLocalSearchParams<{
    nextAction?: "heart" | "spark" | "home";
    reflectionId?: string;
    completionType?: "read" | "listen";
  }>();

  const isFeedbackFlow = Boolean(reflectionId);
  const resolvedCompletionType: "read" | "listen" =
    completionType === "listen" ? "listen" : "read";

  const [rating, setRating] = useState(0);
  const [feedbackText, setFeedbackText] = useState("");
  const [canShowStoreCard, setCanShowStoreCard] = useState(false);
  const [shouldPromptStoreReview, setShouldPromptStoreReview] = useState(false);
  const [step, setStep] = useState<"rating" | "store">(
    isFeedbackFlow ? "rating" : "store",
  );

  useEffect(() => {
    if (!shouldPromptStoreReview) return;

    let isMounted = true;
    const run = async () => {
      try {
        await requestStoreReviewAndTrack(goNextAfterFeedback);
      } catch {
        goNextAfterFeedback();
      } finally {
        if (isMounted) setShouldPromptStoreReview(false);
      }
    };

    void run();

    return () => {
      isMounted = false;
    };
  }, [shouldPromptStoreReview]);

  useEffect(() => {
    if (!isFeedbackFlow) return;
    if (rating < 4) {
      setCanShowStoreCard(false);
      return;
    }

    let isMounted = true;
    const run = async () => {
      try {
        const stored = await AsyncStorage.getItem(STORY_COMPLETION_STORAGE_KEY);
        const current: CompletionState = stored
          ? JSON.parse(stored)
          : defaultCompletionState;

        const nextPositive = (current.positive_rating_count || 0) + 1;
        const storePromptCount = current.store_review_prompt_count || 0;
        const eligible = nextPositive >= 2 && storePromptCount < 3;
        if (isMounted) setCanShowStoreCard(eligible);
      } catch {
        if (isMounted) setCanShowStoreCard(false);
      }
    };

    void run();

    return () => {
      isMounted = false;
    };
  }, [isFeedbackFlow, rating]);

  const goNext = () => {
    if (!nextAction) {
      router.back();
      return;
    }

    if (nextAction === "heart") {
      router.push("/(sharing)/recording" as any);
      return;
    }

    if (nextAction === "spark") {
      router.push({
        pathname: "/(screens)/spark/selection" as any,
        params: { reflectionId: reflectionId ?? "" },
      });
      return;
    }

    router.replace("/(main)" as any);
  };

  const goNextAfterFeedback = () => {
    if (nextAction !== "home") {
      goNext();
      return;
    }

    if (!reflectionId) {
      goNext();
      return;
    }

    Alert.alert(
      "Share a spark of light",
      "Would you like to share a spark of light before heading home?",
      [
        {
          text: "Not now",
          style: "cancel",
          onPress: () => {
            goNext();
          },
        },
        {
          text: "Share a spark of light",
          onPress: () => {
            router.push({
              pathname: "/(screens)/spark/selection" as any,
              params: { reflectionId: reflectionId ?? "" },
            });
          },
        },
      ],
    );
  };

  const handleBack = () => {
    goNext();
  };

  const handleClose = async () => {
    await handleMaybeLater();
  };

  const handleMaybeLater = async () => {
    try {
      // Get current state
      const stored = await AsyncStorage.getItem(REVIEW_STORAGE_KEY);
      const currentState: ReviewState = stored
        ? JSON.parse(stored)
        : { hasReviewed: false, lastDismissedAt: null, dismissCount: 0 };

      // Update dismiss state - will show again in 14 days
      const newState: ReviewState = {
        ...currentState,
        lastDismissedAt: new Date().toISOString(),
        dismissCount: currentState.dismissCount + 1,
      };

      await AsyncStorage.setItem(REVIEW_STORAGE_KEY, JSON.stringify(newState));
    } catch (error) {
      console.error("Failed to save review dismiss state:", error);
    }

    goNext();
  };

  const handleSubmitRating = async () => {
    if (!reflectionId) {
      goNext();
      return;
    }

    if (rating < 1 || rating > 5) {
      Alert.alert("How did this feel?", "Please choose a star rating.");
      return;
    }

    const isLow = rating <= 3;
    const isHigh = rating >= 4;

    if (isLow && feedbackText.trim().length === 0) {
      Alert.alert(
        "What could feel better?",
        "Please add a short note so we can improve.",
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const stored = await AsyncStorage.getItem(STORY_COMPLETION_STORAGE_KEY);
      const current: CompletionState = stored
        ? JSON.parse(stored)
        : defaultCompletionState;

      const nextBase: CompletionState = {
        ...current,
        last_feedback_shown_at: new Date().toISOString(),
      };

      await storyFeedbackService.submit({
        reflectionId,
        rating,
        feedbackText: isLow ? feedbackText.trim() : null,
        completionType: resolvedCompletionType,
      });

      if (isLow) {
        await AsyncStorage.setItem(
          STORY_COMPLETION_STORAGE_KEY,
          JSON.stringify(nextBase),
        );
        goNextAfterFeedback();
        return;
      }

      if (isHigh) {
        const nextPositive = (current.positive_rating_count || 0) + 1;
        const storePromptCount = current.store_review_prompt_count || 0;

        const next: CompletionState = {
          ...nextBase,
          positive_rating_count: nextPositive,
        };

        await AsyncStorage.setItem(
          STORY_COMPLETION_STORAGE_KEY,
          JSON.stringify(next),
        );

        const canPromptStoreReview = nextPositive >= 2 && storePromptCount < 3;
        if (!canPromptStoreReview) {
          Alert.alert(
            "Thank you",
            "Thank you for sharing that. We're grateful you're here.",
          );
          goNextAfterFeedback();
          return;
        }

        setShouldPromptStoreReview(true);
        return;
      }

      await AsyncStorage.setItem(
        STORY_COMPLETION_STORAGE_KEY,
        JSON.stringify(nextBase),
      );
      goNext();
    } catch (error: any) {
      Alert.alert("Error", error?.message || "Failed to submit feedback");
      goNext();
    } finally {
      setIsSubmitting(false);
    }
  };

  const requestStoreReviewAndTrack = async (onDismiss?: () => void) => {
    // Check if store review is available
    const isAvailable = await StoreReview.isAvailableAsync();

    if (isAvailable) {
      // Use native in-app review
      await StoreReview.requestReview();

      // Dismiss immediately after the native modal is triggered.
      (onDismiss ?? goNext)();

      void (async () => {
        try {
          const stored = await AsyncStorage.getItem(STORY_COMPLETION_STORAGE_KEY);
          const current: CompletionState = stored
            ? JSON.parse(stored)
            : defaultCompletionState;
          const next: CompletionState = {
            ...current,
            store_review_prompt_count:
              (current.store_review_prompt_count || 0) + 1,
          };
          await AsyncStorage.setItem(
            STORY_COMPLETION_STORAGE_KEY,
            JSON.stringify(next),
          );
        } catch {
          // ignore
        }

        try {
          const stored = await AsyncStorage.getItem(REVIEW_STORAGE_KEY);
          const currentState: ReviewState = stored
            ? JSON.parse(stored)
            : { hasReviewed: false, lastDismissedAt: null, dismissCount: 0 };

          const newState: ReviewState = {
            ...currentState,
            hasReviewed: true,
          };

          await AsyncStorage.setItem(
            REVIEW_STORAGE_KEY,
            JSON.stringify(newState),
          );
        } catch {
          // ignore
        }
      })();

      return;
    }

    // Fallback to store URL if in-app review not available
    const storeUrl = Platform.select({
      ios: "https://apps.apple.com/app/idYOUR_APP_ID?action=write-review",
      android: "https://play.google.com/store/apps/details?id=YOUR_PACKAGE_NAME",
      default: null,
    });

    if (!storeUrl) {
      Alert.alert("Not Available", "Reviews are not available on this platform.");
      return;
    }

    Alert.alert(
      "Open App Store",
      "We'll take you to the app store to leave a review.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Go to Store",
          onPress: async () => {
            const stored = await AsyncStorage.getItem(REVIEW_STORAGE_KEY);
            const currentState: ReviewState = stored
              ? JSON.parse(stored)
              : { hasReviewed: false, lastDismissedAt: null, dismissCount: 0 };

            const newState: ReviewState = {
              ...currentState,
              hasReviewed: true,
            };

            await AsyncStorage.setItem(REVIEW_STORAGE_KEY, JSON.stringify(newState));
            await Linking.openURL(storeUrl);

            try {
              const stored = await AsyncStorage.getItem(
                STORY_COMPLETION_STORAGE_KEY,
              );
              const current: CompletionState = stored
                ? JSON.parse(stored)
                : defaultCompletionState;
              const next: CompletionState = {
                ...current,
                store_review_prompt_count:
                  (current.store_review_prompt_count || 0) + 1,
              };
              await AsyncStorage.setItem(
                STORY_COMPLETION_STORAGE_KEY,
                JSON.stringify(next),
              );
            } catch {
              // ignore
            }

            (onDismiss ?? goNext)();
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <View className="flex-1 px-6 pt-4">
        {/* <ScreenHeader
          title={isFeedbackFlow && step === "rating" ? "" : `Review ${BRAND.name}`}
          onBackPress={handleBack}
          rightAction="close"
          onRightActionPress={handleClose}
        /> */}

        {isFeedbackFlow && step === "rating" ? (
          <>
            <View className="items-center" style={{ marginTop: 10 }}>
              <GlowingAnimation shape="orb" size={140} />
            </View>

            <ResponsiveText
              size="title"
              className="text-peach text-center font-young-serif"
              style={{ marginTop: 26 }}
              lineHeightRatio={1.18}
            >
              How did this feel?
            </ResponsiveText>

            <ResponsiveText size="body" className="text-light/80 text-center font-young-serif">
              Your feedback helps us grow
            </ResponsiveText>

            <View className="flex-row justify-center" style={{ marginTop: 18 }}>
              {[1, 2, 3, 4, 5].map((value) => (
                <Star
                  key={value}
                  filled={value <= rating}
                  onPress={() => setRating(value)}
                />
              ))}
            </View>

            {rating > 0 && rating <= 3 ? (
              <View style={{ marginTop: 18 }}>
                <ResponsiveText
                  size="body"
                  className="text-light/80 font-bricolage"
                  style={{ marginBottom: 10 }}
                >
                  What could feel better?
                </ResponsiveText>
                <Input
                  value={feedbackText}
                  onChangeText={setFeedbackText}
                  placeholder="A quick note..."
                  multiline
                  style={{ minHeight: 110, textAlignVertical: "top" } as any}
                />
              </View>
            ) : null}

            {rating >= 4 && canShowStoreCard ? (
              <View
                className="bg-night"
                style={{
                  borderRadius: 22,
                  paddingVertical: 18,
                  paddingHorizontal: 16,
                  marginTop: 18,
                  gap: 14,
                }}
              >
                <ResponsiveText
                  size="body"
                  className="text-peach text-center font-bricolage-semibold"
                  lineHeightRatio={1.25}
                >
                  We're so glad. Would you share{"\n"}this light with others?
                </ResponsiveText>

                <Button
                  onPress={() => void handleSubmitRating()}
                  disabled={isSubmitting}
                  loading={isSubmitting}
                  color="peach"
                >
                  Rate on App Store
                </Button>

                <Pressable
                  onPress={handleMaybeLater}
                  className="items-center"
                  style={{ paddingVertical: 4 }}
                >
                  <ResponsiveText size="body" className="text-light/60 font-bricolage">
                    Maybe later
                  </ResponsiveText>
                </Pressable>
              </View>
            ) : null}

            {rating >= 4 && !canShowStoreCard ? (
              <View
                className="bg-night"
                style={{
                  borderRadius: 22,
                  paddingVertical: 18,
                  paddingHorizontal: 16,
                  marginTop: 18,
                  gap: 10,
                }}
              >
                <ResponsiveText
                  size="body"
                  className="text-peach text-center font-bricolage-semibold"
                  lineHeightRatio={1.25}
                >
                  Thank you.
                </ResponsiveText>
                <ResponsiveText
                  size="small"
                  className="text-light/75 text-center font-bricolage"
                  style={{
                    lineHeight: scale({ compact: 17, regular: 18, wide: 20 }),
                  }}
                >
                  We're grateful you're here.
                </ResponsiveText>
              </View>
            ) : null}

            <View className="flex-1" />

            {rating > 0 && rating <= 3 ? (
              <View style={{ gap: 12, marginBottom: 24 }}>
                <Button
                  onPress={() => void handleSubmitRating()}
                  disabled={isSubmitting}
                  loading={isSubmitting}
                >
                  Continue
                </Button>
                <Pressable
                  onPress={handleMaybeLater}
                  className="items-center"
                  style={{ paddingVertical: 10 }}
                >
                  <ResponsiveText
                    size="subheading"
                    className="text-sky font-bricolage"
                  >
                    Skip
                  </ResponsiveText>
                </Pressable>
              </View>
            ) : null}

            {rating >= 4 && !canShowStoreCard ? (
              <View style={{ gap: 12, marginBottom: 24 }}>
                <Button
                  onPress={() => void handleSubmitRating()}
                  disabled={isSubmitting}
                  loading={isSubmitting}
                >
                  Continue
                </Button>
              </View>
            ) : null}
          </>
        ) : (
          <>
            <ResponsiveText
              size="title"
              className="text-peach text-center font-young-serif"
              lineHeightRatio={1.25}
            >
              Your Journey,{"\n"}Your Voice
            </ResponsiveText>

            <View
              className="bg-night items-center justify-center"
              style={{
                borderRadius: 30,
                paddingVertical: 24,
                paddingHorizontal: 16,
                marginTop: 24,
                gap: 8,
              }}
            >
              <ResponsiveText
                size="xlarge"
                className="text-light font-bricolage text-center"
                style={{
                  lineHeight: scale({ compact: 24, regular: 26, wide: 28 }),
                }}
              >
                We're so grateful you're here — and we'd love to hear how {BRAND.name} has touched your life.
              </ResponsiveText>
            </View>

            <View className="items-center" style={{ marginTop: 40 }}>
              <GlowingAnimation shape="orb" size={160} />
            </View>

            <View className="flex-1" />

            <Pressable onPress={handleMaybeLater} className="items-center mb-4">
              <ResponsiveText
                size="subheading"
                className="text-sky font-bricolage"
                style={{
                  lineHeight: scale({ compact: 20, regular: 22, wide: 24 }),
                }}
              >
                Maybe later
              </ResponsiveText>
            </Pressable>

            <View
              className="items-center"
              style={{ marginTop: 16, marginBottom: 24 }}
            >
              <ResponsiveText
                size="body"
                className="text-light font-bricolage text-center"
                lineHeightRatio={1.19}
              >
                This isn't a demand — it's a thank you.{"\n"}Let's keep it warm, humble, and human.{"\n"}Huge thanks — you're building{"\n"}something beautiful.
              </ResponsiveText>
            </View>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}
