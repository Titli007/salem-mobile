/**
 * Onboarding · Path Goal
 *
 * Inserted between `challenges.tsx` and `inspiration.tsx` per the Path v0.1
 * spec (§10a). Lets the user pick a 7-day intention from a chip list, type a
 * custom intention ("Something else…"), or skip.
 *
 * Phase 1: persists `pathIntention` + `pathIntentionKind` to the user store
 * and routes forward to `inspiration`. The actual `create-path` API call
 * lands in Phase 3 — at that point this screen will fire-and-forget the
 * call on Continue while keeping the same routing behavior.
 */

import { useMemo, useState } from "react";
import {
  Image,
  Keyboard,
  Pressable,
  ScrollView,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { Chip } from "@/components/ui";
import { ResponsiveText } from "@/components/shared";
import { OnboardingFooter } from "@/components/onboarding/OnboardingFooter";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import {
  PATH_GOAL_OPTIONS,
  PATH_INTENTION_MAX_LENGTH,
} from "@/constants/path";
import { useNavigationGuard } from "@/hooks/useNavigationGuard";
import { usePathStore } from "@/stores/pathStore";
import { useUserStore } from "@/stores/userStore";

const NEXT_ROUTE = "/(onboarding)/inspiration";

export default function PathGoalScreen() {
  const { scale, isCompactHeight } = useResponsiveLayout();
  const { onboardingData, setOnboardingData, setOnboardingStep } =
    useUserStore();
  const { protectNavigation } = useNavigationGuard();

  const initialChipId = useMemo(() => {
    const stored = onboardingData.pathIntention;
    if (!stored || onboardingData.pathIntentionKind === "custom") return null;
    return PATH_GOAL_OPTIONS.find((o) => o.id === stored)?.id ?? null;
  }, [onboardingData.pathIntention, onboardingData.pathIntentionKind]);

  const initialCustomText = useMemo(
    () =>
      onboardingData.pathIntentionKind === "custom"
        ? onboardingData.pathIntention ?? ""
        : "",
    [onboardingData.pathIntention, onboardingData.pathIntentionKind],
  );

  const [selectedChipId, setSelectedChipId] = useState<string | null>(
    initialChipId,
  );
  const [showCustom, setShowCustom] = useState(
    onboardingData.pathIntentionKind === "custom",
  );
  const [customText, setCustomText] = useState(initialCustomText);

  const trimmedCustom = customText.trim();
  const isCustomValid =
    trimmedCustom.length > 0 &&
    trimmedCustom.length <= PATH_INTENTION_MAX_LENGTH;

  const canContinue = showCustom
    ? isCustomValid
    : Boolean(selectedChipId) && selectedChipId !== "else";

  const handleSelectChip = (id: string) => {
    if (id === "else") {
      setShowCustom(true);
      setSelectedChipId(id);
      return;
    }
    setShowCustom(false);
    setSelectedChipId(id);
  };

  const handleContinue = protectNavigation(() => {
    if (showCustom) {
      if (!isCustomValid) return;
      setOnboardingData({
        pathIntention: trimmedCustom,
        pathIntentionKind: "custom",
      });
    } else {
      const option = PATH_GOAL_OPTIONS.find((o) => o.id === selectedChipId);
      if (!option || option.isCustom) return;
      setOnboardingData({
        pathIntention: option.id,
        pathIntentionKind: "chip",
      });
    }
    setOnboardingStep(7); // Moving to step 7 (inspiration)
    router.push(NEXT_ROUTE as any);
  });

  const handleSkip = protectNavigation(() => {
    setOnboardingData({
      pathIntention: undefined,
      pathIntentionKind: undefined,
    });
    // Mark the Path as dismissed so the home center-card resolves to
    // `when_youre_ready` ("Begin a 7-day Path whenever a question is calling")
    // instead of the default `begin_a_path`. Matches the flow shown to users
    // who skip from Home — onboarding-skip should behave the same way.
    usePathStore.getState().markDismissed();
    setOnboardingStep(7);
    router.push(NEXT_ROUTE as any);
  });

  const handleBack = () => {
    if (showCustom) {
      // Step out of custom variant first; pressing back again leaves the screen.
      setShowCustom(false);
      setSelectedChipId(null);
      return;
    }
    router.back();
  };

  return (
    <SafeAreaView className="flex-1 bg-dark">
      {/* No KeyboardAvoidingView — bottom CTAs stay pinned even with the
          keyboard open. TouchableWithoutFeedback lets tap-outside dismiss
          the keyboard (Android doesn't do this by default). */}
      <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
        <View className="flex-1 px-6 pt-4">
          {/* Header */}
          <View className="flex-row items-center justify-between mb-8">
            <Pressable
              onPress={handleBack}
              accessibilityRole="button"
              accessibilityLabel="Go back"
              className="w-11 h-11 rounded-full bg-night items-center justify-center"
            >
              <Image
                source={require("@/assets/icons/Back_Button.png")}
                className="w-11 h-11"
                resizeMode="contain"
              />
            </Pressable>
          </View>

          {/* Question — lineHeight ~1.4× the title size so Young Serif's tall
              caps aren't clipped at the top on iOS. */}
          <ResponsiveText
            size="title"
            className="text-peach font-young-serif mb-3"
            style={{
              lineHeight: scale({ compact: 40, regular: 46, wide: 50 }),
            }}
          >
            What do you want{"\n"}to walk toward?
          </ResponsiveText>
          <ResponsiveText
            size="body"
            className="text-light/70 font-bricolage italic"
            style={{
              marginBottom: 22,
              lineHeight: scale({ compact: 20, regular: 22, wide: 24 }),
            }}
          >
            {showCustom
              ? "In your own words. One sentence."
              : "A 7-day Path will arc from your answer.\nYou can also skip this and choose later."}
          </ResponsiveText>

          {showCustom ? (
            <ScrollView
              className="flex-1"
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <View
                className="bg-night rounded-3xl"
                style={{
                  borderWidth: 1,
                  borderColor: "rgba(244,246,255,0.08)",
                  paddingHorizontal: 18,
                  paddingVertical: 16,
                  minHeight: isCompactHeight ? 92 : 120,
                }}
              >
                <TextInput
                  value={customText}
                  onChangeText={(text) => {
                    // Treat the Return key as Done on multiline (Android's
                    // multiline TextInput inserts a literal newline regardless
                    // of returnKeyType; iOS's onSubmitEditing fires below).
                    if (text.endsWith("\n")) {
                      Keyboard.dismiss();
                      return;
                    }
                    if (text.length <= PATH_INTENTION_MAX_LENGTH) {
                      setCustomText(text);
                    } else {
                      setCustomText(text.slice(0, PATH_INTENTION_MAX_LENGTH));
                    }
                  }}
                  placeholder="Be more present at Friday dinner with my family"
                  placeholderTextColor="rgba(244,246,255,0.4)"
                  multiline
                  textAlignVertical="top"
                  selectionColor="#95DCFF"
                  autoFocus
                  maxLength={PATH_INTENTION_MAX_LENGTH}
                  returnKeyType="done"
                  onSubmitEditing={Keyboard.dismiss}
                  blurOnSubmit
                  style={{
                    color: "#F4F6FF",
                    fontSize: scale({ compact: 15, regular: 16, wide: 17 }),
                    lineHeight: scale({ compact: 20, regular: 22, wide: 24 }),
                    minHeight: isCompactHeight ? 60 : 80,
                    fontFamily: "BricolageGrotesque-Regular",
                  }}
                  accessibilityLabel="Path intention"
                />
              </View>
              <ResponsiveText
                size="caption"
                className="font-bricolage"
                style={{
                  textAlign: "right",
                  color: "#9E9E9E",
                  marginTop: 6,
                  marginBottom: 20,
                }}
              >
                {customText.length} / {PATH_INTENTION_MAX_LENGTH}
              </ResponsiveText>

              <View
                className="rounded-2xl"
                style={{
                  backgroundColor: "rgba(255, 196, 121, 0.06)",
                  borderLeftWidth: 3,
                  borderLeftColor: "#FFC479",
                  paddingHorizontal: 14,
                  paddingVertical: 12,
                }}
              >
                <ResponsiveText
                  size="tabLabel"
                  className="font-bricolage-semibold uppercase text-peach"
                  style={{
                    letterSpacing: 0.6,
                    marginBottom: 6,
                  }}
                >
                  What happens next
                </ResponsiveText>
                <ResponsiveText
                  size="small"
                  className="font-bricolage text-light/85 italic"
                  style={{
                    lineHeight: scale({ compact: 18, regular: 19, wide: 21 }),
                  }}
                >
                  Your Path begins on Day 1. Each morning we’ll send one story
                  chosen for your journey. Nothing in between.
                </ResponsiveText>
              </View>
            </ScrollView>
          ) : (
            <ScrollView
              className="flex-1"
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <View className="gap-4">
                {PATH_GOAL_OPTIONS.map((option) => (
                  <Chip
                    key={option.id}
                    label={option.label}
                    selected={selectedChipId === option.id}
                    onToggle={() => handleSelectChip(option.id)}
                    fullWidth
                  />
                ))}
              </View>
            </ScrollView>
          )}

          <OnboardingFooter
            primaryLabel={showCustom ? "Begin my Path" : "Continue"}
            onPrimaryPress={handleContinue}
            primaryDisabled={!canContinue}
            secondaryLabel="Skip — set up later"
            onSecondaryPress={handleSkip}
            secondaryPlacement="below"
          />
        </View>
      </TouchableWithoutFeedback>
    </SafeAreaView>
  );
}
