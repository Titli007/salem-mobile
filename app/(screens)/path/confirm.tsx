/**
 * Path Confirmation
 *
 * Reached after a successful `pathService.createPath`. Day 1 is generated in
 * the BACKGROUND by the edge function (arc generation + deliver-path-day,
 * ~15-25s) via EdgeRuntime.waitUntil — it does NOT resolve within the lifetime
 * of this screen. The HOME screen owns the "preparing → ready" state and the
 * push notification, so we never poll here (the old usePathPolling waited up
 * to 90s for a Day 1 that, by design, lands later).
 *
 * Instead this screen is a brief ritual confirmation that always routes home.
 * We pre-hydrate the freshly created (placeholder) Path into the store on
 * mount so that the instant the user lands on home it already shows the
 * "preparing" card — eliminating the 5-10s gap where home would otherwise
 * render the empty state until its own getActivePath fetch resolved.
 */

import { useCallback, useEffect } from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

import { Button, GlowingAnimation } from "@/components/ui";
import { ResponsiveText } from "@/components/shared";
import { getHebrewLetterForDay } from "@/constants/path";
import { pathService } from "@/services/pathService";
import { usePathStore } from "@/stores/pathStore";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";

export default function PathConfirmScreen() {
  const { scale } = useResponsiveLayout();
  const pendingPathId = usePathStore((s) => s.pendingPathId);
  const activePath = usePathStore((s) => s.activePath);
  const setActivePath = usePathStore((s) => s.setActivePath);
  const setPendingPathId = usePathStore((s) => s.setPendingPathId);

  // Pre-hydrate the placeholder Path (already inserted by create-path with
  // status='active', current_day=0) so home renders the "preparing" state
  // immediately on arrival instead of after its own fetch round-trips.
  useEffect(() => {
    if (!pendingPathId || activePath) return;
    let cancelled = false;
    void pathService.getActivePath().then((path) => {
      if (cancelled || !path) return;
      setActivePath(path);
    });
    return () => {
      cancelled = true;
    };
  }, [pendingPathId, activePath, setActivePath]);

  const handleHome = useCallback(() => {
    setPendingPathId(null);
    router.replace("/(main)" as any);
  }, [setPendingPathId]);

  const dayLetter = getHebrewLetterForDay(1);

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <View className="flex-1 px-6 pt-2 pb-6">
        <View className="flex-row justify-end" style={{ marginBottom: 22 }}>
          <Pressable
            onPress={handleHome}
            accessibilityRole="button"
            accessibilityLabel="Close"
            className="w-10 h-10 rounded-full bg-light items-center justify-center"
          >
            <Ionicons name="close" size={16} color="#1C1F33" />
          </Pressable>
        </View>

        <View
          className="flex-1 items-center justify-center"
          style={{ gap: 28 }}
        >
          <GlowingAnimation shape="orb" size={180} />
          <ResponsiveText
            size="heading"
            className="text-peach font-young-serif text-center"
            style={{
              lineHeight: scale({ compact: 30, regular: 32, wide: 38 }),
              paddingHorizontal: 12,
            }}
          >
            For the next 7 days,{"\n"}your reflections will{"\n"}walk with you.
          </ResponsiveText>
          <View
            className="flex-row items-center justify-center"
            style={{ gap: 8, marginHorizontal: 16 }}
            accessibilityLiveRegion="polite"
          >
            <ResponsiveText
              size="xlarge"
              className="text-peach font-young-serif"
              allowFontScaling={false}
            >
              {dayLetter}
            </ResponsiveText>
            <ResponsiveText
              size="small"
              className="font-bricolage text-light/80"
              style={{
                lineHeight: scale({ compact: 17, regular: 18, wide: 20 }),
              }}
            >
              Your Path is taking a moment. We’ll notify you when it’s ready.
            </ResponsiveText>
          </View>
        </View>

        <Button onPress={handleHome} className="w-full">
          Back to home
        </Button>
      </View>
    </SafeAreaView>
  );
}
