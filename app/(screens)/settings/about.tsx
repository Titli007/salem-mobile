import { View, Image, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import Constants from "expo-constants";
import { ScreenHeader, ResponsiveText } from "@/components/shared";
import { BRAND } from '@/constants/brand';

export default function AboutSettingsScreen() {
  const handleBack = () => {
    router.back();
  };

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <View className="flex-1 px-6 pt-4">
        <ScreenHeader
          title={`About ${BRAND.name}`}
          onBackPress={handleBack}
          centerTitle
        />

        <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
          {/* Founder Story Card */}
          <View
            className="bg-night"
            style={{ borderRadius: 30, paddingVertical: 20, paddingHorizontal: 24, gap: 16 }}
          >
            {/* Story Text */}
            <ResponsiveText
              size="body"
              className="text-light font-bricolage"
              lineHeightRatio={1.5}
            >
              After completing Orthodox conversion in 2021, life changed. I moved to a new place. Our first child arrived. The routines that kept me connected — going to shul, being part of a community — became harder to maintain.
            </ResponsiveText>

            <ResponsiveText
              size="body"
              className="text-light font-bricolage"
              lineHeightRatio={1.5}
            >
              I became passionate about replicating a feeling I get every Shabbat — when the rabbi takes the parasha and connects it to what's happening in the world today. That moment when ancient words suddenly speak to right now. I wanted to create that feeling on a personal level.
            </ResponsiveText>

            <ResponsiveText
              size="body"
              className="text-light font-bricolage"
              lineHeightRatio={1.5}
            >
              I tried to build {BRAND.name} several times and failed. I couldn't get it to feel right — couldn't find the stories that would truly touch the neshama. Then I had a breakthrough, restarted the work, and finally it came together.
            </ResponsiveText>

            <ResponsiveText
              size="body"
              className="text-light font-bricolage"
              lineHeightRatio={1.5}
            >
              Now I'm happy to share this app with you. My hope is that it helps as many people as possible feel connected and touched by their own neshama.
            </ResponsiveText>

            {/* Founder Signature */}
            <View className="flex-row items-center" style={{ gap: 12, marginTop: 8 }}>
              <Image
                source={require("@/assets/images/zari.png")}
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 40,
                  borderWidth: 2,
                  borderColor: "#95DCFF",
                }}
              />
              <View style={{ gap: 2, flex: 1 }}>
                <ResponsiveText
                  size="subheading"
                  className="text-light font-bricolage-semibold"
                >
                  Zarihoun Traore
                </ResponsiveText>
                <ResponsiveText
                  size="body"
                  className="text-light/70 font-bricolage"
                  lineHeightRatio={1.31}
                >
                  Founder
                </ResponsiveText>
              </View>
            </View>
          </View>

          {/* A Note Section */}
          <View
            className="bg-night mt-4"
            style={{ borderRadius: 30, paddingVertical: 20, paddingHorizontal: 24, gap: 12 }}
          >
            <ResponsiveText
              size="heading"
              className="text-peach font-young-serif"
              lineHeightRatio={1.18}
            >
              A Note
            </ResponsiveText>
            <ResponsiveText
              size="body"
              className="text-light font-bricolage"
              lineHeightRatio={1.5}
            >
              {BRAND.name} isn't here to replace your rabbi or your community. We're here for those in between — to help awaken your neshama and guide you toward where you need to be spiritually. Think of us as a bridge, not a destination.
            </ResponsiveText>
          </View>

          {/* Our Sources Section */}
          <View
            className="bg-night mt-4"
            style={{ borderRadius: 30, paddingVertical: 20, paddingHorizontal: 24, gap: 12 }}
          >
            <ResponsiveText
              size="heading"
              className="text-peach font-young-serif"
              lineHeightRatio={1.18}
            >
              Our Sources
            </ResponsiveText>
            <ResponsiveText
              size="body"
              className="text-light font-bricolage"
              lineHeightRatio={1.5}
            >
              The stories in {BRAND.name} are drawn from thousands of years of Jewish wisdom — Talmud, Midrash, Chassidic tales, and more. We're grateful to Sefaria.org for making these texts freely accessible to the world. Source texts are available under Creative Commons licensing.
            </ResponsiveText>
          </View>

          {/* Location */}
          <View className="items-center mt-6 mb-4">
            <ResponsiveText
              size="small"
              className="text-light/70 font-bricolage italic"
            >
              Based in Rome. Building for Jews everywhere.
            </ResponsiveText>
          </View>

          {/* App Version */}
          <View className="items-center mb-4">
            <ResponsiveText
              size="small"
              className="text-light/50 font-bricolage"
            >
              Version {Constants.expoConfig?.version ?? "1.0.0"}
            </ResponsiveText>
          </View>

          {/* Copyright */}
          <View className="items-center mb-8">
            <ResponsiveText
              size="small"
              className="text-light font-bricolage"
            >
              Copyright {new Date().getFullYear()} © {BRAND.name}
            </ResponsiveText>
          </View>
        </ScrollView>


      </View>
    </SafeAreaView>
  );
}
