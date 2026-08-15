import {
  View,
  TextInput,
  Platform,
  InputAccessoryView,
  Keyboard,
  TouchableWithoutFeedback,
  ScrollView,
  Pressable,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Button, CustomAlert } from "@/components/ui";
import { ResponsiveText } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { useSharingStore } from "@/stores/sharingStore";
import { useUserStore } from "@/stores/userStore";
import { useReflectionStore } from "@/stores/reflectionStore";
import { lockBoostService } from "@/services/lockBoostService";
import type { VoiceOption } from "@/types";
import { supabase } from "@/lib/supabase";
import { ScreenHeader } from "@/components/shared/ScreenHeader";

// Sharing - Text Entry Screen
export default function TextEntryScreen() {
  const params = useLocalSearchParams<{
    isOnboarding?: string;
    isFirstShare?: string;
  }>();
  const isOnboarding = params.isOnboarding === "true";
  const isFirstShare = params.isFirstShare === "true";
  const { scale, isCompactHeight } = useResponsiveLayout();

  // Use local state for onboarding, store state for regular sharings
  const {
    text: storeText,
    setText: setStoreText,
    error,
    isProcessing,
  } = useSharingStore();
  const { onboardingData, setOnboardingData, setOnboardingStep, user } =
    useUserStore();
  const { addReflection, setCurrentReflection } = useReflectionStore();
  const [isLoading, setIsLoading] = useState(false);
  const [accessoryRendered, setAccessoryRendered] = useState(false);

  // Custom Alert State
  const [alertConfig, setAlertConfig] = useState({
    visible: false,
    title: "",
    message: "",
  });

  // Initialize local text with any transcribed text from voice recording
  // For isFirstShare, use store text (which may have been set from recording)
  const [localText, setLocalText] = useState(
    isOnboarding ? onboardingData.firstCheckIn || "" : "",
  );

  // Use appropriate text state based on mode
  // For isFirstShare, we use the store text since it's the same as regular flow
  const text = isOnboarding ? localText : storeText;
  const setText = isOnboarding ? setLocalText : setStoreText;

  const handleShare = async () => {
    if (text.trim().length < 20) return;
    setIsLoading(true);
    let shouldClear = true;

    try {
      if (isOnboarding) {
        // Onboarding flow (after notifications) - save and go to signup
        setOnboardingData({ firstCheckIn: text });
        setOnboardingStep(11);
        shouldClear = false; // Don't clear data immediately, we need it for Welcome screen
        router.replace({ pathname: "/(auth)/signup" });
      } else if (isFirstShare) {
        // Post-purchase flow:
        // Store text and go to Pricing screen (Paywall 3)
        // After payment, will go to Welcome screen where reflection is generated
        setStoreText(text);
        shouldClear = false; // Don't clear store text, we need it for Welcome screen
        router.replace({
          pathname: "/(paywall)/pricing",
          params: { isFirstShare: "true" },
        });
      } else {
        // Trigger reflection generation for regular sharing flow
        if (!user?.id) {
          router.replace({ pathname: "/(auth)/login" });
          return;
        }

        const voiceOption = (onboardingData.voice as VoiceOption) || "Liora";

        // CORRECT FLOW: Use edge functions only (no client-side DB queries)
        const shareFlowStartTime = Date.now();
        try {
          console.log("[TextScreen] Starting regular sharing flow");

          // Fetch the session and lock status in parallel to reduce round-trip time
          const [sessionResult, lockBoostStatus] = await Promise.all([
            supabase.auth.getSession(),
            lockBoostService.fetchStatus(),
          ]);

          const session = sessionResult.data.session;
          if (!session?.access_token) {
            console.warn("[TextScreen] Missing Supabase session, redirecting to login");
            router.replace({ pathname: "/(auth)/login" });
            return;
          }
          console.log("[TextScreen] Supabase session before generate-reflection", {
            hasSession: !!session,
            tokenPrefix: session?.access_token?.slice(0, 8) || null,
          });
          const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
          const functionHeaders = {
            Authorization: `Bearer ${session.access_token}`,
            apikey: anonKey ?? "",
          };

          // 1. Check if user is realtime or queued using unified backend
          const isRealtimeUser = !lockBoostStatus.isLocked; // Realtime = NOT locked (correct logic)

          console.log("[TextScreen] User processing type:", isRealtimeUser ? "realtime" : "queued");
          console.log("[TextScreen] User isLocked:", lockBoostStatus.isLocked);

          // 2. Create sharing record via edge function (no SSL issues)
          console.log("[TextScreen] Creating sharing record via edge function...");

          const { data: sharingData, error: sharingError } = await supabase.functions.invoke("create-sharing", {
            headers: functionHeaders,
            body: {
              text: storeText,
              processingType: isRealtimeUser ? "realtime" : "queued",
            }
          });

          if (sharingError) {
            console.error("[TextScreen] Failed to create sharing:", sharingError);
            console.error("[TextScreen] Sharing error details:", JSON.stringify(sharingError, null, 2));
            throw new Error(`Failed to create sharing: ${sharingError.message}`);
          }

          console.log("[TextScreen] Sharing record created:", sharingData.sharingId);
          console.log("[TextScreen] Sharing response:", JSON.stringify(sharingData, null, 2));

          // 3. Only call generate-reflection for realtime users
          if (isRealtimeUser) {
            console.log("[TextScreen] Calling generate-reflection edge function for realtime user");

            const { data, error } = await supabase.functions.invoke("generate-reflection", {
              headers: functionHeaders,
              body: {
                userId: user.id,
                text: storeText,
                voice: voiceOption,
                sharingId: sharingData.sharingId, // Use sharingId from edge function
                reflectionId: sharingData.reflectionId, // Skip backend lookup when already created
                bypassLock: true, // Realtime users bypass lock
              }
            });

            if (error) {
              console.error("[TextScreen] Edge function error details:", error);
              console.error("[TextScreen] Generate-reflection error:", JSON.stringify(error, null, 2));
              throw new Error(`Failed to process sharing: ${error.message}`);
            }

            console.log("[TextScreen] Edge function response data:", data);
          } else {
            console.log("[TextScreen] Queued user - skipping generate-reflection, will be processed by batch job");
          }

          console.log("[TextScreen] Processing successful");

          // 4. Navigate to processing screen
          console.log(
            "[TextScreen] Time to processing screen navigation:",
            Date.now() - shareFlowStartTime,
            "ms"
          );
          console.log("[TextScreen] Processing initiated, navigating to processing screen");
          setIsLoading(false);
          router.replace({
            pathname: "/(sharing)/processing",
            params: {
              processingType: isRealtimeUser ? "realtime" : "queued",
            }
          });

        } catch (err) {
          console.error("Share error:", err);
          setIsLoading(false);
          // Preserve the user's text so they can retry once back online.
          // Without this, the `finally` block below clears it (QA ST-01).
          shouldClear = false;
          // Show the user *why* the share failed instead of a silent
          // return to the input screen. Detect the common offline /
          // transport-failure cases and tailor the copy; everything else
          // gets the generic message.
          showShareError(err);
        }
      }
    } catch (error) {
      console.error("Share error:", error);
      setIsLoading(false);
      shouldClear = false;
      showShareError(error);
    } finally {
      if (shouldClear) {
        // clear user input text from store...
        setText("");
        setStoreText("");
        setOnboardingData({ ...onboardingData, firstCheckIn: "" });
      }
    }
  };

  /**
   * Translate a thrown share error into a user-facing alert. Network /
   * airplane-mode failures get specific copy ("You appear to be offline");
   * everything else falls back to a generic message. The user's text is
   * never wiped from this path, so a retry works as soon as connectivity
   * returns.
   */
  const showShareError = (err: unknown) => {
    const raw = err instanceof Error ? err.message : String(err ?? "");
    const lowered = raw.toLowerCase();
    const isOffline =
      lowered.includes("network") ||
      lowered.includes("failed to fetch") ||
      lowered.includes("offline") ||
      lowered.includes("internet") ||
      lowered.includes("connection") ||
      lowered.includes("timeout");

    setAlertConfig({
      visible: true,
      title: isOffline ? "You're offline" : "Couldn't send your share",
      message: isOffline
        ? "Check your connection and try again. Your words are still here."
        : "Something went wrong on our end. Your words are still here — please try again.",
    });
  };

  // Track accessory render
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    const hideSub = Keyboard.addListener("keyboardDidHide", () => {
      setAccessoryRendered(false);
    });
    return () => hideSub.remove();
  }, []);

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingTop: 16, paddingBottom: 32 }}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
        >
          <View className="flex-1">
            <ScreenHeader
              title="Share"
              onBackPress={() => router.back()}
              centerTitle
              rightAction={isOnboarding ? "none" : "close"}
              onRightActionPress={
                isOnboarding
                  ? undefined
                  : () => {
                    if (isFirstShare) {
                      router.replace("/(paywall)/voice");
                    } else {
                      router.replace({ pathname: "/(main)" });
                    }
                  }
              }
            />

            {/* Prompt Card */}
            <View className="bg-night rounded-3xl p-5 mb-6">
              <ResponsiveText
                size="xlarge"
                className="text-peach font-young-serif font-normal text-center"
              >
                What is on your{"\n"}neshama today?
              </ResponsiveText>
            </View>

            {/* Error Display */}
            {error && !isOnboarding ? (
              <ResponsiveText size="body" className="text-red-400 text-center mb-4 font-bricolage">
                {error}
              </ResponsiveText>
            ) : null}

            {/* Text Input */}
            <View className="flex-1 bg-night rounded-3xl p-5 mb-6 border border-peach overflow-hidden" style={{ minHeight: isCompactHeight ? 160 : 240 }}>
              <View className="flex-1 relative">
                <TextInput
                  value={text}
                  onChangeText={setText}
                  placeholder=""
                  placeholderTextColor="#9195A7"
                  multiline
                  textAlignVertical="top"
                  className="text-light font-bricolage flex-1"
                  style={{ minHeight: isCompactHeight ? 130 : 200, fontSize: scale({ compact: 15, regular: 16, wide: 16 }) }}
                  inputAccessoryViewID="commonDoneButton"
                />
                {text.trim().length === 0 && (
                  <View
                    className="absolute inset-0 justify-center items-center"
                    pointerEvents="none"
                  >
                    <ResponsiveText
                      size="body"
                      className="text-[#9195A7] font-bricolage italic text-center px-4"
                    >
                      Please share in English — more languages are on the way!
                    </ResponsiveText>
                  </View>
                )}
              </View>
              <View className="flex-row justify-end mt-1">
                <ResponsiveText
                  size="caption"
                  className={`${text.trim().length < 20 ? "text-red-400/70" : "text-sky/70"
                    } font-bricolage`}
                >
                  {text.trim().length} / 20 characters min
                </ResponsiveText>
              </View>
            </View>

            {/* Alternative Option */}
            {!isOnboarding && <Pressable
              onPress={() => {

                if (isOnboarding) {
                  if (onboardingData.sharingPreference === "speak") {
                    router.back();
                  } else {
                    router.push("/(sharing)/recording")
                  }
                  return;
                }

                router.replace({
                  pathname: "/(sharing)/recording",
                  params: isOnboarding
                    ? { isOnboarding: "true" }
                    : isFirstShare
                      ? { isFirstShare: "true" }
                      : undefined,
                });
              }}
              className="mb-4"
            >
              <ResponsiveText
                size="subheading"
                className="text-sky font-bricolage text-center"
              >
                Tap to speak
              </ResponsiveText>
            </Pressable>}

            {/* Share Button */}
            <Button
              onPress={handleShare}
              disabled={text.trim().length < 20}
              loading={isLoading || isProcessing}
            >
              Share now
            </Button>
          </View>
        </ScrollView>
      </TouchableWithoutFeedback>

      {Platform.OS === "ios" && (
        <InputAccessoryView nativeID="commonDoneButton">
          <View
            className="bg-[#2D3045] p-2 flex-row justify-end border-t border-light/20"
            onLayout={() => setAccessoryRendered(true)}
          >
            <Pressable
              onPress={() => Keyboard.dismiss()}
              className="px-4 py-1"
            >
              <ResponsiveText
                size="subheading"
                className="text-sky font-bricolage-semibold"
              >
                Done
              </ResponsiveText>
            </Pressable>
          </View>
        </InputAccessoryView>
      )}

      <CustomAlert
        visible={alertConfig.visible}
        title={alertConfig.title}
        message={alertConfig.message}
        primaryButton={{
          text: "OK",
          onPress: () =>
            setAlertConfig((prev) => ({ ...prev, visible: false })),
        }}
        onRequestClose={() =>
          setAlertConfig((prev) => ({ ...prev, visible: false }))
        }
      />
    </SafeAreaView>
  );
}
