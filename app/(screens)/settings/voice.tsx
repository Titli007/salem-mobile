import { View, Pressable, ActivityIndicator, Alert } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Button } from "@/components/ui";
import { ScreenHeader, ResponsiveText } from "@/components/shared";
import { useState, useEffect, useMemo, useRef } from "react";
import { supabase } from "@/lib/supabase";
import { Audio } from "expo-av";
import * as FileSystem from "expo-file-system";
import { useUserStore } from "@/stores/userStore";
import { useAuth } from "@/hooks";
import { authService } from "@/services";
import type { Voice, VoiceOption } from "@/types";
import { denormalizeVoicePreference } from "@/services/onboardingService";

// Fallback voices in case API fails
const FALLBACK_VOICES: Voice[] = [
  {
    id: "v1",
    name: "Liora",
    gender: "Female",
    meaning: "My Light",
    sample_url: "",
    elevenlabs_id: "",
    status: "active",
  },
  {
    id: "v2",
    name: "Talia",
    gender: "Female",
    meaning: "Dew from God",
    sample_url: "",
    elevenlabs_id: "",
    status: "active",
  },
  {
    id: "v3",
    name: "Eitan",
    gender: "Male",
    meaning: "Strong / Enduring",
    sample_url: "",
    elevenlabs_id: "",
    status: "active",
  },
  {
    id: "v4",
    name: "Noam",
    gender: "Male",
    meaning: "Pleasantness / Grace",
    sample_url: "",
    elevenlabs_id: "",
    status: "active",
  },
];

