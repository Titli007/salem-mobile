import {
  View,
  Pressable,
  Image,
  ScrollView,
  ImageBackground,
  ActivityIndicator,
  Share,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui";
import { ScreenHeader, ResponsiveText } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { PathContextStrip } from "@/components/path";
import { usePath } from "@/hooks/usePath";
import { LOCK_BOOST_STATUS_KEY } from "@/hooks/useLockBoostStatus";
import { getHebrewAwareTextStyle } from "@/utils/hebrew";
import { useEffect, useState, useCallback, useRef } from "react";
import { Animated } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { finishedReadingService, reflectionService, ReflectionPlayerService } from "@/services";
import { useReflectionStore } from "@/stores/reflectionStore";
import { useUserStore } from "@/stores/userStore";
import { supabase } from "@/lib/supabase";
import type { Reflection } from "@/types";
import { Ionicons } from "@expo/vector-icons";
import { BRAND } from '@/constants/brand';

// Reflection - Detail Screen (No Tabs)
export default function ReflectionDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { scale } = useResponsiveLayout();
  const isFocused = useIsFocused();
  const [reflection, setReflection] = useState<Reflection | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const { onboardingData, user } = useUserStore();
  const preferredVoice = onboardingData.voice || "Liora";
  const scrollViewRef = useRef<ScrollView | null>(null);
  const [showScrollHint, setShowScrollHint] = useState(false);
  const scrollLayoutHeightRef = useRef(0);
  const scrollContentHeightRef = useRef(0);
  const scrollOffsetYRef = useRef(0);
  const [hasMeasuredScrollability, setHasMeasuredScrollability] = useState(false);
  const initialIsScrollableRef = useRef(false);
  // Custom white scrollbar — replaces the native one so iOS + Android render
  // the same indicator and we can add a gap to the text.
  const scrollY = useRef(new Animated.Value(0)).current;
  const [scrollLayoutH, setScrollLayoutH] = useState(0);
  const [scrollContentH, setScrollContentH] = useState(0);

  // Path v0.1 — show a peach context strip when the reflection belongs to a
  // Path. We use `reflection.path_id` as the authoritative discriminator
  // (the column was added in migration 20260511120100). The active path is
  // used only to pull the intention text for display.
  const { activePath } = usePath();
  const [pathIntentionOverride, setPathIntentionOverride] = useState<string | null>(null);
  const reflectionPathId = (reflection as { path_id?: string | null } | null)?.path_id ?? null;
  const isPathReflection = Boolean(reflectionPathId);
  const pathDay = isPathReflection ? reflection?.journey_day ?? null : null;
  const pathIntention =
    isPathReflection && activePath && activePath.id === reflectionPathId
      ? activePath.intention
      : pathIntentionOverride;
  const showPathStrip =
    isPathReflection && Boolean(pathDay) && Boolean(pathIntention);

  const [hasReachedEnd, setHasReachedEnd] = useState(false);
  const finishedReadingOpacity = useRef(new Animated.Value(0)).current;
  const [isFinishingReading, setIsFinishingReading] = useState(false);

  const handleScrollHintPress = useCallback(() => {
    const currentOffset = scrollOffsetYRef.current;
    const pageHeight = scrollLayoutHeightRef.current;

    if (!pageHeight) {
      scrollViewRef.current?.scrollToEnd({ animated: true });
      return;
    }

    const nextOffset = currentOffset + pageHeight * 0.8;
    scrollViewRef.current?.scrollTo({ y: nextOffset, animated: true });
  }, []);

  // Mark reflection as viewed when visiting detail page
  useEffect(() => {
    if (!id) return;

    const { markAsViewed } = useReflectionStore.getState();
    markAsViewed(id);

    reflectionService
      .markAsViewed(id)
      .then(() => {
        void queryClient.invalidateQueries({
          queryKey: LOCK_BOOST_STATUS_KEY,
        });
      })
      .catch((err) => {
        console.warn("Failed to persist viewed state:", err);
      });
  }, [id, queryClient]);

  useEffect(() => {
    let cancelled = false;
    setPathIntentionOverride(null);

    if (!reflectionPathId || activePath?.id === reflectionPathId) return;

    void supabase
      .from("paths")
      .select("intention")
      .eq("id", reflectionPathId)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled && data?.intention) {
          setPathIntentionOverride(data.intention);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [reflectionPathId, activePath?.id]);

  // Fetch reflection data
  useEffect(() => {
    const fetchReflection = async () => {
      if (!id) {
        setError("No reflection ID provided");
        setIsLoading(false);
        return;
      }

      try {
        setIsLoading(true);
        const data = await reflectionService.getReflection(id);
        setReflection(data);
        setError(null);
      } catch (err: any) {
        console.error("Error fetching reflection:", err);
        setError(err?.message || "Failed to load reflection");
      } finally {
        setIsLoading(false);
      }
    };

    fetchReflection();
  }, [id]);

  useEffect(() => {
    if (!reflection?.id) return;

    let isActive = true;

    const prefetch = async () => {
      try {
        const voice = await reflectionService.getVoiceByName(preferredVoice);
        if (!isActive) return;

        const [localStoryUri, localBridgeUri] = await Promise.all([
          ReflectionPlayerService.getLocalAudioUriIfExists(
            reflection.id,
            voice.id,
            "story",
          ),
          ReflectionPlayerService.getLocalAudioUriIfExists(
            reflection.id,
            voice.id,
            "bridge",
          ),
        ]);

        if (localStoryUri && localBridgeUri) {
          return;
        }

        let storyUrl = localStoryUri || "";
        let bridgeUrl = localBridgeUri || "";

        if (!storyUrl && reflection.story_id) {
          storyUrl = await reflectionService.getStoryAudioUrl(
            reflection.story_id,
            preferredVoice,
          );
        }

        if (!storyUrl) {
          const generated = await reflectionService.generateReflectionAudio(
            reflection.id,
            voice.id,
          );
          storyUrl = generated.story_audio_url || "";
          bridgeUrl = bridgeUrl || generated.bridge_audio_url || "";
        }

        if (!isActive) return;

        await Promise.all([
          storyUrl
            ? ReflectionPlayerService.prefetchAudio(
                storyUrl,
                reflection.id,
                voice.id,
                "story",
              )
            : Promise.resolve(""),
          bridgeUrl
            ? ReflectionPlayerService.prefetchAudio(
                bridgeUrl,
                reflection.id,
                voice.id,
                "bridge",
              )
            : Promise.resolve(""),
        ]);
      } catch (err) {
        console.warn("Failed to prefetch reflection audio:", err);
      }
    };

    void prefetch();

    return () => {
      isActive = false;
    };
  }, [reflection?.id, reflection?.story_id, preferredVoice]);

  const handleReadToMe = useCallback(() => {
    if (!reflection) return;
    router.push({
      pathname: "/(screens)/reflection/audio" as any,
      params: { id: reflection.id },
    });
  }, [reflection]);

  const handleFinishedReading = useCallback(async () => {
    if (!reflection || isFinishingReading) return;

    setIsFinishingReading(true);

    try {
      await finishedReadingService.update({
        reflectionId: reflection.id,
        isFinishedReading: true,
      });

      router.replace({
        pathname: "/(screens)/story-complete" as any,
        params: {
          reflectionId: reflection.id,
          storyId: reflection.story_id || "",
          completionType: "read",
        },
      });
    } catch (err) {
      console.warn("Failed to mark finished reading:", err);
      setIsFinishingReading(false);
    }
  }, [reflection, isFinishingReading]);

  const handleDoPractice = () => {
    // Navigate to first practice (Echo) for this reflection
    // Practice IDs are formatted as `${reflectionId}-${dayNumber}` (0, 1, 2)
    if (reflection) {
      router.push({
        pathname: "/(screens)/practice/[id]" as any,
        params: { id: `${reflection.id}-0` },
      });
    }
  };

  const handleShareSpark = () => {
    if (reflection) {
      router.push({
        pathname: "/(screens)/spark/selection" as any,
        params: { reflectionId: reflection.id },
      });
    }
  };

  const handleShare = useCallback(async () => {
    if (!reflection) return;

    try {
      const title = reflection.story_title || `My ${BRAND.name} Reflection`;
      const message = `"${reflection.bridge_text}"\n\n— From my ${BRAND.name} reflection`;

      await Share.share({
        title,
        message,
      });
    } catch (err: any) {
      if (err.name !== "AbortError") {
        console.error("Share error:", err);
      }
    }
  }, [reflection]);

  // Loading state
  if (isLoading) {
    return (
      <SafeAreaView className="flex-1 bg-dark items-center justify-center">
        <ActivityIndicator size="large" color="#F5D5C8" />
        <ResponsiveText
          size="xlarge"
          className="text-light font-bricolage mt-4"
        >
          Loading reflection...
        </ResponsiveText>
      </SafeAreaView>
    );
  }

  // Error state
  if (error || !reflection) {
    return (
      <SafeAreaView className="flex-1 bg-dark px-6 pt-4">
        <ScreenHeader title="" onBackPress={() => router.back()} rightAction="none" />
        <View className="flex-1 items-center justify-center">
          <ResponsiveText
            size="xlarge"
            className="text-red-400 font-bricolage text-center mb-4"
          >
            {error || "Reflection not found"}
          </ResponsiveText>
          <Button onPress={() => router.replace("/(main)")}>Go Home</Button>
        </View>
      </SafeAreaView>
    );
  }

  // Get reflection title from story title or canonical ref
  const reflectionTitle =
    reflection.story_title || reflection.canonical_ref || "Your Reflection";

  const hasAlreadyFinishedReading = Boolean(
    (reflection as any).is_finished_reading,
  );

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <View className="flex-1 px-6 pt-4">
        <ScreenHeader
          title={reflectionTitle}
          onBackPress={() => router.back()}
        />

        {showPathStrip && pathDay && pathIntention ? (
          <PathContextStrip day={pathDay} intention={pathIntention} />
        ) : null}

        {/* Reflection Card */}
        <View
          className="flex-1 bg-night rounded-3xl p-4 pl-6 mb-6"
          style={{ position: "relative" }}
        >
          {/* Opening Quote */}
          <ResponsiveText
            size="title"
            className="text-light font-serif mb-2"
          >
            "
          </ResponsiveText>

          {/* Scrollable Reflection Text */}
          <View style={{ flex: 1, position: "relative" }}>
          <Animated.ScrollView
            ref={(node: any) => {
              // Animated.ScrollView's ref is the inner ScrollView instance
              // (.scrollTo / .scrollToEnd live there). We coerce because the
              // generic type from Animated wraps the underlying component.
              scrollViewRef.current = node as ScrollView | null;
            }}
            className="flex-1"
            showsVerticalScrollIndicator={false}
            scrollEventThrottle={16}
            contentContainerStyle={{ paddingRight: 14 }}
            onLayout={(event) => {
              const h = event.nativeEvent.layout.height;
              scrollLayoutHeightRef.current = h;
              setScrollLayoutH(h);
              const isScrollable =
                scrollContentHeightRef.current > h + 24;
              initialIsScrollableRef.current = isScrollable;
              setHasMeasuredScrollability(true);
              setShowScrollHint(isScrollable);
            }}
            onContentSizeChange={(_width, height) => {
              scrollContentHeightRef.current = height;
              setScrollContentH(height);
              const isScrollable =
                height > scrollLayoutHeightRef.current + 24;
              initialIsScrollableRef.current = isScrollable;
              setHasMeasuredScrollability(true);
              setShowScrollHint(isScrollable);
            }}
            onScroll={Animated.event(
              [{ nativeEvent: { contentOffset: { y: scrollY } } }],
              {
                useNativeDriver: true,
                listener: (event: any) => {
                  const {
                    contentOffset,
                    contentSize,
                    layoutMeasurement,
                  } = event.nativeEvent;
                  scrollOffsetYRef.current = contentOffset.y;
                  const isScrollable =
                    contentSize.height > layoutMeasurement.height + 24;
                  if (!isScrollable) {
                    if (showScrollHint) setShowScrollHint(false);
                    return;
                  }

                  const nearEnd =
                    contentOffset.y + layoutMeasurement.height >=
                    contentSize.height - 50;

                  if (!hasAlreadyFinishedReading && nearEnd && !hasReachedEnd) {
                    setHasReachedEnd(true);
                    Animated.timing(finishedReadingOpacity, {
                      toValue: 1,
                      duration: 400,
                      useNativeDriver: true,
                    }).start();
                  }

                  const atBottom =
                    contentOffset.y + layoutMeasurement.height >=
                    contentSize.height - 24;
                  setShowScrollHint(!atBottom);
                },
              },
            )}
          >
            {/* Story Content — RTL/right-aligned automatically when Hebrew is detected. */}
            {reflection.story_content && (
              <ResponsiveText
                size="xlarge"
                className="text-light font-bricolage"
                style={{
                  lineHeight: scale({ compact: 26, regular: 28, wide: 30 }),
                  ...getHebrewAwareTextStyle(reflection.story_content, "justify"),
                }}
              >
                {reflection.story_content}
              </ResponsiveText>
            )}

            {/* Gap between story and bridge */}
            {reflection.story_content && <View style={{ height: 24 }} />}

            {/* Bridge Text (personalized reflection) */}
            <ResponsiveText
              size="xlarge"
              className="text-light font-bricolage"
              style={{
                lineHeight: scale({ compact: 26, regular: 28, wide: 30 }),
                ...getHebrewAwareTextStyle(reflection.bridge_text, "justify"),
              }}
            >
              {reflection.bridge_text}
            </ResponsiveText>
          </Animated.ScrollView>

          {/* Custom white scroll indicator — replaces the platform-default
              bar so iOS and Android both render the same thin white pill,
              positioned at the inner edge of the card. */}
          {scrollContentH > scrollLayoutH + 24 && scrollLayoutH > 0 ? (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                top: 0,
                right: 0,
                bottom: 0,
                width: 3,
              }}
            >
              <Animated.View
                style={{
                  width: 3,
                  borderRadius: 1.5,
                  backgroundColor: "rgba(244, 246, 255, 0.6)",
                  height: Math.max(
                    (scrollLayoutH * scrollLayoutH) /
                      Math.max(scrollContentH, 1),
                    30,
                  ),
                  transform: [
                    {
                      translateY: scrollY.interpolate({
                        inputRange: [0, Math.max(scrollContentH - scrollLayoutH, 1)],
                        outputRange: [
                          0,
                          Math.max(
                            scrollLayoutH -
                              Math.max(
                                (scrollLayoutH * scrollLayoutH) /
                                  Math.max(scrollContentH, 1),
                                30,
                              ),
                            0,
                          ),
                        ],
                        extrapolate: "clamp",
                      }),
                    },
                  ],
                }}
              />
            </View>
          ) : null}
          </View>

          {/* Closing Quote */}
          <View className="items-end">
            <ResponsiveText
              size="title"
              className="text-light font-serif rotate-180"
            >
              "
            </ResponsiveText>
          </View>

          {showScrollHint ? (
            <View
              pointerEvents="box-none"
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                bottom: 10,
                alignItems: "center",
              }}
            >
              <Pressable
                onPress={handleScrollHintPress}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 6,
                }}
              >
                <Ionicons name="chevron-down" size={22} color="#F5D5C8" />
              </Pressable>
            </View>
          ) : null}

          {!hasAlreadyFinishedReading ? (
            <Animated.View
              pointerEvents={hasReachedEnd ? "auto" : "none"}
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                bottom: 6,
                alignItems: "center",
                opacity: finishedReadingOpacity,
              }}
            >
              <Pressable
                onPress={() => void handleFinishedReading()}
                disabled={isFinishingReading}
                style={{
                  backgroundColor: "#FFC479",
                  borderRadius: 22,
                  paddingVertical: 8,
                  paddingHorizontal: 18,
                  alignItems: "center",
                  flexDirection: "row",
                  justifyContent: "center",
                  gap: 8,
                  opacity: isFinishingReading ? 0.6 : 1,
                }}
              >
                {isFinishingReading ? (
                  <ActivityIndicator size="small" color="#1D2233" />
                ) : null}
                <ResponsiveText size="body" className="text-dark font-bricolage-semibold">
                  {isFinishingReading ? "Finishing..." : "I've finished reading"}
                </ResponsiveText>
              </Pressable>
            </Animated.View>
          ) : null}
        </View>

        {/* Action Buttons */}
        <View className="gap-3 mb-6">
          {/* Read this to me Button - with background image */}
          <Pressable onPress={handleReadToMe}>
            <ImageBackground
              source={require("@/assets/images/read_this_to_me_bg.png")}
              className="h-14 rounded-3xl overflow-hidden"
              imageStyle={{ borderRadius: 24 }}
            >
              <View className="flex-1 flex-row items-center justify-center gap-2">
                <ResponsiveText
                  size="xlarge"
                  className="text-dark font-bricolage-semibold"
                >
                  Read this to me
                </ResponsiveText>
              </View>
            </ImageBackground>
          </Pressable>

          {/* Do this practice Button */}
          <Button onPress={handleDoPractice} color="peach">
            Practice with me
          </Button>

          {/* Share a spark of light Button */}
          <Button onPress={handleShareSpark}>Share a spark of light</Button>
        </View>
      </View>
    </SafeAreaView>
  );
}
