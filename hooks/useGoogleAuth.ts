/**
 * useGoogleAuth Hook
 *
 * Handles Google OAuth sign-in flow using Supabase OAuth.
 * This approach uses Supabase's built-in OAuth flow which is more reliable
 * than expo-auth-session for Expo Go development.
 *
 * SETUP REQUIRED:
 * 1. Create OAuth credentials in Google Cloud Console
 * 2. Add Google provider in Supabase Dashboard (Authentication > Providers)
 * 3. Add your Supabase callback URL to Google OAuth authorized redirect URIs
 */

import { useState, useCallback } from "react";
import * as WebBrowser from "expo-web-browser";
import * as Linking from "expo-linking";
import { supabase } from "@/lib/supabase";
import { useUserStore } from "@/stores/userStore";
import { authService } from "@/services";
import { Alert } from "react-native";
import { completeAuthentication } from "./usePostAuthFlow";
import { retryOnAuthNetworkError } from "@/utils/retryAuthOp";
import { isProviderAllowed, wrongProviderMessage } from "@/utils/authProvider";

// Required for web browser redirect
WebBrowser.maybeCompleteAuthSession();

type GoogleAuthMode = "login" | "signup";

function decodeJwtPayload(token: string): Record<string, any> | null {
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;

    const normalizedPayload = payload.replace(/-/g, "+").replace(/_/g, "/");
    const paddedPayload = normalizedPayload.padEnd(
      normalizedPayload.length + ((4 - (normalizedPayload.length % 4)) % 4),
      "=",
    );

    return JSON.parse(atob(paddedPayload));
  } catch (error) {
    console.warn("[useGoogleAuth] Failed to decode OAuth token payload:", error);
    return null;
  }
}

