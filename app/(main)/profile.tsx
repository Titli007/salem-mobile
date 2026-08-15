import { useRef } from "react";
import { View, ScrollView, Pressable, Image, Alert } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useAuthContext } from "@/components/providers";
import { useLogout } from "@/hooks";
import { useSubscription } from "@/hooks/useSubscription";
import { useUserStore } from "@/stores/userStore";
import { ResponsiveText, ScreenTitle } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import Colors from "@/constants/Colors";
import { BRAND } from '@/constants/brand';

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { scale, isCompactHeight } = useResponsiveLayout();
  const headerTopPadding = Math.max(insets.top > 0 ? 6 : 4, isCompactHeight ? 4 : 6);
  const { user } = useAuthContext();
  const { logout } = useLogout();
  // In-flight guard: prevents a double-tap from firing logout twice.
  const logoutInFlightRef = useRef(false);
  const { hasActiveSubscription } = useSubscription();
  const { onboardingData, user: storeUser } = useUserStore();
  const isSentryEnabled = Boolean(process.env.EXPO_PUBLIC_SENTRY_DSN);

  // Frontend display uses manual onboarding name only (never provider-derived name)
  const userName = onboardingData.name || storeUser?.name || "User";
  const userEmail = user?.email || "";

  // Check if user signed in with Google (OAuth) vs email/password
  const isGoogleUser =
    user?.app_metadata?.provider === "google" ||
    user?.identities?.some((id: any) => id.provider === "google");

  const isAppleUser =
    user?.app_metadata?.provider === "apple" ||
    user?.identities?.some((id: any) => id.provider === "apple");

  const handleChangePassword = () => {
    router.push("/(screens)/settings/change-password" as any);
  };

  const handleDeleteAccount = () => {
    router.push("/(screens)/settings/help?openDelete=true" as any);
  };

  const handleLogout = () => {
    const logoutMessage = hasActiveSubscription
      ? "Are you sure you want to logout? Your active subscription will continue to be charged. To cancel your subscription, please visit the App Store or Google Play."
      : "Are you sure you want to logout?";

    Alert.alert("Logout", logoutMessage, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Logout",
        style: "destructive",
        onPress: async () => {
          if (logoutInFlightRef.current) return;
          logoutInFlightRef.current = true;
          try {
            await logout();
          } catch (error) {
            console.log("Logout failed", error);
          } finally {
            logoutInFlightRef.current = false;
          }
        },
      },
    ]);
  };

  // Card corner radius — peg to the spacing scale so it doesn't dominate
  // a tablet card the same way it dominates a phone card.
  const cardRadius = scale({ compact: 18, regular: 20, wide: 24 });

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <ScrollView
        className="flex-1 px-6"
        contentContainerStyle={{ paddingTop: headerTopPadding, paddingBottom: 24 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View className="mb-8">
          <ScreenTitle>About you</ScreenTitle>
        </View>

        {/* Account Info Card */}
        <View
          className="bg-night p-4 mb-4"
          style={{ borderRadius: cardRadius, gap: 16 }}
        >
          {/* Header Row */}
          <View className="flex-row items-center" style={{ gap: 8 }}>
            <Ionicons name="person" size={24} color="#FFC479" />
            <ResponsiveText
              size="subheading"
              className="text-light font-bricolage-semibold"
              style={{ textTransform: "uppercase" }}
            >
              Account Info
            </ResponsiveText>
          </View>

          {/* Info Fields */}
          <View style={{ gap: 8 }}>
            {/* Name Row */}
            <View className="flex-row items-center" style={{ gap: 8 }}>
              <ResponsiveText
                size="small"
                className="text-light font-bricolage"
                style={{ width: scale({ compact: 84, regular: 100, wide: 116 }) }}
              >
                Your name
              </ResponsiveText>
              <ResponsiveText
                size="subheading"
                className="text-light font-bricolage flex-1"
              >
                {userName}
              </ResponsiveText>
            </View>

            {/* Email Row */}
            <View className="flex-row items-center" style={{ gap: 8 }}>
              <ResponsiveText
                size="small"
                className="text-light font-bricolage"
                style={{ width: scale({ compact: 84, regular: 100, wide: 116 }) }}
              >
                Your email
              </ResponsiveText>
              <ResponsiveText
                size="subheading"
                className="text-light font-bricolage flex-1"
              >
                {userEmail}
              </ResponsiveText>
            </View>
          </View>

          {/* Change Password Button - only for email/password users */}
          {isGoogleUser ? (
            <View
              className="flex-row items-center justify-center"
              style={{ gap: 6 }}
            >
              <Ionicons name="logo-google" size={18} color="#95DCFF" />
              <ResponsiveText
                size="body"
                className="text-sky/70 font-bricolage"
              >
                Signed in with Google
              </ResponsiveText>
            </View>
          ) : isAppleUser ? (
            <View
              className="flex-row items-center justify-center"
              style={{ gap: 6 }}
            >
              <Ionicons name="logo-apple" size={20} color="#F4F6FF" />
              <ResponsiveText
                size="body"
                className="text-light/80 font-bricolage"
              >
                Signed in with Apple
              </ResponsiveText>
            </View>
          ) : (
            <Pressable onPress={handleChangePassword} className="items-center">
              <ResponsiveText
                size="subheading"
                className="text-sky font-bricolage"
              >
                Change password
              </ResponsiveText>
            </Pressable>
          )}
        </View>

        {/* Settings Items */}
        <View style={{ gap: 16 }}>
          {/* Notifications */}
          <Pressable
            onPress={() =>
              router.push("/(screens)/settings/notifications" as any)
            }
            className="bg-night flex-row items-center p-4"
            style={{ borderRadius: cardRadius, gap: 8 }}
          >
            <Image
              source={require("@/assets/icons/settings_notification.png")}
              className="w-6 h-6"
              resizeMode="contain"
            />
            <ResponsiveText
              size="body"
              className="text-light font-bricolage-semibold flex-1"
              style={{ textTransform: "uppercase" }}
            >
              Notifications
            </ResponsiveText>
            <Ionicons name="chevron-forward" size={24} color="#F4F6FF" />
          </Pressable>

          {/* Microphone */}
          <Pressable
            onPress={() => router.push("/(screens)/settings/microphone" as any)}
            className="bg-night flex-row items-center p-4"
            style={{ borderRadius: cardRadius, gap: 8 }}
          >
            <Image
              source={require("@/assets/icons/settings_microphone.png")}
              className="w-6 h-6"
              resizeMode="contain"
            />
            <ResponsiveText
              size="body"
              className="text-light font-bricolage-semibold flex-1"
              style={{ textTransform: "uppercase" }}
            >
              Microphone
            </ResponsiveText>
            <Ionicons name="chevron-forward" size={24} color="#F4F6FF" />
          </Pressable>

          {/* Voice */}
          <Pressable
            onPress={() => router.push("/(screens)/settings/voice" as any)}
            className="bg-night flex-row items-center p-4"
            style={{ borderRadius: cardRadius, gap: 8 }}
          >
            <Image
              source={require("@/assets/icons/settings_voice.png")}
              className="w-6 h-6"
              resizeMode="contain"
            />
            <ResponsiveText
              size="body"
              className="text-light font-bricolage-semibold flex-1"
              style={{ textTransform: "uppercase" }}
            >
              Voice
            </ResponsiveText>
            <Ionicons name="chevron-forward" size={24} color="#F4F6FF" />
          </Pressable>

          {/* Language */}
          <Pressable
            onPress={() => router.push("/(screens)/settings/language" as any)}
            className="bg-night flex-row items-center p-4"
            style={{ borderRadius: cardRadius, gap: 8 }}
          >
            <Image
              source={require("@/assets/icons/settings_language.png")}
              className="w-6 h-6"
              resizeMode="contain"
            />
            <ResponsiveText
              size="body"
              className="text-light font-bricolage-semibold flex-1"
              style={{ textTransform: "uppercase" }}
            >
              Language
            </ResponsiveText>
            <Ionicons name="chevron-forward" size={24} color="#F4F6FF" />
          </Pressable>

          {/* Subscription - with gradient orb icon */}
          <Pressable
            onPress={() =>
              router.push("/(screens)/settings/subscription" as any)
            }
            className="bg-night flex-row items-center p-4"
            style={{ borderRadius: cardRadius, gap: 8 }}
          >
            <LinearGradient
              colors={["#95DCFF", "#FFC479"]}
              style={{ width: 24, height: 24, borderRadius: 30 }}
            />
            <ResponsiveText
              size="body"
              className="text-light font-bricolage-semibold flex-1"
              style={{ textTransform: "uppercase" }}
            >
              Subscription
            </ResponsiveText>
            <Ionicons name="chevron-forward" size={24} color="#F4F6FF" />
          </Pressable>

          {/* Help & Support - no icon */}
          <Pressable
            onPress={() => router.push("/(screens)/settings/help" as any)}
            className="bg-night flex-row items-center p-4"
            style={{ borderRadius: cardRadius, gap: 8 }}
          >
            <MaterialIcons name="support-agent" size={21} color={Colors.sky} />
            <ResponsiveText
              size="body"
              className="text-light font-bricolage-semibold flex-1"
              style={{ textTransform: "uppercase" }}
            >
              Help & Support
            </ResponsiveText>
            <Ionicons name="chevron-forward" size={24} color="#F4F6FF" />
          </Pressable>

          {/* About Shalem - no icon */}
          <Pressable
            onPress={() => router.push("/(screens)/settings/about" as any)}
            className="bg-night flex-row items-center p-4"
            style={{ borderRadius: cardRadius, gap: 8 }}
          >
             <MaterialIcons name="info" size={21} color={Colors.sky} />
            <ResponsiveText
              size="body"
              className="text-light font-bricolage-semibold flex-1"
              style={{ textTransform: "uppercase" }}
            >
              About {BRAND.name}
            </ResponsiveText>
            <Ionicons name="chevron-forward" size={24} color="#F4F6FF" />
          </Pressable>

          {/* Logout Button */}
          <Pressable
            onPress={handleLogout}
            className="bg-night flex-row items-center justify-center p-4 mb-8"
            style={{ borderRadius: cardRadius, gap: 8 }}
          >
            <Ionicons name="log-out-outline" size={24} color="#FF6B6B" />
            <ResponsiveText
              size="body"
              className="text-[#FF6B6B] font-bricolage-semibold"
              style={{ textTransform: "uppercase" }}
            >
              Logout
            </ResponsiveText>
          </Pressable>

          {__DEV__ && (
            <Pressable
              onPress={() => router.push("/(screens)/debug/navigator" as any)}
              className="bg-night flex-row items-center p-4"
              style={{ borderRadius: cardRadius, gap: 8 }}
            >
              <Ionicons name="construct" size={24} color="#95DCFF" />
              <ResponsiveText
                size="body"
                className="text-sky font-bricolage-semibold flex-1"
                style={{ textTransform: "uppercase" }}
              >
                Dev Navigator
              </ResponsiveText>
              <Ionicons name="chevron-forward" size={24} color="#F4F6FF" />
            </Pressable>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
