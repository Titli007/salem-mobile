import { View, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ReflectionAudioPlayer } from "@/components/audio/ReflectionAudioPlayer";
import { reflectionService, ReflectionPlayerService } from "@/services";
import { useUserStore } from "@/stores/userStore";
import { ScreenHeader } from "@/components/shared/ScreenHeader";
import { ResponsiveText } from "@/components/shared";
import type { Reflection } from "@/types";

export default function ReflectionAudioScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [reflection, setReflection] = useState<Reflection | null>(null);
  const [voiceId, setVoiceId] = useState<string | null>(null);
  const [storyAudioUrl, setStoryAudioUrl] = useState("");
  const [bridgeAudioUrl, setBridgeAudioUrl] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { onboardingData } = useUserStore();
  const preferredVoice = onboardingData.voice || "Liora";

  useEffect(() => {
    const load = async () => {
      if (!id) {
        setError("No reflection ID provided");
        setIsLoading(false);
        return;
      }

      try {
        setIsLoading(true);

        const [reflectionData, voice] = await Promise.all([
          reflectionService.getReflection(id),
          reflectionService.getVoiceByName(preferredVoice),
        ]);

        const localStoryUri =
          await ReflectionPlayerService.getLocalAudioUriIfExists(
            reflectionData.id,
            voice.id,
            "story",
          );

        const localBridgeUri =
          await ReflectionPlayerService.getLocalAudioUriIfExists(
            reflectionData.id,
            voice.id,
            "bridge",
          );

        let resolvedStoryAudioUrl = localStoryUri || "";
        let resolvedBridgeAudioUrl = localBridgeUri || "";

        if (!resolvedStoryAudioUrl && reflectionData.story_id) {
          resolvedStoryAudioUrl = await reflectionService.getStoryAudioUrl(
            reflectionData.story_id,
            preferredVoice,
          );
        }

        if (!resolvedStoryAudioUrl) {
          const generatedAudio =
            await reflectionService.generateReflectionAudio(
              reflectionData.id,
              voice.id,
            );
          resolvedStoryAudioUrl = generatedAudio.story_audio_url || "";
          if (!resolvedBridgeAudioUrl) {
            resolvedBridgeAudioUrl = generatedAudio.bridge_audio_url || "";
          }
        }

        if (!resolvedStoryAudioUrl) {
          throw new Error("Story audio not available");
        }

        setReflection(reflectionData);
        setVoiceId(voice.id);
        setStoryAudioUrl(resolvedStoryAudioUrl);
        setBridgeAudioUrl(resolvedBridgeAudioUrl);
        setError(null);
      } catch (err: any) {
        console.error("Error loading reflection audio:", err);
        setError(err?.message || "Failed to load reflection audio");
      } finally {
        setIsLoading(false);
      }
    };

    void load();
  }, [id, preferredVoice]);

  if (isLoading) {
    return (
      <SafeAreaView className="flex-1 bg-dark items-center justify-center">
        <ActivityIndicator size="large" color="#F5D5C8" />
        <ResponsiveText
          size="xlarge"
          className="text-light font-bricolage mt-4"
        >
          Preparing audio...
        </ResponsiveText>
      </SafeAreaView>
    );
  }

  if (error || !reflection || !voiceId || !storyAudioUrl) {
    return (
      <SafeAreaView className="flex-1 bg-dark px-6 pt-4">
        <ScreenHeader title="" onBackPress={() => router.back()} rightAction="none" />
        <View className="flex-1 items-center justify-center">
          <ResponsiveText
            size="xlarge"
            className="text-red-400 font-bricolage text-center"
          >
            {error || "Audio unavailable"}
          </ResponsiveText>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-dark px-6 pt-4">
      <View style={{ marginBottom: 16 }}>
        <ScreenHeader title="" onBackPress={() => router.back()} rightAction="none" />
      </View>

      <ReflectionAudioPlayer
        reflectionId={reflection.id}
        voiceId={voiceId}
        storyAudioUrl={storyAudioUrl}
        bridgeAudioUrl={bridgeAudioUrl || undefined}
        title={
          reflection.story_title || reflection.canonical_ref || "Reflection"
        }
        artist={preferredVoice}
        subtitle={reflection.practices_theme || "Practice theme"}
        autoStart
        onSessionEnd={() => {
          router.replace({
            pathname: "/(screens)/story-complete" as any,
            params: {
              reflectionId: reflection.id,
              storyId: reflection.story_id || "",
              completionType: "listen",
            },
          });
        }}
      />
    </SafeAreaView>
  );
}
