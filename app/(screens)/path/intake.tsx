/**
 * Path Intake (in-app)
 *
 * Modal-style screen reached when the user taps "Begin a Path" / "Choose a
 * new intention" on the home screen. Same UX as the onboarding `path-goal`
 * custom-text variant, but framed as a modal (close button, no skip link).
 *
 * Phase 1: validates the intention locally, persists to `pathStore` via
 * a mock active path, and navigates to `confirm`. Phase 3 will replace the
 * mock-and-route with a real `pathService.createPath()` call.
 */

import { useState } from "react";
import {
  Keyboard,
  Pressable,
  ScrollView,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

import { Button } from "@/components/ui";
import { ResponsiveText } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import {
  PATH_INTAKE_PLACEHOLDER,
  PATH_INTENTION_MAX_LENGTH,
  PATH_TOTAL_DAYS,
} from "@/constants/path";
import { pathService } from "@/services/pathService";
import { usePathStore } from "@/stores/pathStore";
import type { CreatePathErrorCode } from "@/types/path";
import {
  looksNonEnglish,
  presentPathIntakeError,
  type PathIntakeErrorPresentation,
} from "@/utils/pathErrors";

export default function PathIntakeScreen() {
  const { scale } = useResponsiveLayout();
  const clearDismissed = usePathStore((s) => s.clearDismissed);
  const setPendingPathId = usePathStore((s) => s.setPendingPathId);

  const [intention, setIntention] = useState("");
  const [errorPresentation, setErrorPresentation] =
    useState<PathIntakeErrorPresentation | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const trimmed = intention.trim();
  const isValid =
    trimmed.length > 0 && trimmed.length <= PATH_INTENTION_MAX_LENGTH;

  /** Live, typing-time hint for non-English input (clears on next valid edit). */
  const liveLanguageHint =
    !errorPresentation && trimmed.length >= 6 && looksNonEnglish(trimmed)
      ? presentPathIntakeError("language_not_supported_yet")
      : null;
  const visibleError = errorPresentation ?? liveLanguageHint;

  const handleIntentionChange = (text: string) => {
    setErrorPresentation(null);
    setIntention(
      text.length <= PATH_INTENTION_MAX_LENGTH
        ? text
        : text.slice(0, PATH_INTENTION_MAX_LENGTH),
    );
  };

  const handleClose = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(main)" as any);
    }
  };

  const routeForError = (code: CreatePathErrorCode) => {
    const presentation = presentPathIntakeError(code);
    if (presentation.action === "paywall") {
      if (code === "subscription_required") {
        router.replace("/(paywall)/renew?source=path" as any);
        return;
      }
      router.replace("/(screens)/path/trial-limit" as any);
      return;
    }
    setErrorPresentation(presentation);
  };

  const handleBegin = async () => {
    if (!isValid || submitting) return;

    // Pre-flight English-only gate (spec §5: trigger before arc generation).
    if (looksNonEnglish(trimmed)) {
      routeForError("language_not_supported_yet");
      return;
    }

    setSubmitting(true);
    setErrorPresentation(null);

    try {
      const response = await pathService.createPath({
        intention: trimmed,
        intentionKind: "custom",
      });

      if (!response.ok) {
        routeForError(response.code);
        return;
      }

      // Hand the path id to the confirm screen via the store. Day 1 is
      // generated in the background; the confirm screen pre-hydrates the
      // Path and routes home, where the "preparing → ready" state lives.
      setPendingPathId(response.pathId);
      clearDismissed();
      router.replace("/(screens)/path/confirm" as any);
    } catch (err) {
      console.warn("[PathIntake] createPath failed", err);
      routeForError("unknown_error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-dark">
      {/* No KeyboardAvoidingView — bottom Begin button stays pinned.
          TouchableWithoutFeedback lets a tap on empty space dismiss the
          keyboard (Android doesn't do this by default). accessible={false}
          stops VoiceOver from announcing the wrapper itself. */}
      <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
        <View className="flex-1 px-6 pt-2">
          {/* Header — back + centered title + close. Existing users reach this
              straight from Home (they never saw the onboarding Path intro), so
              the explicit "Start a Path" title + the explainer below tell them
              what they're signing up for. Both back and close dismiss the modal
              (there's no intermediate step to return to from Home). */}
          <View className="flex-row items-center justify-between" style={{ marginBottom: 22 }}>
            <Pressable
              onPress={handleClose}
              accessibilityRole="button"
              accessibilityLabel="Go back"
              className="w-10 h-10 rounded-full bg-light items-center justify-center"
            >
              <Ionicons name="chevron-back" size={18} color="#1C1F33" />
            </Pressable>
            <ResponsiveText
              size="body"
              className="text-light font-bricolage-semibold"
            >
              Start a Path
            </ResponsiveText>
            <Pressable
              onPress={handleClose}
              accessibilityRole="button"
              accessibilityLabel="Close"
              className="w-10 h-10 rounded-full bg-light items-center justify-center"
            >
              <Ionicons name="close" size={18} color="#1C1F33" />
            </Pressable>
          </View>

          {/* Heading — lineHeight ~1.4× the title size (28/32/36) so Young
              Serif's tall caps aren't clipped at the top on iOS. */}
          <ResponsiveText
            size="title"
            className="text-peach font-young-serif"
            style={{
              lineHeight: scale({ compact: 40, regular: 46, wide: 50 }),
              marginBottom: 12,
            }}
          >
            What do you want{"\n"}to walk toward?
          </ResponsiveText>
          <ResponsiveText
            size="small"
            className="text-light/70 font-bricolage italic"
            style={{
              lineHeight: scale({ compact: 19, regular: 20, wide: 22 }),
              marginBottom: 18,
            }}
          >
            A {PATH_TOTAL_DAYS}-day journey shaped around one intention. Each
            day, one story chosen for where you’re headed.
          </ResponsiveText>
          <ResponsiveText
            size="small"
            className="text-light/70 font-bricolage italic"
            style={{
              lineHeight: scale({ compact: 19, regular: 20, wide: 22 }),
              marginBottom: 22,
            }}
          >
            In your own words. One sentence is enough.
          </ResponsiveText>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            className="flex-1"
            showsVerticalScrollIndicator={false}
          >
            {/* Text input card */}
            <View
              className="rounded-3xl bg-night"
              style={{
                borderWidth: 1,
                borderColor: "rgba(255, 196, 121, 0.18)",
                paddingHorizontal: 18,
                paddingVertical: 18,
                minHeight: 160,
              }}
            >
              <TextInput
                value={intention}
                onChangeText={(text) => {
                  // Treat Return as Done on multiline (Android inserts a
                  // literal "\n" regardless of returnKeyType).
                  if (text.endsWith("\n")) {
                    Keyboard.dismiss();
                    return;
                  }
                  handleIntentionChange(text);
                }}
                placeholder={PATH_INTAKE_PLACEHOLDER}
                placeholderTextColor="rgba(244,246,255,0.45)"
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
                  lineHeight: scale({ compact: 21, regular: 22, wide: 24 }),
                  minHeight: 110,
                  fontFamily: "BricolageGrotesque-Regular",
                }}
                accessibilityLabel="Path intention"
              />
            </View>
            <ResponsiveText
              size="tabLabel"
              className="font-bricolage"
              style={{
                textAlign: "right",
                color: "#9E9E9E",
                marginTop: 8,
              }}
            >
              {intention.length} / {PATH_INTENTION_MAX_LENGTH}
            </ResponsiveText>

            {visibleError ? (
              <View
                accessibilityRole="alert"
                className="rounded-2xl"
                style={{
                  backgroundColor:
                    visibleError === liveLanguageHint
                      ? "rgba(255, 196, 121, 0.08)"
                      : "rgba(244,246,255,0.04)",
                  borderWidth: 1,
                  borderColor:
                    visibleError === liveLanguageHint
                      ? "rgba(255, 196, 121, 0.30)"
                      : "rgba(244,246,255,0.12)",
                  paddingHorizontal: 14,
                  paddingVertical: 12,
                  marginTop: 14,
                }}
              >
                <ResponsiveText
                  size="small"
                  className="font-bricolage text-light/90"
                  style={{
                    lineHeight: scale({ compact: 17, regular: 18, wide: 20 }),
                  }}
                >
                  {visibleError.message}
                </ResponsiveText>
              </View>
            ) : null}

            {/* What happens next — sets expectations for users coming straight
                from Home, so beginning a Path isn't a leap of faith. */}
            <View
              className="rounded-2xl"
              style={{
                backgroundColor: "rgba(255, 196, 121, 0.06)",
                borderLeftWidth: 3,
                borderLeftColor: "#FFC479",
                paddingHorizontal: 14,
                paddingVertical: 12,
                marginTop: 16,
              }}
            >
              <ResponsiveText
                size="tabLabel"
                className="font-bricolage-semibold uppercase text-peach"
                style={{ letterSpacing: 0.6, marginBottom: 6 }}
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
                Your Path begins on Day 1. Each day we’ll send one story chosen
                for your journey. Nothing in between.
              </ResponsiveText>
            </View>
          </ScrollView>

          <View style={{ paddingBottom: 16 }}>
            <Button
              onPress={handleBegin}
              disabled={!isValid || submitting}
              loading={submitting}
              className="w-full"
            >
              Begin my Path
            </Button>
          </View>
        </View>
      </TouchableWithoutFeedback>
    </SafeAreaView>
  );
}
