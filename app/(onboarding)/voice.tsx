import { View, Pressable, Image, AppState, Platform, ScrollView } from "react-native";
import { router } from "expo-router";
import { ResponsiveText } from "@/components/shared";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Button, CustomAlert } from "@/components/ui";
import { OnboardingFooter } from "@/components/onboarding/OnboardingFooter";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { useState, useEffect, useMemo, useRef } from "react";
import { useIsFocused } from "@react-navigation/native";
import { useUserStore } from "@/stores/userStore";
import { supabase } from "@/lib/supabase";
import { Audio } from "expo-av";
import * as FileSystem from "expo-file-system/legacy";
import type { Voice, VoiceOption } from "@/types";
import { denormalizeVoicePreference } from "@/services/onboardingService";
import { ActivityIndicator } from "react-native";
import { clientLogService } from "@/services";
import * as Sentry from "@sentry/react-native";
import { useNavigationGuard } from "@/hooks/useNavigationGuard";
import { useQuery } from "@tanstack/react-query";

// Fallback voices in case API fails
const FALLBACK_VOICES: Voice[] = [
  {
    id: "v1",
    name: "Liora",
    gender: "Female",
    meaning: "My Light",
    sample_url: "samples/Liora_breath.mp3",
    elevenlabs_id: "",
    status: "active",
  },
  {
    id: "v2",
    name: "Talia",
    gender: "Female",
    meaning: "Dew from God",
    sample_url: "samples/Talia_breath.mp3",
    elevenlabs_id: "",
    status: "active",
  },
  {
    id: "v3",
    name: "Eitan",
    gender: "Male",
    meaning: "Strong / Enduring",
    sample_url: "samples/Eitan_breath.mp3",
    elevenlabs_id: "",
    status: "active",
  },
  {
    id: "v4",
    name: "Noam",
    gender: "Male",
    meaning: "Pleasantness / Grace",
    sample_url: "samples/Noam_breath.mp3",
    elevenlabs_id: "",
    status: "active",
  },
];

const VOICE_PRIORITY_ORDER = ["Eitan", "Noam", "Liora", "Talia"];

const sortVoicesForOnboarding = (voices: Voice[]) => {
  return [...voices].sort((a, b) => {
    const priorityA = VOICE_PRIORITY_ORDER.indexOf(a.name);
    const priorityB = VOICE_PRIORITY_ORDER.indexOf(b.name);

    if (priorityA !== -1 || priorityB !== -1) {
      if (priorityA === -1) return 1;
      if (priorityB === -1) return -1;
      return priorityA - priorityB;
    }

    const aIsMale = a.gender?.toLowerCase() === "male";
    const bIsMale = b.gender?.toLowerCase() === "male";
    if (aIsMale !== bIsMale) {
      return aIsMale ? -1 : 1;
    }

    return a.name.localeCompare(b.name);
  });
};