export default function VoiceSettingsScreen() {
  const { user } = useAuth();
  const { onboardingData, setOnboardingData } = useUserStore();
  const [voices, setVoices] = useState<Voice[]>([]);
  const [selected, setSelected] = useState<VoiceOption>(
    onboardingData.voice || "",
  );
  const [playing, setPlaying] = useState<string | null>(null);
  const [loadingAudio, setLoadingAudio] = useState<string | null>(null);
  const soundsRef = useRef<Record<string, Audio.Sound>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const resolvedSelectedName = useMemo(() => {
    if (isLoading || !selected) return "";
    const byName = voices.find((voice) => voice.name === selected)?.name;
    if (byName) return byName;
    const denormalized = denormalizeVoicePreference(selected);
    return voices.find((voice) => voice.name === denormalized)?.name ?? "";
  }, [isLoading, selected, voices]);

  // Sync selected voice from store when it loads
  useEffect(() => {
    if (onboardingData.voice && !selected) {
      setSelected(onboardingData.voice);
    }
  }, [onboardingData.voice, selected]);

  useEffect(() => {
    if (!isLoading && resolvedSelectedName && resolvedSelectedName !== selected) {
      setSelected(resolvedSelectedName);
    }
  }, [isLoading, resolvedSelectedName, selected]);

  // Helper function to get cached audio path or download it
  const getCachedAudio = async (url: string, filename: string) => {
    // @ts-ignore - cacheDirectory might not be in types but exists in runtime
    const cacheDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
    if (!cacheDir) return url;

    const fileUri = `${cacheDir}${filename}`;
    const fileInfo = await FileSystem.getInfoAsync(fileUri);

    if (fileInfo.exists) {
      return fileUri;
    }

    try {
      const downloadRes = await FileSystem.downloadAsync(url, fileUri);
      return downloadRes.uri;
    } catch (err) {
      console.error("Error downloading audio:", err);
      return url; // Fallback to remote URL
    }
  };

  // Fetch voices and precache samples
  useEffect(() => {
    async function fetchVoices() {
      try {
        const { data, error } = await supabase.functions.invoke("get-voices");
        if (error) throw error;
        const fetchedVoices = data || FALLBACK_VOICES;
        setVoices(fetchedVoices);

        // Precache and load voice samples in background
        fetchedVoices.forEach(async (voice: Voice) => {
          if (voice.sample_url) {
            try {
              const audioUri = await getCachedAudio(
                voice.sample_url,
                `sample_${voice.id}.mp3`,
              );
              if (soundsRef.current[voice.id]) return; // Already loading/loaded
              const { sound: newSound } = await Audio.Sound.createAsync(
                { uri: audioUri },
                { shouldPlay: false },
              );
              soundsRef.current[voice.id] = newSound;
            } catch (err) {
              console.error(`Error preloading voice ${voice.name}:`, err);
            }
          }
        });
      } catch (err) {
        console.error("Error fetching voices:", err);
        setVoices(FALLBACK_VOICES);
      } finally {
        setIsLoading(false);
      }
    }
    fetchVoices();
  }, []);

  // Cleanup sound
  useEffect(() => {
    return () => {
      const sounds = Object.values(soundsRef.current);
      setTimeout(() => {
        sounds.forEach((s) => {
          s.stopAsync().catch(() => {});
          s.unloadAsync().catch(() => {});
        });
      }, 0);
    };
  }, []);

  const playVoice = async (voice: Voice) => {
    try {
      // 1. If already playing this voice, stop it
      if (playing === voice.id) {
        const sound = soundsRef.current[voice.id];
        if (sound) {
          await sound.stopAsync();
        }
        setPlaying(null);
        return;
      }

      // 2. Stop all other sounds
      await Promise.all(
        Object.values(soundsRef.current).map((s) => s.stopAsync()),
      );

      setSelected(voice.name);

      // 3. Get or load the sound
      let currentSound = soundsRef.current[voice.id];

      if (!currentSound) {
        if (!voice.sample_url) {
          console.warn("No sample URL for voice:", voice.name);
          return;
        }

        setLoadingAudio(voice.id);
        const audioUri = await getCachedAudio(
          voice.sample_url,
          `sample_${voice.id}.mp3`,
        );

        const { sound: newSound } = await Audio.Sound.createAsync(
          { uri: audioUri },
          { shouldPlay: true },
        );
        soundsRef.current[voice.id] = newSound;
        currentSound = newSound;
        setLoadingAudio(null);
      } else {
        // Already loaded, just play from beginning
        await currentSound.playFromPositionAsync(0);
      }

      setPlaying(voice.id);

      currentSound.setOnPlaybackStatusUpdate((status) => {
        if (status.isLoaded && status.didJustFinish) {
          setPlaying(null);
        }
      });
    } catch (err) {
      console.error("Error playing voice:", err);
      setPlaying(null);
      setLoadingAudio(null);
    }
  };

  const handleBack = () => {
    Object.values(soundsRef.current).forEach((s) => s.stopAsync());
    router.back();
  };

  const handleSave = async () => {
    Object.values(soundsRef.current).forEach((s) => s.stopAsync());
    setIsSaving(true);

    try {
      // 1. Save locally in store
      setOnboardingData({ voice: resolvedSelectedName || selected });

      // 2. Save to Supabase if user is logged in
      if (user?.id) {
        await authService.updateProfile(user.id, {
          voice_preference: resolvedSelectedName || selected,
        });
        console.log("[VoiceSettings] Saved voice preference to DB:", selected);
      }

      router.back();
    } catch (error) {
      console.error("[VoiceSettings] Failed to save voice:", error);
      Alert.alert("Error", "Failed to save your voice preference. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <View className="flex-1 px-6 pt-4">
        <ScreenHeader
          title="Voice"
          onBackPress={handleBack}
          centerTitle
        />

        {/* Content */}
        <View style={{ gap: 12 }}>
          <ResponsiveText
            size="subheading"
            className="text-light font-bricolage-medium"
          >
            Choose the voice that feels closest to your neshama.
          </ResponsiveText>
          <ResponsiveText
            size="body"
            className="text-light font-bricolage"
            lineHeightRatio={1.31}
          >
            Each voice carries the same wisdom. Choose the sound that speaks to
            you.
          </ResponsiveText>
        </View>

        {/* Voice Options - 2x2 Grid */}
        <View style={{ marginTop: 24, gap: 16 }}>
          {isLoading ? (
            <View className="items-center justify-center py-10">
              <ActivityIndicator color="#FFC479" size="large" />
            </View>
          ) : (
            <>
              <View className="flex-row" style={{ gap: 16 }}>
                {voices.slice(0, 2).map((voice) => {
                  const isSelected = selected === voice.name;
                  return (
                    <Pressable
                      key={voice.id}
                      onPress={() => playVoice(voice)}
                      className={`flex-1 flex-row items-center justify-center ${isSelected ? "bg-peach" : "bg-night"
                        }`}
                      style={{
                        height: 80,
                        borderRadius: 24,
                        borderWidth: 1.5,
                        borderColor: "#FFC479",
                        gap: 10,
                      }}
                    >
                      {loadingAudio === voice.id ? (
                        <ActivityIndicator
                          size="small"
                          color={isSelected ? "#1C1F33" : "#FFC479"}
                        />
                      ) : (
                        <Ionicons
                          name={playing === voice.id ? "pause" : "play"}
                          size={24}
                          color={isSelected ? "#1C1F33" : "#FFC479"}
                        />
                      )}
                      <ResponsiveText
                        size="xlarge"
                        className={`font-bricolage-semibold ${isSelected ? "text-dark" : "text-peach"
                          }`}
                      >
                        {voice.name}
                      </ResponsiveText>
                    </Pressable>
                  );
                })}
              </View>
              <View className="flex-row" style={{ gap: 16 }}>
                {voices.slice(2, 4).map((voice) => {
                  const isSelected = selected === voice.name;
                  return (
                    <Pressable
                      key={voice.id}
                      onPress={() => playVoice(voice)}
                      className={`flex-1 flex-row items-center justify-center ${isSelected ? "bg-peach" : "bg-night"
                        }`}
                      style={{
                        height: 80,
                        borderRadius: 24,
                        borderWidth: 1.5,
                        borderColor: "#FFC479",
                        gap: 10,
                      }}
                    >
                      {loadingAudio === voice.id ? (
                        <ActivityIndicator
                          size="small"
                          color={isSelected ? "#1C1F33" : "#FFC479"}
                        />
                      ) : (
                        <Ionicons
                          name={playing === voice.id ? "pause" : "play"}
                          size={24}
                          color={isSelected ? "#1C1F33" : "#FFC479"}
                        />
                      )}
                      <ResponsiveText
                        size="xlarge"
                        className={`font-bricolage-semibold ${isSelected ? "text-dark" : "text-peach"
                          }`}
                      >
                        {voice.name}
                      </ResponsiveText>
                    </Pressable>
                  );
                })}
              </View>
            </>
          )}
        </View>

        {/* Spacer */}
        <View className="flex-1" />

        {resolvedSelectedName && (
          <View
            className="bg-night items-center"
            style={{ borderRadius: 30, padding: 24, gap: 8, marginBottom: 16 }}
          >
            <ResponsiveText
              size="xlarge"
              className="text-peach font-bricolage-bold text-center"
            >
              {resolvedSelectedName}
            </ResponsiveText>
            {/* <Text className="text-light text-base font-bricolage text-center" style={{ lineHeight: 19, opacity: 0.45 }}>
              {voices.find((v) => v.name === selected)?.meaning || "This moment is for you"}
            </Text> */}
            <ResponsiveText
              size="xlarge"
              className="text-light font-bricolage text-center"
            >
              Take a breath.
            </ResponsiveText>
          </View>
        )}

        {/* Save Button */}
        <Button onPress={handleSave} disabled={isSaving} className="mb-8">
          {isSaving ? "Saving..." : "Choose this one"}
        </Button>
      </View>
    </SafeAreaView>
  );
}
