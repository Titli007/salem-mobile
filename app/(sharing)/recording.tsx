import { View, Alert, Pressable, Linking, AppState, ActivityIndicator } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { GlowingAnimation } from "@/components/ui";
import { useState, useEffect, useCallback, useRef } from "react";
import { useVoiceRecording, useAuth } from "@/hooks";
import { useSharingStore } from "@/stores/sharingStore";
import { useUserStore } from "@/stores/userStore";
import { ScreenHeader } from "@/components/shared/ScreenHeader";
import {
  ScreenContainer,
  StackLayout,
  BottomActionBar,
  ResponsiveText,
} from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";

// Maximum recording duration in seconds
const MAX_DURATION = 60;

// Sharing - Voice Recording Screen
export default function VoiceRecordingScreen() {
  const params = useLocalSearchParams<{
    isOnboarding?: string;
    isFirstShare?: string;
  }>();
  const isOnboarding = params.isOnboarding === "true";
  const isFirstShare = params.isFirstShare === "true";

  const { scale } = useResponsiveLayout();
  // GlowingAnimation now auto-scales — pass the regular-width target
  // directly and let the component handle compact/wide internally.
  const orbSize = 180;

  const [seconds, setSeconds] = useState(0);
  // While `isPreparing` is true the orb is replaced with a spinner —
  // the iOS audio session and the mic/speech permission status are both
  // resolved upfront before the user can tap. Without this, cold start
  // races caused half-configured session crashes ("auto-restart 1/10
  // → navigate to /text") and out-of-order permission dialogs landing
  // after the beep.
  const [isPreparing, setIsPreparing] = useState(true);
  // True only while a TAP-triggered requestPermissions() is awaiting. The
  // mount-time `isPreparing` covers cold start; this covers the (possibly
  // 1-3s) native permission re-resolution that runs when the user taps the
  // orb, so the same spinner visual stays up instead of an unresponsive orb.
  const [isResolvingPermissions, setIsResolvingPermissions] = useState(false);
  const { isAuthenticated } = useAuth();
  const { onboardingData } = useUserStore();

  // Product-level gate: user has explicitly chosen text-only sharing.
  // We deliberately gate on `sharingPreference` ALONE — previously we
  // also AND'd `microphoneEnabled !== false`, but that flag is set in
  // multiple places (onboarding, settings auto-revert) and can persist
  // as `false` even when the user has since toggled their preference
  // back to voice. Trust the most-recently-set preference signal only.
  const isMicEnabled = onboardingData.sharingPreference !== "write";

  const {
    isListening,
    sessionState,
    endReason,
    transcription,
    partialTranscription,
    isAvailable,
    error: voiceError,
    startListening,
    stopListening,
    cancelListening,
    requestPermissions,
    reset,
  } = useVoiceRecording();

  // One-shot guard so the post-session navigation (from the sessionState
  // effect AND from explicit handleStop) only fires once per recording.
  const hasNavigatedRef = useRef(false);
  // Guards against a second session being kicked off while the first tap is
  // still wiring up (the logs showed two `auto-restart 1/10` lines = two
  // startListening calls clobbering each other).
  const startInFlightRef = useRef(false);

  const { setText: setSharingText } = useSharingStore();
  const { setOnboardingData } = useUserStore();

  const openMicSettings = useCallback(() => {
    // Route to the in-app microphone settings screen, which surfaces the
    // permission state and an "Open Settings" path. (Kept free of expo-av /
    // direct native-module imports so this screen has no audio-session deps.)
    router.push("/settings/microphone");
  }, []);

  const openDeviceSettings = useCallback(async () => {
    try {
      await Linking.openSettings();
    } catch (error) {
      console.warn("[Recording] Failed to open device settings:", error);
    }
  }, []);

  // Handle start recording (manual trigger)
  const handleStart = useCallback(async () => {
    // Claim the in-flight slot FIRST — before any await. The permission
    // resolution below yields the event loop, so if this guard were set
    // after the await a second tap (or lifecycle-driven call) could slip
    // through and fire a second startListening, clobbering the first
    // (the logs showed two `auto-restart 1/10` lines = two starts racing).
    if (isListening || startInFlightRef.current || isPreparing) return;
    startInFlightRef.current = true;

    try {
      // Re-arm the navigation guard for a fresh session — without this, a
      // second tap-to-record (after returning from /text) would never
      // navigate when the session ends.
      hasNavigatedRef.current = false;
      // Reset the 60s counter — the recording screen stays mounted while
      // /text is on top of it, so without this the next session would
      // continue counting from where the previous one stopped.
      setSeconds(0);

      if (!isMicEnabled) {
        Alert.alert(
          "Microphone Access Needed",
          "To share by voice, please enable microphone access in your device settings. You can also type your thoughts below.",
          [
            { text: "Enable", onPress: () => void openMicSettings() },
            { text: "Cancel", style: "cancel" },
          ],
        );
        return;
      }

      if (!isAvailable) {
        Alert.alert(
          "Speech Not Available",
          "Speech recognition is not available on this device or permission was denied. You can enable voice input in Settings or keep typing your thoughts below.",
          [
            { text: "Enable", onPress: () => void openDeviceSettings() },
            { text: "Cancel", style: "cancel" },
          ],
        );
        return;
      }

      // Audio mode + permissions are pre-resolved in the mount effect
      // behind the `isPreparing` spinner — the orb is only tappable
      // once both are settled. The tap-time re-check below can still take
      // a beat to resolve natively, so flip `isResolvingPermissions` to
      // keep the same preparing spinner up (instead of a dead orb) while
      // it's awaiting.
      setIsResolvingPermissions(true);
      let perm: Awaited<ReturnType<typeof requestPermissions>>;
      try {
        perm = await requestPermissions();
      } finally {
        setIsResolvingPermissions(false);
      }
      if (!perm.granted) {
        if (perm.reason === "microphone") {
          Alert.alert(
            "Microphone Access Needed",
            "We need microphone access to record your voice. You can enable it in Settings.",
            [
              { text: "Open Settings", onPress: () => void openMicSettings() },
              { text: "Cancel", style: "cancel" },
            ],
          );
        } else if (perm.reason === "speech") {
          Alert.alert(
            "Speech Recognition Needed",
            "We need speech recognition access to transcribe your voice. You can enable it in Settings.",
            [
              { text: "Open Settings", onPress: () => void openDeviceSettings() },
              { text: "Cancel", style: "cancel" },
            ],
          );
        }
        return;
      }

      // No beep / expo-av: the recognizer owns the audio session. Playing a
      // sound through expo-av here re-configured the shared AVAudioSession and
      // starved SFSpeechRecognizer. Start the recognizer directly; the
      // "Listening…" label + orb ring are the user's cue.
      await startListening();
    } catch (error) {
      console.error("[Recording] Error in handleStart:", error);
    } finally {
      startInFlightRef.current = false;
    }
  }, [
    isAvailable,
    isListening,
    isPreparing,
    isMicEnabled,
    openDeviceSettings,
    openMicSettings,
    requestPermissions,
    startListening,
  ]);

  // The orb is replaced by the spinner both during cold-start prep and while
  // a tap-triggered permission re-check is still resolving.
  const showPreparing = isPreparing || isResolvingPermissions;

  // Navigate to the text review screen with the captured transcription.
  // Routed through here (not from handleStop) so all session-end paths —
  // user Stop tap, 60s hard cap, no-speech silence, terminal error — go
  // through one place via the sessionState effect below.
  const goToTextReview = useCallback(() => {
    if (hasNavigatedRef.current) return;
    hasNavigatedRef.current = true;

    const finalText = (transcription || partialTranscription).trim();

    // Always write — including the empty string — so a silent session
    // clears the previous transcript instead of leaving it stale in
    // the store for the /text screen to pick up.
    if (isOnboarding) {
      setOnboardingData({ firstCheckIn: finalText });
    } else {
      setSharingText(finalText);
    }

    router.push({
      pathname: "/(sharing)/text",
      params: isOnboarding
        ? { isOnboarding: "true" }
        : isFirstShare
          ? { isFirstShare: "true" }
          : undefined,
    });
  }, [
    transcription,
    partialTranscription,
    isOnboarding,
    isFirstShare,
    setOnboardingData,
    setSharingText,
  ]);

  // Single source of truth for "what happens when recording ends." Fires
  // when sessionState transitions to "ended". We branch on `endReason`
  // because "ended" alone is too coarse: an iOS cold-start recognizer that
  // never captured a frame burns out to "ended" the same as a real stop.
  // For that one case (engine-empty-cold-start) we silently re-arm the orb
  // instead of jumping to /text. Every other terminal reason — user stop,
  // 60s cap, no-speech silence, terminal error — still navigates.
  useEffect(() => {
    if (sessionState !== "ended") return;

    if (endReason === "engine-empty-cold-start") {
      console.warn("[Recording] Ignoring cold-start empty speech end");
      reset();
      setSeconds(0);
      hasNavigatedRef.current = false;
      return;
    }

    goToTextReview();
  }, [sessionState, endReason, reset, goToTextReview]);

  // 60s hard cap. Timer is gated on sessionState === "active" (not
  // isListening) so brief auto-restart blips don't reset the count. When
  // 60s is reached, call stopListening — which marks user-requested-stop,
  // aborts the engine, and triggers the sessionState→"ended" path above.
  useEffect(() => {
    if (sessionState !== "active") return;

    const interval = setInterval(() => {
      setSeconds((prev) => {
        if (prev >= MAX_DURATION) {
          stopListening();
          return prev;
        }
        return prev + 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [sessionState, stopListening]);

  // Unmount-only teardown. Previously this effect listed
  // [isListening, stopListening, reset] as deps — but `stopListening`'s
  // identity flips with `state.isListening`, so every false→true engine
  // transition re-ran the cleanup and called `reset()` mid-session. That
  // reverted sessionState to "idle", killed the 60s timer (gated on
  // "active"), wiped accumulatedFinalText, and broke the stop→navigate
  // path (which only flips to "ended" when prev was "active"). Use refs
  // so the cleanup closure always sees the latest functions but the
  // effect itself only fires on mount/unmount.
  const isListeningRef = useRef(isListening);
  const stopListeningRef = useRef(stopListening);
  const cancelListeningRef = useRef(cancelListening);
  const resetRef = useRef(reset);
  isListeningRef.current = isListening;
  stopListeningRef.current = stopListening;
  cancelListeningRef.current = cancelListening;
  resetRef.current = reset;
  useEffect(() => {
    return () => {
      if (isListeningRef.current) {
        stopListeningRef.current();
      }
      resetRef.current();
    };
  }, []);

  // Single cold-start preparation pass — runs once on mount, gates the
  // orb behind `isPreparing` until mic + speech permissions are resolved
  // (any iOS dialog lands during the preparing phase, not mid-tap).
  //
  // NOTE: expo-av is deliberately NOT used here. expo-av's setAudioModeAsync
  // (and the onboarding voice screen's) kept leaving the iOS AVAudioSession at
  // allowsRecordingIOS:false, starving SFSpeechRecognizer (engine ended at
  // 0ms). The recognizer now owns the audio session itself — it sets
  // playAndRecord + activates the session in `startListening` — so nothing in
  // this flow should touch expo-av's audio mode.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await requestPermissions();
      } catch (error) {
        console.warn("[Recording] permission resolution failed:", error);
      } finally {
        if (!cancelled) setIsPreparing(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [requestPermissions]);

  // AppState — iOS/Android suspend `SFSpeechRecognizer` (and the
  // equivalent Android recognizer) when the app backgrounds, but our
  // hook never observes the suspension, so the screen would happily
  // sit on "Listening…" with a dead engine. On any non-active
  // transition while we're mid-session, abort the engine and reset
  // the timer so the user returns to a fresh "Tap to speak" instead
  // of a frozen orb.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next !== "active" && isListeningRef.current) {
        cancelListeningRef.current();
        setSeconds(0);
      }
    });
    return () => sub.remove();
  }, []);

  // Stop button — now just signals the engine to stop. Navigation happens
  // via the sessionState effect above when `end` fires and sessionState
  // transitions to "ended".
  const handleStop = useCallback(async () => {
    await stopListening();
  }, [stopListening]);

  return (
    <ScreenContainer>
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
                  router.replace("/(main)");
                }
              }
        }
      />

      {/* Prompt Card */}
      <View
        className="bg-night rounded-3xl"
        style={{
          padding: scale({ compact: 16, regular: 20, wide: 24 }),
          marginBottom: scale({ compact: 12, regular: 20, wide: 24 }),
        }}
      >
        <ResponsiveText
          size="heading"
          className="text-peach font-young-serif"
          style={{ textAlign: "center" }}
        >
          What is on your{"\n"}neshama today?
        </ResponsiveText>
      </View>

      {/* Instruction Card */}
      <View
        className="bg-night rounded-3xl"
        style={{
          padding: scale({ compact: 16, regular: 20, wide: 24 }),
          marginBottom: scale({ compact: 16, regular: 24, wide: 32 }),
        }}
      >
        <ResponsiveText
          size="body"
          className="text-light font-bricolage"
          style={{ textAlign: "center" }}
        >
          Share what's weighing on you —{"\n"}whatever comes to mind.
        </ResponsiveText>
      </View>

      {/* Visible error banner — previously the hook's `error` state was
          set on network/engine failures but never shown (the old inline
          Text was commented out), so users saw the beep, no listening
          UI, no explanation. */}
      {voiceError ? (
        <View
          style={{
            backgroundColor: "rgba(127, 29, 29, 0.35)",
            borderRadius: 16,
            paddingHorizontal: scale({ compact: 12, regular: 16, wide: 20 }),
            paddingVertical: scale({ compact: 10, regular: 12, wide: 14 }),
            marginBottom: scale({ compact: 12, regular: 16, wide: 20 }),
          }}
        >
          <ResponsiveText
            size="small"
            className="text-red-200 font-bricolage"
            style={{ textAlign: "center" }}
          >
            {voiceError}
          </ResponsiveText>
        </View>
      ) : null}

      {/* StackLayout owns the gap between the orb column and the bottom CTA.
          minGap guarantees they cannot overlap regardless of screen height —
          this is the fix for Bug_02/04 on short Android devices. */}
      <StackLayout
        align="center"
        minGap={scale({ compact: 20, regular: 32, wide: 40 })}
        bottom={
          <BottomActionBar>
            {isListening ? (
              <Pressable onPress={handleStop}>
                <ResponsiveText
                  size="body"
                  className="text-sky font-bricolage"
                  style={{ textAlign: "center" }}
                >
                  Stop now
                </ResponsiveText>
              </Pressable>
            ) : (
              <Pressable
                onPress={() => {
                  router.push({
                    pathname: "/(sharing)/text",
                    params: isOnboarding
                      ? { isOnboarding: "true" }
                      : isFirstShare
                        ? { isFirstShare: "true" }
                        : undefined,
                  });
                }}
              >
                <ResponsiveText
                  size="body"
                  className="text-sky font-bricolage"
                  style={{ textAlign: "center", fontWeight: "500" }}
                >
                  Or write it out
                </ResponsiveText>
              </Pressable>
            )}
          </BottomActionBar>
        }
      >
        {showPreparing ? (
          <View
            className="items-center"
            style={{ flex: 1, justifyContent: "center" }}
          >
            <ActivityIndicator size="large" color="#95DCFF" />
            <ResponsiveText
              size="body"
              className="text-light/70 font-bricolage"
              style={{ marginTop: 16, textAlign: "center" }}
            >
              Preparing...
            </ResponsiveText>
          </View>
        ) : (
          <Pressable
            onPress={isListening ? undefined : handleStart}
            className="items-center"
            style={{ flex: 1, justifyContent: "center" }}
          >
            <GlowingAnimation
              shape="orb"
              size={orbSize}
              isListening={isListening}
              timerProgress={1 - seconds / MAX_DURATION}
            />
            <ResponsiveText
              size="body"
              className="text-light/70 font-bricolage"
              style={{ marginTop: 16, textAlign: "center" }}
            >
              {isListening ? "Listening..." : "Tap to speak"}
            </ResponsiveText>
          </Pressable>
        )}
      </StackLayout>
    </ScreenContainer>
  );
}
