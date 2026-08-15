import { Tabs } from "expo-router";
import { useMemo } from "react";
import {
  HomeIcon,
  CheckInIcon,
  PracticesIcon,
  ReflectionIcon,
  JournalIcon,
} from "@/components/icons/TabIcons";
import { ResponsiveText } from "@/components/shared";
import { useAuthContext } from "@/components/providers";
import { useHasHydrated, useUserStore } from "@/stores/userStore";
import { usePushTokenWatcher } from "@/hooks";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";

export default function MainLayout() {
  const { width, insets, isWide, scale, typography } = useResponsiveLayout();
  // "Reflections" is the longest tab label and runs out of room on
  // 360dp narrow Android. Rendering it via a custom `tabBarLabel`
  // function with `adjustsFontSizeToFit` lets RN shrink the glyphs just
  // enough to fit instead of truncating to "Reflectio…". The flag below
  // tightens the auto-shrink floor on the narrowest devices.
  const tabLabelIsNarrow = width < 370;

  const { user, isAuthenticated } = useAuthContext();
  const hasCompletedOnboarding = useUserStore((s) => s.hasCompletedOnboarding);
  const isProfileSynced = useUserStore((s) => s.isProfileSynced);
  const hasHydrated = useHasHydrated();

  const shouldEnableWatcher = useMemo(
    () =>
      Boolean(
        isAuthenticated &&
          user?.id &&
          hasCompletedOnboarding &&
          isProfileSynced &&
          hasHydrated,
      ),
    [isAuthenticated, user?.id, hasCompletedOnboarding, isProfileSynced, hasHydrated],
  );

  usePushTokenWatcher({ userId: user?.id ?? null, enabled: shouldEnableWatcher });

  const bottomPadding = Math.max(insets.bottom, 10);
  const tabBarHorizontalMargin = scale({ compact: 12, regular: 16, wide: 48 });
  const tabBarWidth = isWide
    ? Math.min(width - tabBarHorizontalMargin * 2, 560)
    : width - tabBarHorizontalMargin * 2;
  const tabBarHeight = scale({ compact: 68, regular: 74, wide: 80 });
  const tabBarBottom = bottomPadding + scale({ compact: 10, regular: 12, wide: 18 });
  const labelFontSize = typography("tabLabel");


  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          width: tabBarWidth,
          bottom: tabBarBottom,
          backgroundColor: "#252941",
          height: tabBarHeight,
          borderTopWidth: 0,
          borderRadius: 28,
          alignSelf: "center",
          paddingHorizontal: scale({ compact: 8, regular: 10, wide: 16 }),
          paddingTop: scale({ compact: 6, regular: 10, wide: 12 }),
          paddingBottom: scale({ compact: 6, regular: 10, wide: 12 }),
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 12 },
          shadowOpacity: 0.22,
          shadowRadius: 24,
          elevation: 16,
        },
        tabBarActiveTintColor: "#95DCFF",
        tabBarInactiveTintColor: "#F4F6FF",
        tabBarItemStyle: {
          paddingTop: scale({ compact: 1, regular: 2, wide: 5 }),
          paddingBottom: 0,
        },
        tabBarLabelStyle: {
          fontSize: labelFontSize,
          lineHeight: labelFontSize + 2,
          fontFamily: "BricolageGrotesque-Regular",
          marginTop: scale({ compact: 1, regular: 2, wide: 3 }),
          fontWeight: "600",
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Home",
          href: "/(main)",
          tabBarIcon: ({ focused }) => <HomeIcon focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="checkin"
        options={{
          title: "Check-in",
          href: "/(main)/checkin",
          tabBarIcon: ({ focused }) => <CheckInIcon focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="practices"
        options={{
          title: "Practices",
          href: "/(main)/practices",
          tabBarIcon: ({ focused }) => <PracticesIcon focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="reflection"
        options={{
          title: "Reflections",
          // Custom label component so we can apply `adjustsFontSizeToFit`
          // — "Reflections" is the longest tab and would otherwise
          // truncate to "Reflectio…" on 360dp narrow Android. Narrower
          // devices get a lower minimum so RN shrinks more aggressively.
          tabBarLabel: ({ color }) => (
            <ResponsiveText
              size="tabLabel"
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={tabLabelIsNarrow ? 0.75 : 0.9}
              allowFontScaling={false}
              style={{
                color,
                fontFamily: "BricolageGrotesque-Regular",
                fontWeight: "600",
                marginTop: scale({ compact: 1, regular: 2, wide: 3 }),
                textAlign: "center",
              }}
            >
              Reflections
            </ResponsiveText>
          ),
          href: "/(main)/reflection",
          tabBarIcon: ({ focused }) => <ReflectionIcon focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="journal"
        options={{
          title: "Journal",
          href: "/(main)/journal",
          tabBarIcon: ({ focused }) => <JournalIcon focused={focused} />,
        }}
      />
      {/* Hide profile from tabs - accessed via header icon */}
      <Tabs.Screen
        name="profile"
        options={{
          href: null,
        }}
      />
    </Tabs>
  );
}
