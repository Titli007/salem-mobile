import { useEffect, useState } from "react";
import { View, Pressable, Linking, Modal, Alert, ActivityIndicator, ScrollView, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { ScreenHeader, ResponsiveText } from "@/components/shared";
import { useAuthContext } from "@/components/providers";
import { useLogout } from "@/hooks";
import { useSubscription } from "@/hooks/useSubscription";
import { authService } from "@/services/authService";
import * as Application from "expo-application";
import { BRAND } from '@/constants/brand';

export default function HelpSettingsScreen() {
  const { user: authUser } = useAuthContext();
  const { logout } = useLogout();
  const { hasActiveSubscription } = useSubscription();
  const { openDelete } = useLocalSearchParams<{ openDelete?: string }>();
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteModalStep, setDeleteModalStep] = useState<0 | 1 | 2>(0);

  // DEV-ONLY: deliberate crash to exercise RootErrorBoundary. Throwing during
  // render bubbles to the app-wide boundary (parent of RootLayout). "Try
  // again" remounts this screen with boom=false (recovers); "Go to home"
  // routes away. Remove this block + the button below before release.
  const [boom, setBoom] = useState(false);
  if (boom) {
    throw new Error("[DEV] Manual RootErrorBoundary test crash");
  }

  useEffect(() => {
    if (openDelete === "true") {
      setDeleteModalStep(1);
    }
  }, [openDelete]);

  const handleBack = () => {
    router.back();
  };

  const handleEmail = () => {
    const supportEmail = BRAND.supportEmail;
    const subject = encodeURIComponent(`Support Request - ${BRAND.name}`);
    const body = encodeURIComponent(
      `Support Enquiry\n\n` +
      `User ID: ${authUser?.id || "Unauthenticated"}\n` +
      `Account Email: ${authUser?.email || "N/A"}\n` +
      `App Version: ${Application.nativeApplicationVersion || "N/A"}\n` +
      `Build: ${Application.nativeBuildVersion || "N/A"}\n` +
      `Platform: ${Platform.OS}\n\n` +
      `Please describe your issue below:\n` +
      `----------------------------------\n\n`
    );

    Linking.openURL(`mailto:${supportEmail}?subject=${subject}&body=${body}`);
  };

  const handlePrivacyPolicy = () => {
    Linking.openURL(BRAND.privacyUrl);
  };

  const handleTermsOfService = () => {
    Linking.openURL(BRAND.termsUrl);
  };

  const handleDeleteAccount = () => {
    setDeleteModalStep(1);
  };

  const handleConfirmDelete = async () => {
    if (!authUser?.id) return;

    setIsDeleting(true);
    try {
      await authService.deleteAccount(authUser.id);
      setDeleteModalStep(0);
      await logout();
    } catch (error) {
      console.error("Error deleting account:", error);
      setDeleteModalStep(0);
      Alert.alert(
        "Error",
        `Failed to delete account. Please try again or contact ${BRAND.supportEmail}`
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const handleClearData = () => {
    Alert.alert(
      "Clear Local Data",
      "This will reset all your locally saved settings and cache. Your account and cloud data will not be affected. The app will restart.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear & Restart",
          style: "destructive",
          onPress: async () => {
            try {
              const { syncService } = await import("@/services/syncService");
              const Updates = await import("expo-updates");
              await syncService.clearAllCaches();
              setTimeout(() => {
                Updates.reloadAsync();
              }, 500);
            } catch (err) {
              console.error("Failed to clear data:", err);
            }
          }
        }
      ]
    );
  };

  const closeDeleteModal = () => {
    if (!isDeleting) {
      setDeleteModalStep(0);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <ScrollView
        className="flex-1 px-6 pt-4"
        contentContainerStyle={{ flexGrow: 1, paddingBottom: 24 }}
        showsVerticalScrollIndicator={false}
      >
        <ScreenHeader
          title="Help & Support"
          onBackPress={handleBack}
          centerTitle
        />

        <View style={{ gap: 16, flexGrow: 1 }}>
          {/* Help Items */}
          <View style={{ gap: 16 }}>
            {/* Email Card - with peach border */}
            <Pressable
              onPress={handleEmail}
              className="bg-night border border-peach flex-row items-center p-4"
              style={{ borderRadius: 20, gap: 20 }}
            >
              <View className="flex-1" style={{ gap: 4 }}>
                <ResponsiveText
                  size="subheading"
                  className="text-peach font-bricolage-bold"
                >
                  Email
                </ResponsiveText>
                <ResponsiveText
                  size="body"
                  className="text-peach font-bricolage"
                  lineHeightRatio={1.19}
                >
                  Write to us for any enquiry
                </ResponsiveText>
              </View>
              <Ionicons name="mail" size={24} color="#FFC479" />
            </Pressable>

            {/* Privacy Policy Card */}
            <Pressable
              onPress={handlePrivacyPolicy}
              className="bg-night flex-row items-center p-4"
              style={{ borderRadius: 20, gap: 20 }}
            >
              <View className="flex-1" style={{ gap: 4 }}>
                <ResponsiveText
                  size="subheading"
                  className="text-light font-bricolage-bold"
                >
                  Privacy Policy
                </ResponsiveText>
                <ResponsiveText
                  size="body"
                  className="text-light font-bricolage"
                  lineHeightRatio={1.19}
                >
                  Read our Privacy Policy
                </ResponsiveText>
              </View>
              <Ionicons name="chevron-forward" size={24} color="#F4F6FF" />
            </Pressable>

            {/* Terms & Conditions Card */}
            <Pressable
              onPress={handleTermsOfService}
              className="bg-night flex-row items-center p-4"
              style={{ borderRadius: 20, gap: 20 }}
            >
              <View className="flex-1" style={{ gap: 4 }}>
                <ResponsiveText
                  size="subheading"
                  className="text-light font-bricolage-bold"
                >
                  Terms & Conditions
                </ResponsiveText>
                <ResponsiveText
                  size="body"
                  className="text-light font-bricolage"
                  lineHeightRatio={1.19}
                >
                  Read our Terms & Conditions
                </ResponsiveText>
              </View>
              <Ionicons name="chevron-forward" size={24} color="#F4F6FF" />
            </Pressable>

            {/* Delete Account Card */}
            <Pressable
              onPress={handleDeleteAccount}
              className="bg-night flex-row items-center p-4"
              style={{ borderRadius: 20, gap: 20 }}
            >
              <View className="flex-1" style={{ gap: 4 }}>
                <ResponsiveText
                  size="subheading"
                  className="text-[#FF6B6B] font-bricolage-bold"
                >
                  Delete Account
                </ResponsiveText>
                <ResponsiveText
                  size="body"
                  className="text-[#FF6B6B]/70 font-bricolage"
                  lineHeightRatio={1.19}
                >
                  Permanently delete your account
                </ResponsiveText>
              </View>
              <Ionicons name="trash-outline" size={24} color="#FF6B6B" />
            </Pressable>

            {/* DEV-ONLY: trigger the app-wide error boundary. Not rendered in
                production builds. Remove with the `boom` block above before
                release. */}
            {__DEV__ && (
              <Pressable
                onPress={() => setBoom(true)}
                className="bg-night flex-row items-center p-4"
                style={{ borderRadius: 20, gap: 20, borderStyle: "dashed", borderWidth: 1, borderColor: "rgba(255,107,107,0.4)" }}
              >
                <View className="flex-1" style={{ gap: 4 }}>
                  <ResponsiveText
                    size="subheading"
                    className="text-[#FF6B6B] font-bricolage-bold"
                  >
                    Trigger Error Boundary (dev)
                  </ResponsiveText>
                  <ResponsiveText
                    size="body"
                    className="text-[#FF6B6B]/70 font-bricolage"
                    lineHeightRatio={1.19}
                  >
                    Crash the render to test the recovery screen
                  </ResponsiveText>
                </View>
                <Ionicons name="bug-outline" size={24} color="#FF6B6B" />
              </Pressable>
            )}
          </View>
        </View>
      </ScrollView>


      {/* Delete Account Modal */}
      <Modal
        visible={deleteModalStep > 0}
        transparent
        animationType="fade"
        onRequestClose={closeDeleteModal}
      >
        <Pressable
          className="flex-1 justify-center items-center"
          style={{ backgroundColor: "rgba(0, 0, 0, 0.7)" }}
          onPress={closeDeleteModal}
        >
          <Pressable
            className="bg-night mx-6 p-6 w-[90%] max-w-[400px]"
            style={{ borderRadius: 24 }}
            onPress={(e) => e.stopPropagation()}
          >
            {deleteModalStep === 1 ? (
              <>
                {/* Step 1: First Confirmation */}
                <View className="items-center mb-4">
                  <View
                    className="w-16 h-16 rounded-full items-center justify-center mb-4"
                    style={{ backgroundColor: "rgba(255, 107, 107, 0.15)" }}
                  >
                    <Ionicons name="warning-outline" size={32} color="#FF6B6B" />
                  </View>
                  <ResponsiveText
                    size="xlarge"
                    className="text-light font-bricolage-semibold text-center"
                  >
                    Delete Account?
                  </ResponsiveText>
                </View>

                <ResponsiveText
                  size="body"
                  className="text-light/80 font-bricolage text-center"
                  style={{ marginBottom: 8 }}
                >
                  Are you sure you want to delete your account? This action cannot be undone.
                </ResponsiveText>

                {hasActiveSubscription && (
                  <ResponsiveText
                    size="small"
                    className="text-[#FFC479]/80 font-bricolage text-center mb-6"
                  >
                    ⚠️ You have an active subscription that will continue to be charged even after deleting your account. Please cancel it through the App Store or Google Play first to avoid future charges.
                  </ResponsiveText>
                )}

                {!hasActiveSubscription && (
                  <ResponsiveText
                    size="small"
                    className="text-[#FFC479]/80 font-bricolage text-center mb-6"
                  >
                    Note: If you have an active subscription, please cancel it through the App Store or Google Play first.
                  </ResponsiveText>
                )}

                <View style={{ gap: 12 }}>
                  <Pressable
                    onPress={() => setDeleteModalStep(2)}
                    className="bg-[#FF6B6B] p-4 items-center"
                    style={{ borderRadius: 16 }}
                  >
                    <ResponsiveText
                      size="body"
                      className="text-white font-bricolage-semibold"
                    >
                      Continue
                    </ResponsiveText>
                  </Pressable>

                  <Pressable
                    onPress={closeDeleteModal}
                    className="p-4 items-center"
                    style={{ borderRadius: 16, borderWidth: 1, borderColor: "rgba(244, 246, 255, 0.3)" }}
                  >
                    <ResponsiveText
                      size="body"
                      className="text-light font-bricolage-semibold"
                    >
                      Cancel
                    </ResponsiveText>
                  </Pressable>
                </View>
              </>
            ) : (
              <>
                {/* Step 2: Final Confirmation */}
                <View className="items-center mb-4">
                  <View
                    className="w-16 h-16 rounded-full items-center justify-center mb-4"
                    style={{ backgroundColor: "rgba(255, 107, 107, 0.15)" }}
                  >
                    <Ionicons name="trash-outline" size={32} color="#FF6B6B" />
                  </View>
                  <ResponsiveText
                    size="xlarge"
                    className="text-light font-bricolage-semibold text-center"
                  >
                    Final Confirmation
                  </ResponsiveText>
                </View>

                <ResponsiveText
                  size="body"
                  className="text-light/80 font-bricolage text-center"
                  style={{ marginBottom: 16 }}
                >
                  This will permanently delete:
                </ResponsiveText>

                <View className="mb-4" style={{ gap: 8 }}>
                  <View className="flex-row items-center" style={{ gap: 8 }}>
                    <ResponsiveText size="body" className="text-light/60">•</ResponsiveText>
                    <ResponsiveText
                      size="small"
                      className="text-light/80 font-bricolage"
                    >
                      Your account information
                    </ResponsiveText>
                  </View>
                  <View className="flex-row items-center" style={{ gap: 8 }}>
                    <ResponsiveText size="body" className="text-light/60">•</ResponsiveText>
                    <ResponsiveText
                      size="small"
                      className="text-light/80 font-bricolage"
                    >
                      All check-in responses
                    </ResponsiveText>
                  </View>
                  <View className="flex-row items-center" style={{ gap: 8 }}>
                    <ResponsiveText size="body" className="text-light/60">•</ResponsiveText>
                    <ResponsiveText
                      size="small"
                      className="text-light/80 font-bricolage"
                    >
                      All reflections and stories
                    </ResponsiveText>
                  </View>
                  <View className="flex-row items-center" style={{ gap: 8 }}>
                    <ResponsiveText size="body" className="text-light/60">•</ResponsiveText>
                    <ResponsiveText
                      size="small"
                      className="text-light/80 font-bricolage"
                    >
                      Session analytics
                    </ResponsiveText>
                  </View>
                </View>

                <ResponsiveText
                  size="small"
                  className="text-[#95DCFF]/80 font-bricolage text-center mb-6"
                >
                  Journal entries are stored locally and won't be affected.
                </ResponsiveText>

                <View style={{ gap: 12 }}>
                  <Pressable
                    onPress={handleConfirmDelete}
                    disabled={isDeleting}
                    className="bg-[#FF6B6B] p-4 items-center flex-row justify-center"
                    style={{ borderRadius: 16, gap: 8, opacity: isDeleting ? 0.7 : 1 }}
                  >
                    {isDeleting && <ActivityIndicator size="small" color="#FFFFFF" />}
                    <ResponsiveText
                      size="body"
                      className="text-white font-bricolage-semibold"
                    >
                      {isDeleting ? "Deleting..." : "Yes, Delete Everything"}
                    </ResponsiveText>
                  </Pressable>

                  <Pressable
                    onPress={closeDeleteModal}
                    disabled={isDeleting}
                    className="p-4 items-center"
                    style={{ borderRadius: 16, borderWidth: 1, borderColor: "rgba(244, 246, 255, 0.3)", opacity: isDeleting ? 0.5 : 1 }}
                  >
                    <ResponsiveText
                      size="body"
                      className="text-light font-bricolage-semibold"
                    >
                      Cancel
                    </ResponsiveText>
                  </Pressable>
                </View>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
