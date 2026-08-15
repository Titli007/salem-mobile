import {
  View,
  Text,
  Pressable,
  Image,
  Alert,
  ActivityIndicator,
  Platform,
  BackHandler,
  ScrollView,
  TextInput,
} from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { router, useFocusEffect } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Button, CustomAlert, Input } from "@/components/ui";
import { ResponsiveText } from "@/components/shared";
import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth, useGoogleAuth } from "@/hooks";
import type { AppleAuthProgress, AppleAuthStage } from "@/hooks";
// Apple Sign-In: switch native/web via APPLE_AUTH_MODE in useAppleAuthSwitch.
import { useAppleAuthFlow } from "@/hooks/useAppleAuthSwitch";
import { useUserStore, useHasHydrated } from "@/stores/userStore";
import { authService } from "@/services/authService";
import type { OnboardingData } from "@/types";
import {
  usePostAuthFlow,
  startAuthFlow,
  completeAuthentication,
} from "@/hooks/usePostAuthFlow";

/**
 * Validate email format using regex pattern
 * Checks for: local-part@domain.extension format
 */
const isValidEmail = (email: string): boolean => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email.trim());
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Stage-aware copy for the Apple Sign-In overlay so users see progress instead
// of a static "Please wait…". Keys match the hook's AppleAuthStage union.
const APPLE_STAGE_COPY: Record<AppleAuthStage, string> = {
  verifying: "Verifying with Apple…",
  "checking-account": "Checking your account…",
  linking: "Linking your account…",
  finalising: "Finishing up…",
};

// How long Apple auth can run before we offer a manual escape hatch.
const APPLE_CANCEL_DELAY_MS = 8000;

const isRetryableAuthNetworkError = (err: unknown) => {
  const anyErr = err as { name?: string; message?: string } | null;
  const message = anyErr?.message?.toLowerCase() ?? "";

  return (
    anyErr?.name === "AuthRetryableFetchError" ||
    message.includes("network request failed") ||
    message.includes("failed to fetch") ||
    message.includes("network") ||
    message.includes("timeout")
  );
};

const isInvalidLoginCredentialsError = (err: unknown) => {
  const anyErr = err as { message?: string } | null;
  const message = anyErr?.message?.toLowerCase() ?? "";

  return message.includes("invalid login credentials");
};

