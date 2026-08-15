import {
  View,
  ImageBackground,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { useState, useEffect } from "react";
import { GlowingAnimation, Button } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import { reflectionService } from "@/services";
import { useAuthContext } from "@/components/providers";
import { ScreenHeader } from "@/components/shared/ScreenHeader";
import { ResponsiveText } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { BRAND } from '@/constants/brand';

// Spark View Screen - For recipients of a shared spark
export default function SparkViewScreen() {
  const { scale } = useResponsiveLayout();
  const { isAuthenticated, isLoading: isAuthLoading } = useAuthContext();
  const {
    sparkId,
    sparkText: manualSparkText,
    sharerId,
  } = useLocalSearchParams<{
    sparkId: string;
    sparkText?: string;
    sharerId?: string;
  }>();

  const [isLoading, setIsLoading] = useState(true);
  const [sparkText, setSparkText] = useState<string>(manualSparkText || "");
  const [sharerName, setSharerName] = useState<string>("A friend");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadSparkDetails = async () => {
      if (!sparkId) {
        setError("Invalid link");
        setIsLoading(false);
        return;
      }

      try {
        setIsLoading(true);

        // 1. Fetch sharer name if sharerId is provided
        if (sharerId) {
          const { data: userData } = await supabase
            .from("users")
            .select("name")
            .eq("id", sharerId)
            .single();

          if (userData?.name) {
            setSharerName(userData.name);
          }
        }

        // 2. Fetch spark text if not provided in URL
        if (!sparkText) {
          const story = await reflectionService.getStoryForReflection(sparkId);
          if (story?.spark_of_light) {
            const blessings = Array.isArray(story.spark_of_light)
              ? story.spark_of_light
              : [story.core_insight];
            const text = blessings[0];
            if (typeof text === "string") {
              setSparkText(text);
            } else {
              setSparkText("May this bring light to your neshama.");
            }
          } else {
            setSparkText("May this bring light to your neshama.");
          }
        }
      } catch (err) {
        console.error("[SparkView] Error loading details:", err);
        // Fallback to defaults if fetch fails
        if (!sparkText) setSparkText("May this bring light to your neshama.");
      } finally {
        setIsLoading(false);
      }
    };

    loadSparkDetails();
  }, [sparkId, sharerId]);

  const handleCreateMyOwn = () => {
    if (isAuthLoading) return;

    router.replace(
      (isAuthenticated ? "/(main)/reflection" : "/(onboarding)/journey") as any,
    );
  };

  const handleClose = () => {
    router.replace("/(main)/" as any);
  };

  if (isLoading) {
    return (
      <SafeAreaView className="flex-1 bg-dark items-center justify-center">
        <ActivityIndicator size="large" color="#F4F6FF" />
        <ResponsiveText
          size="xlarge"
          className="text-light font-bricolage mt-4"
        >
          Unfolding your spark...
        </ResponsiveText>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <View className="flex-1 px-6 pt-6">
        <ScreenHeader
          title=""
          onBackPress={handleClose}
          showBack={false}
          rightAction="close"
          onRightActionPress={handleClose}
        />

        {/* Main Content */}
        <View
          className="bg-night items-center"
          style={{
            borderRadius: 30,
            paddingHorizontal: 16,
            paddingBottom: 32,
            gap: 24,
            flex: 1,
          }}
        >
          {/* Orb and App Name */}
          <View className="items-center" style={{ gap: 8, marginTop: 32 }}>
            <GlowingAnimation shape="orb" size={100} />
            <ResponsiveText
              size="xlarge"
              className="text-light font-bricolage text-center"
              style={{
                lineHeight: scale({ compact: 19, regular: 21, wide: 23 }),
              }}
            >
              {BRAND.name}
            </ResponsiveText>
          </View>

          {/* Spark Card */}
          <View className="flex-1 w-full justify-center">
            <ImageBackground
              source={require("@/assets/images/spark_preview_bg.png")}
              style={{
                flex: 1,
                maxHeight: scale({ compact: 320, regular: 360, wide: 420 }),
                borderRadius: 24,
                overflow: "hidden",
                alignSelf: "stretch",
                justifyContent: "center",
                alignItems: "center",
                paddingHorizontal: 28,
              }}
              imageStyle={{ borderRadius: 24 }}
              resizeMode="cover"
            >
              <ResponsiveText
                size="heading"
                className="text-dark font-young-serif text-center"
                adjustsFontSizeToFit
                minimumFontScale={0.5}
                numberOfLines={7}
                style={{ width: "100%" }}
              >
                "{sparkText}"
              </ResponsiveText>
            </ImageBackground>
          </View>

          {/* Attribution */}
          <View className="items-center" style={{ gap: 8 }}>
            <ResponsiveText
              size="body"
              className="text-light font-bricolage text-center opacity-80"
              style={{
                lineHeight: scale({ compact: 18, regular: 19, wide: 21 }),
              }}
            >
              This spark was shared with you by
            </ResponsiveText>
            <ResponsiveText
              size="heading"
              className="text-light font-bricolage-bold text-center"
              style={{
                lineHeight: scale({ compact: 26, regular: 28, wide: 32 }),
              }}
            >
              {sharerName}
            </ResponsiveText>
          </View>
        </View>

        {/* CTA Button */}
        <View style={{ marginTop: 16, marginBottom: 24 }}>
          <Button onPress={handleCreateMyOwn} disabled={isAuthLoading}>
            Kindle your own spark
          </Button>
        </View>
      </View>
    </SafeAreaView>
  );
}
