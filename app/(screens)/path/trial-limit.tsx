/**
 * Path Trial Limit / Activation
 *
 * Reached when `create-path` returns `trial_path_used` (spec §10d) — the
 * user finished their free Path during the trial and tapped "Choose a new
 * intention". Modeled on `Paywall - 1.png` from the reference assets and
 * `screens.jsx#ScreenTrialLimit`.
 *
 * Phase 1: pure UI. Tapping the primary CTA routes into the existing
 * `(paywall)/pricing` screen so RevenueCat checkout is reused; the
 * "Not yet" link dismisses.
 */

import { Image, Pressable, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "@/components/ui";
import { ResponsiveText } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";

export default function PathTrialLimitScreen() {
  const { scale } = useResponsiveLayout();

  const handleActivate = () => {
    router.replace("/(paywall)/pricing" as any);
  };

  const handleNotYet = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(main)" as any);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <View className="flex-1 px-6 pt-2 pb-6">
        <View className="flex-row" style={{ marginBottom: 22 }}>
          <Pressable
            onPress={handleNotYet}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            className="w-11 h-11 rounded-full bg-night items-center justify-center"
          >
            <Image
              source={require("@/assets/icons/Back_Button.png")}
              className="w-11 h-11"
              resizeMode="contain"
            />
          </Pressable>
        </View>

        <ResponsiveText
          size="title"
          className="text-peach font-young-serif"
          style={{ marginBottom: 12 }}
          lineHeightRatio={1.21}
        >
          You’ve walked your{"\n"}first Path.
        </ResponsiveText>
        <ResponsiveText
          size="small"
          className="text-light/85 font-bricolage"
          style={{
            lineHeight: scale({ compact: 19, regular: 20, wide: 22 }),
            marginBottom: 24,
          }}
        >
          Activate your plan to keep walking. New intentions, new stories —
          whenever you’re ready.
        </ResponsiveText>

        <View
          className="bg-night rounded-3xl"
          style={{
            borderWidth: 1.5,
            borderColor: "rgba(255, 196, 121, 0.55)",
            paddingHorizontal: 18,
            paddingVertical: 18,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 14,
            marginBottom: 14,
          }}
        >
          <View>
            <ResponsiveText
              size="subheading"
              className="text-light font-young-serif"
              style={{
                lineHeight: scale({ compact: 20, regular: 22, wide: 24 }),
                marginBottom: 4,
              }}
            >
              Yearly
            </ResponsiveText>
            <ResponsiveText
              size="caption"
              className="font-bricolage"
              style={{ color: "#9E9E9E" }}
            >
              Your plan from signup
            </ResponsiveText>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <ResponsiveText
              size="heading"
              className="text-peach font-young-serif"
              lineHeightRatio={1.09}
            >
              $85.99
            </ResponsiveText>
            <ResponsiveText
              size="tabLabel"
              className="font-bricolage"
              style={{ color: "#9E9E9E", marginTop: 4 }}
            >
              per year
            </ResponsiveText>
            <ResponsiveText
              size="tabLabel"
              className="text-sky font-bricolage"
              style={{ marginTop: 2 }}
            >
              ~ $1.65 / week
            </ResponsiveText>
          </View>
        </View>

        <ResponsiveText
          size="tabLabel"
          className="font-bricolage"
          style={{
            color: "#9E9E9E",
            paddingHorizontal: 4,
          }}
          lineHeightRatio={1.45}
        >
          Charges start today. Cancel anytime in App Store settings.
        </ResponsiveText>

        <View style={{ flex: 1 }} />

        <Button onPress={handleActivate} color="peach" className="w-full">
          Activate yearly — $85.99
        </Button>
        <Pressable
          onPress={handleNotYet}
          accessibilityRole="button"
          accessibilityLabel="Not yet"
          style={{ alignItems: "center", paddingVertical: 12, marginTop: 4 }}
        >
          <ResponsiveText
            size="small"
            className="text-sky font-bricolage"
          >
            Not yet
          </ResponsiveText>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}