const recoverSignupBySigningIn = async (
  email: string,
  password: string,
  originalSignUpError: unknown,
  signIn: (email: string, password: string) => Promise<unknown>,
): Promise<unknown> => {
  let lastError: unknown = null;

  for (const delayMs of [1000, 2000]) {
    await wait(delayMs);
    try {
      return await signIn(email, password);
    } catch (err) {
      lastError = err;
      console.warn("[SignUp] Signup recovery sign-in attempt failed", err);
    }
  }

  if (isInvalidLoginCredentialsError(lastError)) {
    console.warn(
      "[SignUp] Signup recovery did not find a created account; preserving original signup network error",
      originalSignUpError,
    );
    throw originalSignUpError instanceof Error
      ? originalSignUpError
      : new Error("Signup failed due to a network error. Please try again.");
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Signup recovery sign-in failed");
};

export default function SignUpScreen() {
  const hasHydrated = useHasHydrated();
  const passwordInputRef = useRef<TextInput>(null);
  const onboardingName = useUserStore((state) => state.onboardingData.name);
  const markOnboardingComplete = useUserStore(
    (state) => state.completeOnboarding,
  );
  const authStatus = useUserStore((state) => state.authStatus);
  // Don't pre-fill name immediately - wait for hydration
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSavingOnboarding, setIsSavingOnboarding] = useState(false);
  const { signUp, signIn, isLoading, isAuthenticated, user } = useAuth();
  const {
    signInWithGoogle,
    isLoading: isGoogleLoading,
    error: googleError,
  } = useGoogleAuth();
  const {
    signInWithApple,
    isLoading: isAppleLoading,
    error: appleError,
  } = useAppleAuthFlow();

  // Apple Sign-In progress + escape hatch
  const [appleProgress, setAppleProgress] = useState<AppleAuthProgress | null>(
    null,
  );
  const [showAppleCancel, setShowAppleCancel] = useState(false);
  // Set when the user taps "Cancel and try again" — suppresses the blocking
  // overlay so they get back to a usable form. The in-flight request can't be
  // force-aborted from here; the hook's 25s ceiling is the hard backstop.
  const [appleDismissed, setAppleDismissed] = useState(false);

  // Post-auth flow management
  const { isCheckingAuth, postAuthCheckStatus } = usePostAuthFlow();

  useFocusEffect(
    useCallback(() => {
      const backHandler = BackHandler.addEventListener(
        "hardwareBackPress",
        () => {
          // Prevent going back from the first paywall screen
          return true;
        },
      );
      return () => backHandler.remove();
    }, []),
  );

  useEffect(() => {
    if (appleError) {
      setError(appleError);
    }
  }, [appleError]);

  // Reveal a "Cancel and try again" button after the flow has run for a while,
  // and reset the Apple overlay state once the flow stops.
  useEffect(() => {
    if (!isAppleLoading) {
      setShowAppleCancel(false);
      setAppleProgress(null);
      setAppleDismissed(false);
      return;
    }

    const timer = setTimeout(
      () => setShowAppleCancel(true),
      APPLE_CANCEL_DELAY_MS,
    );

    return () => clearTimeout(timer);
  }, [isAppleLoading]);

  // Sync name from onboarding data AFTER hydration completes
  useEffect(() => {
    if (hasHydrated && onboardingName && !name) {
      setName(onboardingName);
    }
  }, [hasHydrated, onboardingName]);

  // Complete onboarding when authenticated - but don't navigate yet
  // Let usePostAuthFlow handle navigation after all checks complete
  useEffect(() => {
    // Capture userId to prevent race conditions during async operations
    const userId = user?.id;

    console.log("[SignUp] Onboarding effect check:", {
      hasHydrated,
      isAuthenticated,
      userId,
      isSavingOnboarding,
      userName: user?.user_metadata?.name,
    });

    // Wait for hydration before saving - ensures store is ready.
    // Also wait out any in-flight social auth: a bare Supabase session exists
    // the instant Apple/Google returns a token, BEFORE the hook has validated
    // the account or created a profile. Acting on it here would complete the
    // signup and navigate off a failed/rejected flow (e.g. an orphaned,
    // profile-less Apple session). The social hooks own their own completion;
    // we only run once they've finished (success keeps the session, failure
    // signs it out).
    // Only act on a session produced by an auth flow this screen actually
    // started/finished. A "zombie" session can appear when a social sign-in
    // times out (we sign out) but the in-flight signInWithIdToken resolves
    // *afterwards* and re-establishes a session — at that point authStatus has
    // been reset to "idle", so we skip it here and let useAuth's orphan guard
    // sign it out, instead of completing onboarding + navigating off it.
    if (
      !hasHydrated ||
      !isAuthenticated ||
      !userId ||
      isSavingOnboarding ||
      isAppleLoading ||
      isGoogleLoading ||
      (authStatus !== "authenticating" && authStatus !== "authenticated")
    ) {
      return;
    }

    // Trigger auth completion for post-auth flow
    completeAuthentication();

    // FIX: Get FRESH state directly from the store, bypassing stale closure
    // The closure-captured onboardingData may be empty {} from before hydration completed
    const freshOnboardingData = useUserStore.getState().onboardingData;

    // Log for debugging
    console.log("[SignUp] Saving with fresh data:", {
      identity: freshOnboardingData.identity,
      needs: freshOnboardingData.needs,
      challenges: freshOnboardingData.challenges,
      pathIntention: freshOnboardingData.pathIntention,
      pathIntentionKind: freshOnboardingData.pathIntentionKind,
    });

    let cancelled = false;

    const completeOnboarding = async () => {
      setIsSavingOnboarding(true);
      try {
        // Save onboarding data to Supabase using fresh state from store
        const dataToSave: OnboardingData = {
          name: name.trim() || freshOnboardingData.name || "",
          identity: freshOnboardingData.identity || "",
          identityOther: freshOnboardingData.identityOther,
          needs: freshOnboardingData.needs || [],
          challenges: freshOnboardingData.challenges || [],
          voice: freshOnboardingData.voice || "voice4",
          sharingPreference: freshOnboardingData.sharingPreference || "speak",
          notificationsEnabled: freshOnboardingData.notificationsEnabled,
        };

        console.log("[SignUp] Saving onboarding data:", dataToSave);

        if (cancelled) {
          // If unmounted, we can still save to backend, no need to abort strictly
          // But lets respect it for the API call start if desired.
          // However, we MUST mark onboarding complete regardless.
        }

        await authService.completeOnboarding(userId, dataToSave);

        // Do not create Path here. Signup happens before checkout, while
        // intelligence functions are subscription-gated. The selected Path
        // intention is persisted locally and created after payment.

        // CRITICAL: Always mark as complete, even if component unmounted
        // This prevents the loop where AppStateProvider redirects us before we finish
        // mark as complete in local store
        markOnboardingComplete();

        // Navigation will be handled by usePostAuthFlow
        // No manual router.replace() needed here
      } catch (err: any) {
        console.error("Error saving onboarding data:", err);
        // Still mark as complete locally even if save fails - we can retry later
        markOnboardingComplete();
        setIsSavingOnboarding(false);
      } finally {
        if (!cancelled) {
          setIsSavingOnboarding(false);
        }
      }
    };

    completeOnboarding();

    return () => {
      cancelled = true;
    };
  }, [
    hasHydrated,
    isAuthenticated,
    user?.id,
    name,
    markOnboardingComplete,
    isSavingOnboarding,
    isAppleLoading,
    isGoogleLoading,
    authStatus,
  ]);
  // NOTE: Removed 'onboardingData' from deps - we read fresh state inside using getState()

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
        console.log("[SignUp] Social sign-in cancelled, resetting auth flow");
        useUserStore.getState().resetAuthFlow();
      }
    }
  }, [isGoogleLoading, isAppleLoading, isAuthenticated]);

  const handleSignUp = async () => {
    if (!name.trim()) {
      setError("Please enter your name");
      return;
    }

    if (!email || !password) {
      setError("Please enter email and password");
      return;
    }

    // Validate email format
    if (!isValidEmail(email)) {
      setError("Please enter a valid email address");
      return;
    }

    if (password.length < 6) {
      setError("Password must be at least 6 characters");
      return;
    }

    setError("");

    // Start the auth flow state machine
    startAuthFlow();
    const normalizedEmail = email.trim().toLowerCase();

    try {
      let result: unknown;
      try {
        result = await signUp(normalizedEmail, password, name.trim());
      } catch (signUpErr) {
        if (!isRetryableAuthNetworkError(signUpErr)) {
          throw signUpErr;
        }

        console.warn(
          "[SignUp] Signup hit retryable network error; checking whether the account was created",
          signUpErr,
        );

        result = await recoverSignupBySigningIn(
          normalizedEmail,
          password,
          signUpErr,
          signIn,
        );
      }

      const hasAuthResult =
        result !== null &&
        typeof result === "object" &&
        "user" in result &&
        "session" in result;

      if (!hasAuthResult) {
        throw new Error("Unexpected signup response");
      }
      const authResult = result as {
        user: { id?: string } | null;
        session: unknown | null;
      };

      console.log("[SignUp] signUp result:", {
        hasUser: !!authResult.user,
        hasSession: !!authResult.session,
        userId: authResult.user?.id,
      });

      // If no session (email confirmation required), auto-sign in to bypass it
      if (authResult.user && !authResult.session) {
        console.log(
          "[SignUp] No session from signup, attempting auto sign-in...",
        );
        try {
          const signInResult = await signIn(normalizedEmail, password);
          const hasSignInResult =
            signInResult !== null &&
            typeof signInResult === "object" &&
            "user" in signInResult &&
            "session" in signInResult;

          if (!hasSignInResult) {
            throw new Error("Unexpected sign-in response");
          }

          console.log("[SignUp] signIn result:", {
            hasSession: !!signInResult.session,
            userId: signInResult.user?.id,
          });
          // Navigation will be handled by usePostAuthFlow
        } catch (signInErr: any) {
          // If auto-sign in fails, show error but account was created
          console.error("[SignUp] signIn failed:", signInErr);
          const errorMsg =
            signInErr?.message || "Account created but sign-in failed";
          console.log("[SignUp] Setting error:", errorMsg);
          setError(errorMsg);
          useUserStore.getState().resetAuthFlow();
        }
      } else if (authResult.session) {
        console.log("[SignUp] Session obtained from signup directly");
      }
      // Navigation will be handled by usePostAuthFlow once all checks complete
    } catch (err: any) {
      console.error("[SignUp] signUp error:", err);
      setError(err?.message || "An unexpected error occurred");
      useUserStore.getState().resetAuthFlow();
    }
  };

  const handleGoogleSignUp = () => {
    setError("");
    startAuthFlow(); // Start auth flow for Google signup too
    signInWithGoogle({ mode: "signup" });
  };

  const handleAppleSignUp = () => {
    setError("");
    setAppleProgress(null);
    setShowAppleCancel(false);
    setAppleDismissed(false);
    startAuthFlow();
    signInWithApple({ mode: "signup", onProgress: setAppleProgress });
  };

  const handleCancelApple = () => {
    // Returns the user to a usable form. The underlying request is abandoned;
    // the hook's 25s ceiling resets auth state if it later resolves.
    setAppleDismissed(true);
    setShowAppleCancel(false);
    setAppleProgress(null);
    useUserStore.getState().resetAuthFlow();
  };

  const isBusy =
    isLoading ||
    isSavingOnboarding ||
    isGoogleLoading ||
    isAppleLoading ||
    isCheckingAuth;

  const screenContent = (
    <View className="px-6 pt-4">
      {/* Header */}
      {/* <View className="flex-row items-center mb-6">
        <Pressable
          onPress={() => router.back()}
          className="w-11 h-11 rounded-full bg-night items-center justify-center"
        >
          <Image
            source={require("@/assets/icons/Back_Button.png")}
            className="w-11 h-11"
            resizeMode="contain"
          />
        </Pressable>
      </View> */}

      {/* Orb */}
      <View className="items-center mb-4">
        <Image
          source={require("@/assets/images/AI.png")}
          className="w-[120px] h-[120px]"
          resizeMode="contain"
        />
      </View>

      {/* Title */}
      <ResponsiveText size="title" className="text-peach font-young-serif text-center mb-8">
        Sign-up
      </ResponsiveText>

      {/* Form */}
      <View className="gap-6 mb-6">
        <Input
          label="Name"
          placeholder="Your name"
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
          editable={false}
          showAccessoryView={false}
        />

        <Input
          label="Email"
          placeholder="your@email.com"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          showAccessoryView={false}
          returnKeyType="next"
          blurOnSubmit={false}
          onSubmitEditing={() => passwordInputRef.current?.focus()}
        />

        <Input
          ref={passwordInputRef}
          label="Password"
          placeholder="••••••••"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          showAccessoryView={false}
          returnKeyType="done"
          blurOnSubmit
          onSubmitEditing={handleSignUp}
        />
      </View>

      {/* {error ? (
        <Text className="text-red-400 text-center mb-4 font-bricolage">
          {error}
        </Text>
      ) : null} */}

      <Button
        onPress={handleSignUp}
        loading={isLoading || isSavingOnboarding}
        className="mb-6"
      >
        {isLoading
          ? "Creating account..."
          : isSavingOnboarding
            ? "Setting up..."
            : "Continue"}
      </Button>

      {/* Divider */}
      <View className="flex-row items-center gap-4 mb-6">
        <View className="flex-1 h-px bg-light/20" />
        <ResponsiveText size="xlarge" className="text-light font-bricolage">
          OR
        </ResponsiveText>
        <View className="flex-1 h-px bg-light/20" />
      </View>

      {/* Social Login */}
      <View className="gap-3">
        {/* Apple Button - iOS only */}
        {Platform.OS === "ios" && (
          <Pressable
            onPress={handleAppleSignUp}
            disabled={isAppleLoading}
            className="flex-row items-center justify-center gap-3 bg-[#171D22] py-3 rounded-[22px] border border-light"
          >
            {isAppleLoading ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="logo-apple" size={20} color="#FFFFFF" />
                <ResponsiveText size="subheading" className="text-white font-medium">
                  Sign up with Apple
                </ResponsiveText>
              </>
            )}
          </Pressable>
        )}

        {/* Google Button */}
        <Pressable
          onPress={handleGoogleSignUp}
          disabled={isGoogleLoading}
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
            {isGoogleLoading ? "Signing up..." : "Sign up with Google"}
          </ResponsiveText>
        </Pressable>
      </View>

      {/* Spacer */}
      <View style={{ height: 40 }} />

      {/* Login Link */}
      {/* <Pressable
        onPress={() => router.replace("/(auth)/login")}
        className="items-center mb-8"
      >
        <Text className="text-sky text-lg font-bricolage">
          I already have an account
        </Text>
      </Pressable> */}

      <CustomAlert
        visible={!!error}
        message={error}
        onRequestClose={() => setError("")}
        title="Error"
        primaryButton={{
          text: "OK",
          onPress: () => setError(""),
        }}
      />
    </View>
  );

  return (
    <SafeAreaView className="flex-1 bg-dark">
      {/* Full-screen loading overlay to prevent flashes during routing transitions */}
      {isBusy && !appleDismissed && (
        <View className="absolute inset-0 z-50 bg-dark/90 items-center justify-center px-6">
          <ActivityIndicator size="large" color="#EBCFB2" />
          <ResponsiveText size="subheading" className="text-peach mt-4 font-bricolage text-center">
            {isAppleLoading && appleProgress
              ? APPLE_STAGE_COPY[appleProgress.stage]
              : isSavingOnboarding
                ? "Finishing setup..."
                : postAuthCheckStatus === "checking"
                  ? "Setting up your account..."
                  : "Please wait..."}
          </ResponsiveText>

          {isAppleLoading && showAppleCancel && (
            <Pressable
              onPress={handleCancelApple}
              className="mt-6 px-6 py-3 rounded-full bg-night"
            >
              <ResponsiveText size="body" className="text-peach font-bricolage">
                Cancel and try again
              </ResponsiveText>
            </Pressable>
          )}
        </View>
      )}

      {Platform.OS === "ios" ? (
        <ScrollView
          style={{ flex: 1 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={{ flexGrow: 1, paddingBottom: 40 }}
        >
          {screenContent}
        </ScrollView>
      ) : (
        <KeyboardAwareScrollView
          style={{ flex: 1 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          enableOnAndroid
          extraScrollHeight={24}
          contentContainerStyle={{ flexGrow: 1, paddingBottom: 40 }}
        >
          {screenContent}
        </KeyboardAwareScrollView>
      )}
    </SafeAreaView>
  );
}
