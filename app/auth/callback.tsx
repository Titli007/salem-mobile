import { useEffect, useState, useRef } from "react";
import { View, Text, ActivityIndicator } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Linking from "expo-linking";
import { supabase } from "@/lib/supabase";
import { useUserStore } from "@/stores/userStore";
import { ResponsiveText } from "@/components/shared";

/**
 * Auth Callback Screen
 *
 * Handles deep link from OAuth and email confirmation (neshama://auth/callback).
 * Uses multiple strategies to capture OAuth tokens:
 * 1. Query params (email confirmation)
 * 2. Hash fragment via getInitialURL (cold start)
 * 3. Linking event listener (app in background)
 * 4. Supabase onAuthStateChange (automatic token handling)
 * 5. Timeout fallback (prevents infinite hang)
 */
export default function AuthCallbackScreen() {
  const params = useLocalSearchParams();
  const [statusMessage, setStatusMessage] = useState("Signing you in...");
  const hasCompleted = useRef(false);
  const shouldBlockPostAuthFlow = useUserStore((s) => s.shouldBlockPostAuthFlow);

  // Helper to parse tokens from URL hash fragment
  const extractTokensFromURL = (url: string): { accessToken: string; refreshToken: string } => {
    let accessToken = "";
    let refreshToken = "";

    const hashIndex = url.indexOf("#");
    if (hashIndex !== -1) {
      const hashFragment = url.substring(hashIndex + 1);
      const hashParams = new URLSearchParams(hashFragment);
      accessToken = hashParams.get("access_token") || "";
      refreshToken = hashParams.get("refresh_token") || "";
    }

    return { accessToken, refreshToken };
  };

  // Helper to set session - AppStateProvider will handle routing
  const handleTokens = async (accessToken: string, refreshToken: string) => {
    if (hasCompleted.current) return;

    // Check if we should block session setting (during social auth checks)
    if (shouldBlockPostAuthFlow) {
      console.log("[AuthCallback] Blocking session setting due to social auth check in progress");
      setStatusMessage("Checking account...");
      // Don't set session, let the social auth hook handle it
      return;
    }

    setStatusMessage("Setting up your session...");

    const { error } = await supabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });

    if (error) {
      console.error("Error setting session:", error);
      setStatusMessage("Authentication failed. Redirecting...");
      setTimeout(() => {
        if (!hasCompleted.current) {
          hasCompleted.current = true;
          router.replace("/(auth)/login");
        }
      }, 1000);
      return;
    }

    // Session set successfully - AppStateProvider will redirect based on subscription status
    // (to /(paywall) if not subscribed, to /(main) if subscribed)
    setStatusMessage("Success! Redirecting...");
    hasCompleted.current = true;
    // Don't explicitly redirect - let AppStateProvider handle routing
  };

  // Helper to handle incoming deep link URL
  const handleDeepLinkURL = async (url: string) => {
    if (hasCompleted.current) return;

    const { accessToken, refreshToken } = extractTokensFromURL(url);
    if (accessToken && refreshToken) {
      await handleTokens(accessToken, refreshToken);
    }
  };

  // Strategy 1 & 2: Check query params and getInitialURL on mount
  useEffect(() => {
    const handleInitialAuth = async () => {
      if (hasCompleted.current) return;

      try {
        // Try query params first (email confirmation)
        let accessToken = params.access_token as string;
        let refreshToken = params.refresh_token as string;

        if (accessToken && refreshToken) {
          await handleTokens(accessToken, refreshToken);
          return;
        }

        // Try getInitialURL (cold start OAuth)
        const url = await Linking.getInitialURL();
        if (url) {
          const tokens = extractTokensFromURL(url);
          if (tokens.accessToken && tokens.refreshToken) {
            await handleTokens(tokens.accessToken, tokens.refreshToken);
            return;
          }
        }

        // No tokens found yet - check for existing session
        setStatusMessage("Checking session...");
        const { data: { session } } = await supabase.auth.getSession();

        if (session && !hasCompleted.current) {
          // Session exists - AppStateProvider will redirect based on subscription status
          setStatusMessage("Success! Redirecting...");
          hasCompleted.current = true;
          // Don't explicitly redirect - let AppStateProvider handle routing
        }
        // If no session, wait for Linking event or auth state change
      } catch (error) {
        console.error("Auth callback error:", error);
        if (!hasCompleted.current) {
          setStatusMessage("Something went wrong. Redirecting...");
          setTimeout(() => {
            if (!hasCompleted.current) {
              hasCompleted.current = true;
              router.replace("/(auth)/login");
            }
          }, 1000);
        }
      }
    };

    handleInitialAuth();
  }, [params]);

  // Strategy 3: Listen for Linking events (app was in background)
  useEffect(() => {
    const subscription = Linking.addEventListener("url", (event) => {
      handleDeepLinkURL(event.url);
    });

    return () => subscription.remove();
  }, []);

  // Strategy 4: Listen for Supabase auth state changes
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (hasCompleted.current) return;

        // Check if we should block session setting (during social auth checks)
        if (shouldBlockPostAuthFlow) {
          console.log("[AuthCallback] Blocking auth state change due to social auth check in progress");
          setStatusMessage("Checking account...");
          // Don't handle auth state change, let the social auth hook handle it
          return;
        }

        if (event === "SIGNED_IN" && session) {
          // Auth completed - AppStateProvider will redirect based on subscription status
          setStatusMessage("Success! Redirecting...");
          hasCompleted.current = true;
          // Don't explicitly redirect - let AppStateProvider handle routing
        }
      }
    );

    return () => subscription.unsubscribe();
  }, [shouldBlockPostAuthFlow]);

  // Strategy 5: Timeout fallback (8 seconds)
  useEffect(() => {
    const timeout = setTimeout(() => {
      if (!hasCompleted.current) {
        console.log("Auth callback timeout - redirecting to login");
        setStatusMessage("Taking too long. Redirecting...");
        setTimeout(() => {
          if (!hasCompleted.current) {
            hasCompleted.current = true;
            router.replace("/(auth)/login");
          }
        }, 500);
      }
    }, 8000);

    return () => clearTimeout(timeout);
  }, []);

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator size="large" color="#FFC479" />
        <ResponsiveText size="subheading" className="text-light font-bricolage mt-4">
          {statusMessage}
        </ResponsiveText>
      </View>
    </SafeAreaView>
  );
}
