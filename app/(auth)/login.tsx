import { View, Pressable, Image, Alert, ActivityIndicator, Platform } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Button, Input } from "@/components/ui";
import { ResponsiveText } from "@/components/shared";
import { useState, useEffect } from "react";
import { useAuth, useGoogleAuth } from "@/hooks";
// Apple Sign-In: switch native/web via APPLE_AUTH_MODE in useAppleAuthSwitch.
import { useAppleAuthFlow } from "@/hooks/useAppleAuthSwitch";
import { usePostAuthFlow, startAuthFlow, completeAuthentication } from "@/hooks/usePostAuthFlow";
import { useUserStore } from "@/stores/userStore";
import { useSubscriptionStore } from "@/stores/subscriptionStore";
import { authService } from "@/services";
import { isProviderAllowed, wrongProviderMessage } from "@/utils/authProvider";

/**
 * Validate email format using regex pattern
 */
const isValidEmail = (email: string): boolean => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email.trim());
};

export default function LoginScreen() {
  const [email, setEmail] = useState(__DEV__ ? "dipantan08@gmail.com" : "");
  const [password, setPassword] = useState(__DEV__ ? "dipantan08" : "");
  const [error, setError] = useState("");
  const [isCheckingAccount, setIsCheckingAccount] = useState(false);
  const { signIn, isLoading, isAuthenticated } = useAuth();
  const { signInWithGoogle, isLoading: isGoogleLoading, error: googleError } = useGoogleAuth();
  const { signInWithApple, isLoading: isAppleLoading, error: appleError } = useAppleAuthFlow();

  // Post-auth flow management
  const { isCheckingAuth, postAuthCheckStatus } = usePostAuthFlow();

  // Trigger auth flow completion when authentication succeeds (for email/password only)
  useEffect(() => {
    const socialAuthInProgress = isGoogleLoading || isAppleLoading;

    if (isAuthenticated && !socialAuthInProgress) {
      // Only complete for email/password auth, not social auth
      // Social auth handles completion manually in their hooks
      completeAuthentication();
    }
  }, [isAuthenticated, isGoogleLoading, isAppleLoading]);

  // Prevent social auth from triggering auto-completion
  useEffect(() => {
    if ((isGoogleLoading || isAppleLoading) && isAuthenticated) {
      // Reset auth flow for social auth to prevent auto-navigation
      useUserStore.getState().resetAuthFlow();
    }
  }, [isGoogleLoading, isAppleLoading, isAuthenticated]);

  // Show social auth errors
  useEffect(() => {
    const socialError = googleError || appleError;
    if (socialError) {
      setError(socialError);
    }
  }, [googleError, appleError]);

  // Detect when social sign-in is cancelled: loading becomes false but not authenticated
  // This prevents the modal from staying stuck if user cancels the native dialog
  useEffect(() => {
    if (!isGoogleLoading && !isAppleLoading && !isAuthenticated) {
      // Social sign-in cancelled or failed - reset auth flow if it's still in progress
      const authStatus = useUserStore.getState().authStatus;
      if (authStatus !== "idle") {
        console.log("[Login] Social sign-in cancelled, resetting auth flow");
        useUserStore.getState().resetAuthFlow();
      }
    }
  }, [isGoogleLoading, isAppleLoading, isAuthenticated]);

  const handleLogin = async () => {
    if (!email || !password) {
      setError("Please enter email and password");
      return;
    }

    // Validate email format
    if (!isValidEmail(email)) {
      setError("Please enter a valid email address");
      return;
    }

    setError("");

    // Ensure account exists before attempting login
    setIsCheckingAccount(true);
    try {
      const status = await authService.getAccountStatus(email);
      if (!status.exists) {
        setError("Account does not exist. Please sign up first.");
        return;
      }
      // Strict single-provider login: this email was created with Google or
      // Apple, so it has no password. Point the user to their real method.
      if (!isProviderAllowed(status.provider, "email")) {
        setError(wrongProviderMessage(status.provider));
        return;
      }
    } catch (lookupError: any) {
      console.warn("[Login] Failed to verify account existence", lookupError);
      setError("Unable to verify account. Please try again.");
      return;
    } finally {
      setIsCheckingAccount(false);
    }

    // Start the auth flow state machine
    startAuthFlow();

    try {
      await signIn(email, password);
      // Navigation will be handled by usePostAuthFlow once all checks complete
    } catch (err: any) {
      const errorMessage = err?.message || "";
      // Handle "Invalid login credentials" with a more helpful message
      if (errorMessage.includes("Invalid login credentials")) {
        setError("Account not found or incorrect password. Please check your credentials or create a new account.");
      } else {
        setError(errorMessage || "An unexpected error occurred");
      }
      // Reset auth flow on error
      useUserStore.getState().resetAuthFlow();
    }
  };

  const handleGoogleLogin = () => {
    setError("");
    startAuthFlow(); // Start auth flow for Google login too
    signInWithGoogle({ mode: "login" });
  };

  const handleAppleLogin = () => {
    setError("");
    startAuthFlow();
    signInWithApple({ mode: "login" });
  };

  const isBusy = isLoading || isGoogleLoading || isAppleLoading || isCheckingAuth || isCheckingAccount;

  return (
    <SafeAreaView className="flex-1 bg-dark">
      {/* Full-screen loading overlay to prevent flashes during routing transitions */}
      {isBusy && (
        <View className="absolute inset-0 z-50 bg-dark/90 items-center justify-center">
          <ActivityIndicator size="large" color="#EBCFB2" />
          <ResponsiveText size="subheading" className="text-peach mt-4 font-bricolage">
            {isCheckingAccount
              ? "Checking account..."
              : postAuthCheckStatus === "checking"
                ? "Setting up your account..."
                : "Please wait..."}
          </ResponsiveText>
        </View>
      )}

      <KeyboardAwareScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        enableOnAndroid
        extraScrollHeight={24}
      >
        <View className="flex-1 px-6 pt-4">
          {/* Title */}
          <ResponsiveText size="title" className="text-peach font-young-serif text-center mb-8">
            Sign-in
          </ResponsiveText>

          {/* Form */}
          <View className="gap-6 mb-6">
            <Input
              label="Email"
              placeholder="your@email.com"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
            />

            <Input
              label="Password"
              placeholder="••••••••"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
            />
          </View>

          {error ? (
            <ResponsiveText size="body" className="text-red-400 text-center mb-4 font-bricolage">{error}</ResponsiveText>
          ) : null}

          <Button onPress={handleLogin} loading={isLoading || isCheckingAccount} className="mb-4">
            {isLoading || isCheckingAccount
              ? (isCheckingAccount ? "Checking account..." : "Signing in...")
              : "Continue"
            }
          </Button>

          {/* Forgot Password */}
          <Pressable
            onPress={() => router.push("/(auth)/forgot-password")}
            className="items-center mb-6"
          >
            <ResponsiveText size="body" className="text-peach font-bricolage">Forgot password?</ResponsiveText>
          </Pressable>

          {/* Divider */}
          <View className="flex-row items-center gap-4 mb-6">
            <View className="flex-1 h-px bg-light/20" />
            <ResponsiveText size="xlarge" className="text-light font-bricolage">OR</ResponsiveText>
            <View className="flex-1 h-px bg-light/20" />
          </View>

          {/* Social Login */}
          <View className="gap-3">
            {/* Apple Button - iOS only */}
            {Platform.OS === "ios" && (
              <Pressable
                onPress={handleAppleLogin}
                disabled={isAppleLoading || isCheckingAccount}
                className="flex-row items-center justify-center gap-3 bg-[#171D22] py-3 rounded-[22px] border border-light"
              >
                {isAppleLoading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="logo-apple" size={20} color="#FFFFFF" />
                    <ResponsiveText size="subheading" className="text-white font-medium">Sign in with Apple</ResponsiveText>
                  </>
                )}
              </Pressable>
            )}

            {/* Google Button */}
            <Pressable
              onPress={handleGoogleLogin}
              disabled={isGoogleLoading || isCheckingAccount}
              className="flex-row items-center justify-center gap-3 bg-white py-3 rounded-[22px]"
            >
              {isGoogleLoading ? (
                <ActivityIndicator size="small" color="#18201B" />
              ) : (
                <Image
                  source={{ uri: "https://www.google.com/favicon.ico" }}
                  className="w-6 h-6"
                />
              )}
              <ResponsiveText size="subheading" className="text-[#18201B] font-medium">
                {isGoogleLoading ? "Signing in..." : "Sign in with Google"}
              </ResponsiveText>
            </Pressable>

            {/* Backdoor Access Button */}
            <Pressable
              onPress={() => {
                console.log("Backdoor: forcing active state and routing directly to main...");
                // 1. Force state updates
                useSubscriptionStore.setState({
                  backendStatus: {
                    isValid: true,
                    status: "active",
                    tier: "yearly",
                  } as any,
                  isBackdoorActive: true,
                });

                useUserStore.setState({
                  hasCompletedOnboarding: true,
                  hasCompletedFirstShare: true,
                });

                // 2. Navigate straight to Home
                router.replace("/(main)" as any);
              }}
              className="flex-row items-center justify-center bg-light py-3 rounded-[22px]"
              style={{
                marginTop: 20,
              }}
            >
              <ResponsiveText
                size="subheading"
                className="text-[#18201B] font-bricolage-semibold text-center"
                style={{ letterSpacing: 1.5, textTransform: "uppercase" }}
              >
                QA Backdoor Access
              </ResponsiveText>
            </Pressable>

            {/* QA Debug Navigation Panel */}
            <View style={{ marginTop: 24, padding: 16, backgroundColor: "#171D22", borderRadius: 22, borderWidth: 1, borderColor: "#333" }}>
              <ResponsiveText size="body" className="text-[#FFC479] font-bricolage-semibold text-center mb-3">
                QA DEBUG NAVIGATION
              </ResponsiveText>
              
              <View style={{ gap: 8 }}>
                <Pressable
                  onPress={() => router.push("/(paywall)" as any)}
                  className="bg-night border border-light/20 py-2 rounded-xl"
                >
                  <ResponsiveText size="caption" className="text-white text-center font-bricolage">
                    2. How Shalem Works
                  </ResponsiveText>
                </Pressable>

                <Pressable
                  onPress={() => router.push("/(paywall)/pricing" as any)}
                  className="bg-night border border-light/20 py-2 rounded-xl"
                >
                  <ResponsiveText size="caption" className="text-white text-center font-bricolage">
                    4. Subscription Pricing
                  </ResponsiveText>
                </Pressable>
              </View>
            </View>
          </View>

          {/* Spacer */}
          <View className="flex-1" />
        </View>
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}