export default function VoiceScreen() {
  const isScreenFocused = useIsFocused();
  const { scale, isCompactHeight } = useResponsiveLayout();
  const { onboardingData, setOnboardingData, setOnboardingStep } =
    useUserStore();
  const { protectNavigation } = useNavigationGuard();

  const [selected, setSelected] = useState<VoiceOption>(
    onboardingData.voice || "",
  );
  const [playing, setPlaying] = useState<string | null>(null);
  const [loadingAudio, setLoadingAudio] = useState<string | null>(null);
  const [audioAlertVisible, setAudioAlertVisible] = useState(false);
  const [audioAlertMessage, setAudioAlertMessage] = useState(
    "Ready to listen? Make sure your volume is up and Do Not Disturb is off",
  );
  const soundsRef = useRef<Record<string, Audio.Sound>>({});
  const hasInitialAutoplayRef = useRef(false);
  const appStateRef = useRef(AppState.currentState);
  const audioModeReadyRef = useRef(false);
  const audioModePromiseRef = useRef<Promise<void> | null>(null);
  const playbackWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  const resolveSampleUrl = (sampleUrl?: string | null) => {
    if (!sampleUrl) return "";
    if (sampleUrl.startsWith("http://") || sampleUrl.startsWith("https://")) {
      return sampleUrl;
    }
    const normalizedPath = sampleUrl.replace(/^\/+/, "");
    const { data } = supabase.storage
      .from("story-audio")
      .getPublicUrl(normalizedPath);
    return data.publicUrl || "";
  };

  const { data: voices = [], isLoading } = useQuery({
    queryKey: ["onboarding-voices"],
    queryFn: async () => {
      try {
        const { data, error } = await supabase.functions.invoke("get-voices");
        if (error) throw error;
        const fetchedVoices = data || FALLBACK_VOICES;
        const voicesWithResolvedSamples = fetchedVoices.map((voice: Voice) => ({
          ...voice,
          sample_url: resolveSampleUrl(voice.sample_url),
        }));
        return sortVoicesForOnboarding(voicesWithResolvedSamples);
      } catch (err) {
        console.error("Error fetching voices:", err);
        return sortVoicesForOnboarding(
          FALLBACK_VOICES.map((voice) => ({
            ...voice,
            sample_url: resolveSampleUrl(voice.sample_url),
          }))
        );
      }
    },
    staleTime: 1000 * 60 * 60 * 24, // 24 hours
  });

  const isAppInteractive = () =>
    appStateRef.current !== "background" && appStateRef.current !== "inactive";

  const ensureAudioMode = async () => {
    if (audioModeReadyRef.current) return;

    if (audioModePromiseRef.current) {
      await audioModePromiseRef.current;
      return;
    }

    audioModePromiseRef.current = (async () => {
      const mode = {
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: false,
        staysActiveInBackground: false,
      };

      Sentry.addBreadcrumb({
        category: "audio",
        message: "Setting audio mode",
        level: "info",
        data: {
          platform: Platform.OS,
          platformVersion: String(Platform.Version),
        },
      });

      try {
        console.log(
          "[VoiceOnboarding] Setting audio mode",
          Platform.OS,
          Platform.Version,
          mode,
        );

        await Audio.setIsEnabledAsync(true);
      } catch (error) {
        console.warn("[VoiceOnboarding] Audio.setIsEnabledAsync failed:", error);
      }

      try {
        await Audio.setAudioModeAsync(mode);
        audioModeReadyRef.current = true;

        const maybeGetAudioModeAsync = (Audio as any)?.getAudioModeAsync as
          | (() => Promise<unknown>)
          | undefined;
        if (typeof maybeGetAudioModeAsync === "function") {
          try {
            const applied = await maybeGetAudioModeAsync();
            console.log("[VoiceOnboarding] Audio mode applied:", applied);
          } catch (error) {
            console.warn(
              "[VoiceOnboarding] Audio.getAudioModeAsync failed:",
              error,
            );
          }
        }
      } catch (error) {
        console.warn("[VoiceOnboarding] Audio.setAudioModeAsync failed:", error);
        Sentry.captureException(error);
        // Device/environment issue (Silent Mode, Android setAudioModeAsync
        // quirks). Not actionable on our end — downgrade so it doesn't page
        // system-health-monitor for non-server problems.
        void clientLogService.log({
          level: "warn",
          event: "voice_onboarding_audio_mode_failed",
          message: error instanceof Error ? error.message : String(error),
          screen: "onboarding_voice",
          context: {
            platform: Platform.OS,
            platformVersion: String(Platform.Version),
            mode,
          },
        });
        throw error;
      }
    })().finally(() => {
      audioModePromiseRef.current = null;
    });

    await audioModePromiseRef.current;
  };

  const isAudioFocusError = (error: unknown) => {
    const message =
      error instanceof Error
        ? error.message
        : typeof error === "string"
          ? error
          : "";
    return /AudioFocusNotAcquiredException|audio focus/i.test(message);
  };

  const clearPlaybackWatchdog = () => {
    if (playbackWatchdogRef.current) {
      clearTimeout(playbackWatchdogRef.current);
      playbackWatchdogRef.current = null;
    }
  };

  const showAndroidAudioAlert = (message: string) => {
    setAudioAlertMessage(message);
    setAudioAlertVisible(true);
  };

  const startPlaybackWatchdog = (voiceId: string) => {
    clearPlaybackWatchdog();
    playbackWatchdogRef.current = setTimeout(async () => {
      const sound = soundsRef.current[voiceId];
      if (!sound) {
        Sentry.addBreadcrumb({
          category: "audio",
          message: "Watchdog: no sound instance",
          level: "warning",
          data: { voiceId },
        });
        void clientLogService.log({
          level: "warn",
          event: "voice_onboarding_watchdog_no_sound",
          screen: "onboarding_voice",
          tag: voiceId,
        });
        // showAndroidAudioAlert(
        //   "Couldn’t start preview audio. Check volume, Silent Mode, and any Focus/Do Not Disturb settings.",
        // );
        return;
      }

      try {
        const status = await sound.getStatusAsync();
        if (
          status.isLoaded &&
          !status.isPlaying &&
          (status.positionMillis ?? 0) === 0
        ) {
          Sentry.addBreadcrumb({
            category: "audio",
            message: "Watchdog: sound loaded but not playing",
            level: "warning",
            data: {
              voiceId,
              positionMillis: status.positionMillis,
              durationMillis: (status as any).durationMillis,
            },
          });
          void clientLogService.log({
            level: "warn",
            event: "voice_onboarding_watchdog_not_playing",
            screen: "onboarding_voice",
            tag: voiceId,
            context: {
              status,
            },
          });
          setPlaying(null);
          showAndroidAudioAlert(
            "Audio didn’t start. Raise volume, disable Silent Mode, and check Focus/Do Not Disturb.",
          );
        }
      } catch (error) {
        console.warn("Error checking playback status:", error);
        Sentry.captureException(error);
        // Device status-poll failure, not server-side. Warn-level so it doesn't
        // page the hourly health monitor on Android audio-stack quirks.
        void clientLogService.log({
          level: "warn",
          event: "voice_onboarding_watchdog_status_error",
          message: error instanceof Error ? error.message : String(error),
          screen: "onboarding_voice",
          tag: voiceId,
        });
        showAndroidAudioAlert(
          "Audio didn’t start. Raise volume, disable Silent Mode, and check Focus/Do Not Disturb.",
        );
      }
    }, 3000);
  };

  const resolvedSelectedName = useMemo(() => {
    if (isLoading || !selected) return "";
    const byName = voices.find((voice) => voice.name === selected)?.name;
    if (byName) return byName;
    const denormalized = denormalizeVoicePreference(selected);
    return voices.find((voice) => voice.name === denormalized)?.name ?? "";
  }, [isLoading, selected, voices]);

  // Helper function to get cached audio path or download it
  const getCachedAudio = async (url: string, filename: string) => {
    // @ts-ignore - cacheDirectory might not be in types but exists in runtime
    const cacheDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
    if (!cacheDir) return url;

    const fileUri = `${cacheDir}${filename}`;
    const fileInfo = await FileSystem.getInfoAsync(fileUri);

    if (fileInfo.exists && (fileInfo.size ?? 0) > 0) {
      return fileUri;
    }

    if (fileInfo.exists && (fileInfo.size ?? 0) === 0) {
      await FileSystem.deleteAsync(fileUri, { idempotent: true });
    }

    try {
      const downloadRes = await FileSystem.downloadAsync(url, fileUri);
      if (downloadRes.status !== 200 && downloadRes.status !== 206) {
        await FileSystem.deleteAsync(fileUri, { idempotent: true });
        return url;
      }

      const downloadedFileInfo = await FileSystem.getInfoAsync(downloadRes.uri);
      if (!downloadedFileInfo.exists || (downloadedFileInfo.size ?? 0) === 0) {
        await FileSystem.deleteAsync(fileUri, { idempotent: true });
        return url;
      }
      return downloadRes.uri;
    } catch (err) {
      console.error("Error downloading audio:", err);
      return url; // Fallback to remote URL
    }
  };

  // Fetch voices and precache samples side effects
  useEffect(() => {
    if (voices.length === 0) return;

    ensureAudioMode().catch(console.error);

    // Default to first voice if none selected
    if (!onboardingData.voice && voices.length > 0) {
      setSelected(voices[0].name);
    }

    // Precache and load voice samples in background
    voices.forEach(async (voice: Voice) => {
      if (voice.sample_url) {
        try {
          const audioUri = await getCachedAudio(
            voice.sample_url,
            `sample_${voice.id}.mp3`,
          );
          if (soundsRef.current[voice.id]) return; // Already loading/loaded
          const { sound: newSound } = await Audio.Sound.createAsync(
            { uri: audioUri },
            { shouldPlay: false, volume: 1.0, isMuted: false },
          );
          soundsRef.current[voice.id] = newSound;
        } catch (err) {
          console.error(`Error preloading voice ${voice.name}:`, err);
        }
      }
    });
  }, [voices]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      appStateRef.current = nextState;
    });

    return () => {
      subscription.remove();
    };
  }, []);

  // Release expo-av's hold on the shared iOS AVAudioSession the moment this
  // screen loses focus. The onboarding flow navigates voice → sharing →
  // /(sharing)/recording, but expo-router only *blurs* this screen (it stays
  // mounted in the stack with its Audio.Sound instances loaded), so the
  // unmount cleanup never runs. expo-av leaves the session ACTIVE in a
  // playback-only category (allowsRecordingIOS:false) — which starves
  // SFSpeechRecognizer on the recording screen, ending it at ~0ms in an
  // auto-restart loop. Stopping the sounds and disabling expo-av audio frees
  // the session so the recognizer can claim a recording-capable one. Re-entry
  // re-initialises via ensureAudioMode (guard reset below). iOS-only: Android's
  // recognizer doesn't have this cold-start audio-session conflict.
  useEffect(() => {
    if (isScreenFocused || Platform.OS !== "ios") return;

    (async () => {
      try {
        await Promise.allSettled(
          Object.values(soundsRef.current).map((s) => s.stopAsync()),
        );
        await Audio.setIsEnabledAsync(false);
        audioModeReadyRef.current = false;
      } catch (error) {
        console.warn(
          "[VoiceOnboarding] audio session release on blur failed:",
          error,
        );
      }
    })();
  }, [isScreenFocused]);

  useEffect(() => {
    if (
      !isLoading &&
      resolvedSelectedName &&
      resolvedSelectedName !== selected
    ) {
      setSelected(resolvedSelectedName);
    }
  }, [isLoading, resolvedSelectedName, selected]);

  // Cleanup sound
  useEffect(() => {
    return () => {
      clearPlaybackWatchdog();
      const sounds = Object.values(soundsRef.current);
      setTimeout(() => {
        sounds.forEach((s) => {
          s.stopAsync().catch(() => { });
          s.unloadAsync().catch(() => { });
        });
      }, 0);
    };
  }, []);

  const playVoice = async (voice: Voice) => {
    try {
      await ensureAudioMode();

      Sentry.addBreadcrumb({
        category: "audio",
        message: "playVoice called",
        level: "info",
        data: {
          voiceId: voice.id,
          voiceName: voice.name,
        },
      });

      // 1. If already playing this voice, stop it
      if (playing === voice.id) {
        clearPlaybackWatchdog();
        const sound = soundsRef.current[voice.id];
        if (sound) {
          await sound.stopAsync();
        }
        setPlaying(null);
        return;
      }

      // 2. Stop all other sounds
      clearPlaybackWatchdog();
      await Promise.allSettled(
        Object.values(soundsRef.current).map((s) => s.stopAsync()),
      );

      setSelected(voice.name);

      // 3. Get or load the sound
      let currentSound = soundsRef.current[voice.id];

      if (!currentSound) {
        if (!voice.sample_url) {
          console.warn("No sample URL for voice:", voice.name);
          showAndroidAudioAlert(
            "Ready to listen? Make sure your volume is up and Do Not Disturb is off",
          );
          return;
        }

        setLoadingAudio(voice.id);
        const audioUri = await getCachedAudio(
          voice.sample_url,
          `sample_${voice.id}.mp3`,
        );

        let newSound: Audio.Sound;
        try {
          const result = await Audio.Sound.createAsync(
            { uri: audioUri },
            { shouldPlay: false, volume: 1.0, isMuted: false },
          );
          newSound = result.sound;
        } catch (cacheLoadError) {
          console.warn("Cached audio load failed, trying remote URL:", cacheLoadError);
          const result = await Audio.Sound.createAsync(
            { uri: voice.sample_url },
            { shouldPlay: false, volume: 1.0, isMuted: false },
          );
          newSound = result.sound;
        }

        soundsRef.current[voice.id] = newSound;
        currentSound = newSound;
        setLoadingAudio(null);
      }

      await currentSound.setIsMutedAsync(false);
      await currentSound.setVolumeAsync(1.0);

      try {
        await currentSound.replayAsync();
      } catch (playError) {
        if (!isAudioFocusError(playError)) {
          throw playError;
        }

        await new Promise((resolve) => setTimeout(resolve, 350));
        if (!isAppInteractive()) {
          return;
        }
        await ensureAudioMode();
        await currentSound.replayAsync();
      }

      await new Promise((resolve) => setTimeout(resolve, 150));
      try {
        const statusAfterPlay = await currentSound.getStatusAsync();
        if (statusAfterPlay.isLoaded && !statusAfterPlay.isPlaying) {
          console.warn(
            "[VoiceOnboarding] replayAsync returned but audio not playing:",
            statusAfterPlay,
          );
          Sentry.addBreadcrumb({
            category: "audio",
            message: "replayAsync returned but not playing",
            level: "warning",
            data: {
              voiceId: voice.id,
              voiceName: voice.name,
            },
          });
          void clientLogService.log({
            level: "warn",
            event: "voice_onboarding_replay_not_playing",
            screen: "onboarding_voice",
            tag: voice.id,
            context: {
              voiceId: voice.id,
              voiceName: voice.name,
              status: statusAfterPlay,
            },
          });
          setPlaying(null);
          showAndroidAudioAlert(
            "Audio didn’t start. Raise volume, disable Silent Mode, and check Focus/Do Not Disturb.",
          );
          return;
        }
      } catch (error) {
        console.warn("[VoiceOnboarding] getStatusAsync after play failed:", error);
        Sentry.captureException(error);
        // Adjacent "not playing" branches already use warn; matching here so
        // device status quirks don't trip the hourly alert email.
        void clientLogService.log({
          level: "warn",
          event: "voice_onboarding_status_after_play_failed",
          message: error instanceof Error ? error.message : String(error),
          screen: "onboarding_voice",
          tag: voice.id,
        });
      }

      setPlaying(voice.id);
      startPlaybackWatchdog(voice.id);

      currentSound.setOnPlaybackStatusUpdate((status) => {
        if (status.isLoaded) {
          if (status.isPlaying) {
            clearPlaybackWatchdog();
          }
          if (status.didJustFinish) {
            setPlaying(null);
          }
        }
      });
    } catch (err) {
      console.warn("Error playing voice:", err);
      Sentry.captureException(err);
      // expo-av playback failure during onboarding — most commonly Android
      // audio-focus contention or a Silent Mode interaction. Warn-level so
      // these don't trip the hourly alert email for non-actionable cases.
      void clientLogService.log({
        level: "warn",
        event: "voice_onboarding_play_voice_failed",
        message: err instanceof Error ? err.message : String(err),
        screen: "onboarding_voice",
        tag: typeof playing === "string" ? playing : voice.id,
        context: {
          voiceId: voice.id,
          voiceName: voice.name,
          sampleUrl: voice.sample_url,
        },
      });
      clearPlaybackWatchdog();
      setPlaying(null);
      setLoadingAudio(null);
      showAndroidAudioAlert(
        "Audio didn’t start. Raise volume, disable Silent Mode, and check Focus/Do Not Disturb.",
      );
    }
  };

  useEffect(() => {
    if (
      isLoading ||
      hasInitialAutoplayRef.current ||
      voices.length === 0 ||
      !isAppInteractive() ||
      !isScreenFocused
    ) {
      return;
    }

    const initialVoiceName =
      resolvedSelectedName || selected || voices[0]?.name;
    const initialVoice =
      voices.find((voice) => voice.name === initialVoiceName) || voices[0];

    if (!initialVoice) {
      return;
    }

    hasInitialAutoplayRef.current = true;
    ensureAudioMode()
      .then(() => {
        if (!isAppInteractive() || !isScreenFocused) return;
        return playVoice(initialVoice);
      })
      .catch((error) => {
        console.error("Error auto-playing initial voice:", error);
      });
  }, [isLoading, voices, resolvedSelectedName, selected, isScreenFocused]);

  const handleContinue = protectNavigation(() => {
    // Stop any playing audio
    Object.values(soundsRef.current).forEach((s) => s.stopAsync());
    setOnboardingData({ voice: resolvedSelectedName || selected });

    // Navigate to Sharing Preference (Step 9 — bumped after path-goal insertion)
    setOnboardingStep(9);
    router.push("/(onboarding)/sharing");
  });

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <ScrollView
        contentContainerStyle={{ flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <View className="flex-1 px-6">
        {/* Header */}
        <View
          className="flex-row items-center justify-between"
          style={{ marginTop: 24 }}
        >
          <Pressable onPress={() => router.back()}>
            <Image
              source={require("@/assets/icons/Back_Button.png")}
              className="w-11 h-11"
              resizeMode="contain"
            />
          </Pressable>
        </View>

        {/* Question */}
        {/* Young Serif has tall caps/ascenders; lineHeight must stay ~1.4×
            fontSize (title = 28/32/36) or the first line clips at the top on
            iOS. The previous values (down to 1.0× on short screens) sheared off
            the top of "Choose". */}
        <ResponsiveText
          size="title"
          className="text-peach font-young-serif font-normal"
          style={{
            lineHeight: isCompactHeight
              ? scale({ compact: 38, regular: 42, wide: 46 })
              : scale({ compact: 40, regular: 46, wide: 50 }),
            marginTop: isCompactHeight ? 12 : 24,
          }}
        >
          Choose the voice that feels closest to your neshama.
        </ResponsiveText>

        {/* Subtitle */}
        <ResponsiveText
          size="body"
          className="text-light font-bricolage"
          style={{
            lineHeight: scale({ compact: 20, regular: 21, wide: 22 }),
            marginTop: isCompactHeight ? 8 : 16,
          }}
        >
          Each voice carries the same wisdom. Choose the sound that speaks to
          you.
        </ResponsiveText>

        {/* Voice Options - 2x2 Grid */}
        <View style={{ marginTop: isCompactHeight ? 20 : 32, gap: isCompactHeight ? 12 : 16 }}>
          {isLoading ? (
            <View className="items-center justify-center py-10">
              <ActivityIndicator color="#FFC479" size="large" />
            </View>
          ) : (
            <>
              {/* Row 1 */}
              <View className="flex-row" style={{ gap: isCompactHeight ? 12 : 16 }}>
                {voices.slice(0, 2).map((voice) => (
                  <Pressable
                    key={voice.id}
                    onPress={() => playVoice(voice)}
                    className="flex-1 flex-row items-center justify-center"
                    style={{
                      height: isCompactHeight ? 64 : 80,
                      borderRadius: 24,
                      gap: 10,
                      paddingHorizontal: 16,
                      paddingVertical: 10,
                      backgroundColor:
                        selected === voice.name ? "#FFC479" : "#252941",
                      borderWidth: 1.5,
                      borderColor: "#FFC479",
                    }}
                  >
                    {loadingAudio === voice.id ? (
                      <ActivityIndicator
                        size="small"
                        color={selected === voice.name ? "#1C1F33" : "#FFC479"}
                      />
                    ) : (
                      <Ionicons
                        name={playing === voice.id ? "pause" : "play"}
                        size={24}
                        color={selected === voice.name ? "#1C1F33" : "#FFC479"}
                      />
                    )}
                    <ResponsiveText
                      size="xlarge"
                      className="font-bricolage-semibold"
                      style={{
                        lineHeight: scale({ compact: 22, regular: 24, wide: 26 }),
                        color: selected === voice.name ? "#1C1F33" : "#FFC479",
                      }}
                    >
                      {voice.name}
                    </ResponsiveText>
                  </Pressable>
                ))}
              </View>
              {/* Row 2 */}
              <View className="flex-row" style={{ gap: isCompactHeight ? 12 : 16 }}>
                {voices.slice(2, 4).map((voice) => (
                  <Pressable
                    key={voice.id}
                    onPress={() => playVoice(voice)}
                    className="flex-1 flex-row items-center justify-center"
                    style={{
                      height: isCompactHeight ? 64 : 80,
                      borderRadius: 24,
                      gap: 10,
                      paddingHorizontal: 16,
                      paddingVertical: 10,
                      backgroundColor:
                        selected === voice.name ? "#FFC479" : "#252941",
                      borderWidth: 1.5,
                      borderColor: "#FFC479",
                    }}
                  >
                    {loadingAudio === voice.id ? (
                      <ActivityIndicator
                        size="small"
                        color={selected === voice.name ? "#1C1F33" : "#FFC479"}
                      />
                    ) : (
                      <Ionicons
                        name={playing === voice.id ? "pause" : "play"}
                        size={24}
                        color={selected === voice.name ? "#1C1F33" : "#FFC479"}
                      />
                    )}
                    <ResponsiveText
                      size="xlarge"
                      className="font-bricolage-semibold"
                      style={{
                        lineHeight: scale({ compact: 22, regular: 24, wide: 26 }),
                        color: selected === voice.name ? "#1C1F33" : "#FFC479",
                      }}
                    >
                      {voice.name}
                    </ResponsiveText>
                  </Pressable>
                ))}
              </View>
            </>
          )}
        </View>

        {/* Spacer - pushes preview card and button to bottom */}
        <View className="flex-1" />

        {/* Preview Card */}
        <View
          className="bg-night items-center justify-center"
          style={{
            // Card collapses on short screens (iPhone SE) so the Continue
            // button stays above the home indicator without scrolling.
            height: isCompactHeight ? 96 : 135,
            borderRadius: 30,
            padding: isCompactHeight ? 16 : 24,
            gap: 8,
          }}
        >
          {resolvedSelectedName ? (
            <ResponsiveText
              size="xlarge"
              className="text-peach font-bricolage-bold text-center"
              style={{
                lineHeight: scale({ compact: 24, regular: 26, wide: 28 }),
              }}
            >
              {resolvedSelectedName}
            </ResponsiveText>
          ) : null}
          {/* <Text
            className="text-light font-bricolage text-center"
            style={{ fontSize: 15, lineHeight: 19, opacity: 0.45 }}
          >
            {voices.find((v) => v.name === selected)?.meaning || "This moment is for you"}
          </Text> */}
          <ResponsiveText
            size="xlarge"
            className="text-light font-bricolage text-center"
            style={{
              lineHeight: scale({ compact: 24, regular: 26, wide: 28 }),
            }}
          >
            Take a breath.
          </ResponsiveText>
        </View>

        {/* Continue Button — uses OnboardingFooter so this screen
            matches the rest of the onboarding flow (consistent bottom
            spacing + safe-area handling for the home indicator). */}
        <View style={{ marginTop: isCompactHeight ? 16 : 32 }}>
          <OnboardingFooter
            primaryLabel="Choose this voice"
            onPrimaryPress={handleContinue}
            primaryDisabled={!selected}
          />
        </View>
        </View>
      </ScrollView>

      {/* <CustomAlert
        visible={audioAlertVisible}
        title="Audio not playing?"
        message={audioAlertMessage}
        primaryButton={{
          text: "Got it",
          onPress: () => setAudioAlertVisible(false),
        }}
        onRequestClose={() => setAudioAlertVisible(false)}
      /> */}
    </SafeAreaView>
  );
}
