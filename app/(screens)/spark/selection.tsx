import {
  View,
  Pressable,
  ImageBackground,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui";
import { reflectionService } from "@/services";
import { ScreenHeader } from "@/components/shared/ScreenHeader";
import { ResponsiveText } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";

// Share - Spark Selection Screen
export default function SparkSelectionScreen() {
  const { scale } = useResponsiveLayout();
  const { reflectionId } = useLocalSearchParams<{ reflectionId: string }>();
  const [sparkBlessings, setSparkBlessings] = useState<string[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [storyId, setStoryId] = useState<string | null>(null);

  // Fetch reflection to get spark_blessings
  useEffect(() => {
    const fetchSparkBlessings = async () => {
      if (!reflectionId) {
        setError("No reflection ID provided");
        setIsLoading(false);
        return;
      }

      try {
        setIsLoading(true);
        // Step 1: Fetch the reflection
        const reflection = await reflectionService.getReflection(reflectionId);
        setStoryId(reflection.story_id);

        let finalSparks: string[] = [];

        // Step 2: If we have a story_id, fetch the story to get the "correct" sparks
        if (reflection.story_id) {
          try {
            const story = await reflectionService.getStoryForReflection(reflection.story_id);
            // In the stories table, it's called spark_of_light (Json)
            const storySparks = story?.spark_of_light as string[];

            if (Array.isArray(storySparks) && storySparks.length > 0) {
              console.log("[SparkSelection] Using sparks from story table:", storySparks.length);
              finalSparks = storySparks;
            }
          } catch (storyErr) {
            console.warn("[SparkSelection] Failed to fetch story details, will fallback:", storyErr);
          }
        }

        // Step 3: Use reflection sparks if story sparks weren't found
        if (finalSparks.length === 0 && reflection.spark_blessings && reflection.spark_blessings.length > 0) {
          console.log("[SparkSelection] Using sparks from reflection table");
          finalSparks = reflection.spark_blessings;
        }

        // Step 4: Final fallback to hardcoded list if nothing found in DB
        if (finalSparks.length === 0) {
          console.log("[SparkSelection] No sparks found in DB, using hardcoded fallback");
          finalSparks = [
            "May this bring light to your neshama.",
            "May peace find its way to your heart.",
            "May you walk gently with yourself today.",
          ];
        }

        setSparkBlessings(finalSparks);
        setError(null);
      } catch (err: any) {
        console.error("Error fetching spark blessings:", err);
        setError("Failed to load sparks");
        // Use fallback blessings on error
        setSparkBlessings([
          "May this bring light to your neshama.",
          "May peace find its way to your heart.",
          "May you walk gently with yourself today.",
        ]);
      } finally {
        setIsLoading(false);
      }
    };

    fetchSparkBlessings();
  }, [reflectionId]);

  const handleBack = () => {
    router.back();
  };

  const handleClose = () => {
    router.replace("/(main)/reflection" as any);
  };

  const handleChooseSpark = () => {
    const selectedText = sparkBlessings[selectedIndex];
    router.push({
      pathname: "/(screens)/spark/preview",
      params: {
        sparkText: selectedText,
        reflectionId: reflectionId,
        storyId: storyId,
      },
    } as any);
  };

  // Loading state
  if (isLoading) {
    return (
      <SafeAreaView className="flex-1 bg-dark items-center justify-center">
        <ActivityIndicator size="large" color="#F4F6FF" />
        <ResponsiveText
          size="xlarge"
          className="text-light font-bricolage mt-4"
        >
          Loading sparks...
        </ResponsiveText>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <View className="flex-1 px-6 pt-6">
        <ScreenHeader
          title="Share a spark"
          onBackPress={handleBack}
          centerTitle
          // rightAction="close"
          // onRightActionPress={handleClose}
        />

        {/* Instruction Card */}
        <View
          className="bg-night items-center justify-center"
          style={{
            minHeight: 100,
            borderRadius: 30,
            paddingHorizontal: 16,
            paddingVertical: 24,
            marginBottom: 24,
          }}
        >
          <ResponsiveText
            size="xlarge"
            className="text-light font-bricolage text-center"
            style={{
              lineHeight: scale({ compact: 24, regular: 26, wide: 28 }),
            }}
          >
            Send a spark of light to{"\n"}someone you care about.
          </ResponsiveText>
        </View>

        {/* Spark Options */}
        <View style={{ gap: 16 }}>
          {sparkBlessings.map((sparkText, index) => {
            const isSelected = selectedIndex === index;

            if (isSelected) {
              return (
                <Pressable key={index} onPress={() => setSelectedIndex(index)}>
                  <ImageBackground
                    source={require("@/assets/images/spark_spark_bg.png")}
                    style={{
                      minHeight: 104,
                      borderRadius: 24,
                      overflow: "hidden",
                      justifyContent: "center",
                      alignItems: "center",
                      paddingHorizontal: 10,
                    }}
                    imageStyle={{ borderRadius: 24 }}
                    resizeMode="cover"
                  >
                    <ResponsiveText
                      size="xlarge"
                      className="text-dark font-young-serif text-center"
                      style={{
                        lineHeight: scale({ compact: 26, regular: 28, wide: 30 }),
                      }}
                    >
                      {sparkText}
                    </ResponsiveText>
                  </ImageBackground>
                </Pressable>
              );
            }

            return (
              <Pressable
                key={index}
                onPress={() => setSelectedIndex(index)}
                style={{
                  minHeight: 104,
                  borderRadius: 24,
                  backgroundColor: "#252941",
                  borderWidth: 1,
                  borderColor: "#FFC479",
                  justifyContent: "center",
                  alignItems: "center",
                  paddingHorizontal: 10,
                }}
              >
                <ResponsiveText
                  size="xlarge"
                  className="text-peach font-young-serif text-center"
                  style={{
                    lineHeight: scale({ compact: 26, regular: 28, wide: 30 }),
                  }}
                >
                  {sparkText}
                </ResponsiveText>
              </Pressable>
            );
          })}
        </View>

        {/* Spacer */}
        <View className="flex-1" />

        {/* Choose Button */}
        <View style={{ marginBottom: 24 }}>
          <Button onPress={handleChooseSpark}>Choose this spark of light</Button>
        </View>
      </View>
    </SafeAreaView>
  );
}
