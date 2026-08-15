import { View, Pressable, Animated } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Button, GlowingAnimation } from "@/components/ui";
import { ResponsiveText } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";

const STORY_COMPLETION_STORAGE_KEY = "@neshama_story_completion_state";

type CompletionType = "read" | "listen";

type CompletionState = {
  story_completion_count: number;
  story_completion_counts_by_reflection?: Record<string, number>;
  positive_rating_count: number;
  last_feedback_shown_at: string | null;
  store_review_prompt_count: number;
};

const defaultState: CompletionState = {
  story_completion_count: 0,
  story_completion_counts_by_reflection: {},
  positive_rating_count: 0,
  last_feedback_shown_at: null,
  store_review_prompt_count: 0,
};

export default function StoryCompleteCelebrationScreen() {
  const { scale } = useResponsiveLayout();
  const { reflectionId, completionType } = useLocalSearchParams<{
    reflectionId: string;
    completionType: CompletionType;
  }>();

  const [completionCount, setCompletionCount] = useState<number | null>(null);

  const orbScale = useRef(new Animated.Value(1)).current;
  const orbPulseAnimationRef = useRef<Animated.CompositeAnimation | null>(null);
  const contentOpacity = useRef(new Animated.Value(0)).current;
  const cta1TranslateY = useRef(new Animated.Value(28)).current;
  const cta2TranslateY = useRef(new Animated.Value(28)).current;
  const cta3TranslateY = useRef(new Animated.Value(28)).current;
  const cta1Opacity = useRef(new Animated.Value(0)).current;
  const cta2Opacity = useRef(new Animated.Value(0)).current;
  const cta3Opacity = useRef(new Animated.Value(0)).current;

  const resolvedCompletionType: CompletionType =
    completionType === "listen" ? "listen" : "read";

  const initialDelayMs = resolvedCompletionType === "listen" ? 0 : 1500;

  useEffect(() => {
    const run = async () => {
      try {
        const stored = await AsyncStorage.getItem(STORY_COMPLETION_STORAGE_KEY);
        const current: CompletionState = stored ? JSON.parse(stored) : defaultState;
        const reflectionKey = reflectionId || "unknown";
        const currentByReflection = current.story_completion_counts_by_reflection || {};
        const nextCountForReflection = (currentByReflection[reflectionKey] || 0) + 1;
        const nextCount = (current.story_completion_count || 0) + 1;
        const next: CompletionState = {
          ...current,
          story_completion_count: nextCount,
          story_completion_counts_by_reflection: {
            ...currentByReflection,
            [reflectionKey]: nextCountForReflection,
          },
        };
        await AsyncStorage.setItem(STORY_COMPLETION_STORAGE_KEY, JSON.stringify(next));
        setCompletionCount(nextCountForReflection);
        console.log("[StoryComplete] story_completion_count ->", nextCount);
        console.log(
          "[StoryComplete] story_completion_counts_by_reflection ->",
          reflectionKey,
          nextCountForReflection,
        );
      } catch {
        setCompletionCount(1);
        console.log("[StoryComplete] story_completion_count ->", 1);
      }

      const introAnimation = Animated.sequence([
        Animated.delay(initialDelayMs),
        Animated.sequence([
          Animated.timing(orbScale, { toValue: 1.1, duration: 400, useNativeDriver: true }),
          Animated.timing(orbScale, { toValue: 1, duration: 450, useNativeDriver: true }),
        ]),
        Animated.timing(contentOpacity, { toValue: 1, duration: 500, useNativeDriver: true }),
        Animated.stagger(200, [
          Animated.parallel([
            Animated.timing(cta1Opacity, { toValue: 1, duration: 350, useNativeDriver: true }),
            Animated.timing(cta1TranslateY, { toValue: 0, duration: 350, useNativeDriver: true }),
          ]),
          Animated.parallel([
            Animated.timing(cta2Opacity, { toValue: 1, duration: 350, useNativeDriver: true }),
            Animated.timing(cta2TranslateY, { toValue: 0, duration: 350, useNativeDriver: true }),
          ]),
          Animated.parallel([
            Animated.timing(cta3Opacity, { toValue: 1, duration: 350, useNativeDriver: true }),
            Animated.timing(cta3TranslateY, { toValue: 0, duration: 350, useNativeDriver: true }),
          ]),
        ]),
      ]);

      introAnimation.start(({ finished }) => {
        if (!finished) return;

        orbPulseAnimationRef.current = Animated.loop(
          Animated.sequence([
            Animated.timing(orbScale, {
              toValue: 1.03,
              duration: 900,
              useNativeDriver: true,
            }),
            Animated.timing(orbScale, {
              toValue: 1,
              duration: 900,
              useNativeDriver: true,
            }),
          ]),
        );

        orbPulseAnimationRef.current.start();
      });
    };

    void run();

    return () => {
      orbPulseAnimationRef.current?.stop();
      orbPulseAnimationRef.current = null;
    };
  }, [
    contentOpacity,
    cta1Opacity,
    cta1TranslateY,
    cta2Opacity,
    cta2TranslateY,
    cta3Opacity,
    cta3TranslateY,
    initialDelayMs,
    orbScale,
  ]);

  const shouldShowFeedbackForCount = (count: number) => {
    if (!count) return false;
    if (count === 1) return false;
    if (count === 2) return true;
    return count >= 3 && (count - 3) % 5 === 0;
  };

  const getCompletionCountForGating = async () => {
    if (completionCount != null) return completionCount;

    try {
      const stored = await AsyncStorage.getItem(STORY_COMPLETION_STORAGE_KEY);
      const current: CompletionState = stored ? JSON.parse(stored) : defaultState;
      const reflectionKey = reflectionId || "unknown";
      const currentByReflection = current.story_completion_counts_by_reflection || {};
      return currentByReflection[reflectionKey] || 0;
    } catch {
      return 0;
    }
  };

  const goNext = async (nextAction: "heart" | "spark" | "home") => {
    const countForGating = await getCompletionCountForGating();
    const shouldShowFeedback = shouldShowFeedbackForCount(countForGating);

    console.log("[StoryComplete] feedback gating", {
      nextAction,
      countForGating,
      shouldShowFeedback,
    });

    if (shouldShowFeedback) {
      router.push({
        pathname: "/(screens)/review" as any,
        params: {
          nextAction,
          reflectionId: reflectionId ?? "",
          completionType: resolvedCompletionType,
        },
      });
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

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <View className="flex-1 px-6 pt-6">
        <View className="items-center" style={{ marginTop: 16 }}>
          <Animated.View style={{ transform: [{ scale: orbScale }] }}>
            <GlowingAnimation shape="orb" size={220} />
          </Animated.View>
        </View>

        <Animated.View style={{ opacity: contentOpacity, marginTop: 32 }}>
          <ResponsiveText
            size="title"
            className="text-peach text-center font-young-serif"
            style={{
              lineHeight: scale({ compact: 36, regular: 40, wide: 44 }),
            }}
          >
            A moment of light
          </ResponsiveText>
          <ResponsiveText
            size="subheading"
            className="text-light/80 text-center font-bricolage"
            style={{
              lineHeight: scale({ compact: 22, regular: 24, wide: 26 }),
              marginTop: 10,
            }}
          >
            You just sat with an ancient story.
            {"\n"}That takes courage.
          </ResponsiveText>
        </Animated.View>

        <View className="flex-1" />

        <View style={{ gap: 12, marginBottom: 24 }}>
          <Animated.View style={{ opacity: cta1Opacity, transform: [{ translateY: cta1TranslateY }] }}>
            <Button variant="primary" color="peach" onPress={() => void goNext("heart")}>Share what's on your heart</Button>
          </Animated.View>

          <Animated.View style={{ opacity: cta2Opacity, transform: [{ translateY: cta2TranslateY }] }}>
            <Button variant="secondary" color="sky" onPress={() => void goNext("spark")}>Share a spark of light</Button>
          </Animated.View>

          <Animated.View style={{ opacity: cta3Opacity, transform: [{ translateY: cta3TranslateY }] }}>
            <Pressable
              onPress={() => void goNext("home")}
              className="items-center"
              style={{ paddingVertical: 10 }}
            >
              <ResponsiveText
                size="subheading"
                className="text-sky font-bricolage"
              >
                Return home
              </ResponsiveText>
            </Pressable>
          </Animated.View>
        </View>
      </View>
    </SafeAreaView>
  );
}