export function useGoogleAuth() {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Trigger the Google sign-in flow using Supabase OAuth
  const signInWithGoogle = useCallback(async (options?: { mode?: GoogleAuthMode }) => {
    const mode = options?.mode ?? "login";
    console.log("[useGoogleAuth] Starting Google OAuth with mode:", mode);
    useUserStore.getState().setAuthMode(mode);
    setIsLoading(true);
    setError(null);

    try {
      // Get the redirect URL for deep linking back to the app
      const redirectUrl = Linking.createURL("auth/callback");

      // Start OAuth flow with Supabase
      // Cold-start retry: first hit to signInWithOAuth can fail with a
      // transient network error before the OAuth URL is returned. Retry
      // on network errors only — OAuth-config errors still surface.
      const { data, error: oauthError } = await retryOnAuthNetworkError(
        () =>
          supabase.auth.signInWithOAuth({
            provider: "google",
            options: {
              redirectTo: redirectUrl,
              skipBrowserRedirect: true,
            },
          }),
        { label: "supabase.auth.signInWithOAuth(google)" },
      );

      if (oauthError) throw oauthError;

      if (data.url) {
        // Open the OAuth URL in a browser
        console.log("[useGoogleAuth] Opening browser for OAuth");
        let result;
        try {
          result = await WebBrowser.openAuthSessionAsync(
            data.url,
            redirectUrl,
            {
              createTask: true,     // Force opening in new task
            }
          );
        } catch (browserError) {
          console.error("[useGoogleAuth] WebBrowser SYSTEM ERROR:", browserError);
          throw new Error("Browser error. Please try again.");
        }

        console.log("[useGoogleAuth] Browser result:", result.type);
        if (result.type === "success" && (result as any).url) {
          console.log("[useGoogleAuth] Processing successful OAuth callback");
          // Extract the tokens from the callback URL
          const url = new URL((result as any).url);
          console.log("[useGoogleAuth] Callback URL:", (result as any).url);
          console.log("[useGoogleAuth] URL hash:", url.hash);
          console.log("[useGoogleAuth] URL search:", url.search);

          // Handle hash fragment (Supabase returns tokens in hash)
          const hashParams = new URLSearchParams(url.hash.substring(1));
          const accessToken = hashParams.get("access_token");
          const refreshToken = hashParams.get("refresh_token");

          console.log("[useGoogleAuth] Found tokens:", {
            hasAccessToken: !!accessToken,
            hasRefreshToken: !!refreshToken
          });

          if (accessToken && refreshToken) {
            const tokenPayload = decodeJwtPayload(accessToken);
            const oauthEmail = tokenPayload?.email?.toLowerCase();
            const oauthUserId = tokenPayload?.sub;

            if (!oauthEmail) {
              throw new Error("Unable to determine account email for this Google account.");
            }

            const accountStatus = await retryOnAuthNetworkError(
              () => authService.getAccountStatus(oauthEmail),
              { label: "getAccountStatus(google)" },
            );
            const accountExists = accountStatus.exists;

            if (mode === "login" && !accountExists) {
              console.log("[useGoogleAuth] Login rejected because account does not exist");

              try {
                if (oauthUserId) {
                  await authService.deleteAuthUser(oauthUserId);
                  console.log("[useGoogleAuth] Successfully deleted unregistered auth user");
                }
              } catch (cleanupError) {
                console.error("[useGoogleAuth] Failed to cleanup unregistered auth user:", cleanupError);
              }

              useUserStore.getState().resetAuthFlow();
              setError("Account does not exist. Please sign up first.");
              Alert.alert(
                "Account Not Found",
                "No account is registered with this Google email. Please sign up first.",
              );
              return;
            }

            if (mode === "signup" && accountExists) {
              console.log("[useGoogleAuth] Signup rejected because account already exists");
              useUserStore.getState().resetAuthFlow();
              setError("An account with this Google email already exists. Please sign in instead.");
              Alert.alert(
                "Account Already Exists",
                "This Google account is already registered. Please sign in instead.",
              );
              return;
            }

            // Strict single-provider login: the email exists but was NOT
            // created with Google. Block instead of linking Google onto it.
            // Do NOT delete the auth user here — it's a real account under
            // another provider.
            if (
              mode === "login" &&
              accountExists &&
              !isProviderAllowed(accountStatus.provider, "google")
            ) {
              console.log(
                "[useGoogleAuth] Login rejected: account uses a different provider:",
                accountStatus.provider,
              );
              useUserStore.getState().resetAuthFlow();
              const message = wrongProviderMessage(accountStatus.provider);
              setError(message);
              Alert.alert("Use Your Original Sign-In", message);
              return;
            }

            console.log("[useGoogleAuth] Setting session with tokens");
            // Set the session manually (retry on cold-start network blips).
            const { error: sessionError } = await retryOnAuthNetworkError(
              () =>
                supabase.auth.setSession({
                  access_token: accessToken,
                  refresh_token: refreshToken,
                }),
              { label: "supabase.auth.setSession(google)" },
            );

            if (sessionError) throw sessionError;

            // Complete authentication for signup or valid login
            completeAuthentication();
          }
        } else if (result.type === "cancel") {
          // User cancelled Google sign-in dialog
          console.log("[useGoogleAuth] User cancelled Google sign-in, resetting auth flow");
          setError(null); // User cancelled, not an error
          // CRITICAL: Reset the auth flow state machine that was started by handleGoogleLogin/handleGoogleSignUp
          // Otherwise authStatus stays "authenticating" and the loading overlay shows forever
          useUserStore.getState().resetAuthFlow();
        }
      }
    } catch (err: any) {
      console.error("Google sign-in error:", err);
      useUserStore.getState().resetAuthFlow();
      const message = err?.message || "Failed to sign in with Google";
      setError(message);
      if (mode === "login" && message.includes("does not exist")) {
        Alert.alert("Account Not Found", "No account is registered with this Google email. Please sign up first.");
      }
    } finally {
      useUserStore.getState().setAuthMode(null);
      setIsLoading(false);
    }
  }, []);

  return {
    signInWithGoogle,
    isLoading,
    error,
    isReady: true, // Always ready with Supabase OAuth
  };
}
