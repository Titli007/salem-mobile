/**
 * useAppleAuthWeb — EXPERIMENTAL
 *
 * A web-based Apple Sign-In flow (Supabase `signInWithOAuth({ provider: "apple" })`
 * + an in-app browser), modelled on `useGoogleAuth`, as a drop-in alternative to
 * the native `expo-apple-authentication` flow in `useAppleAuth`. Same public
 * shape and the SAME business rules (strict single-provider login, email
 * recovery, no-email signup hard-stop, account-existence checks, post-browser
 * hard ceiling, timing logs) so the only variable being compared is the
 * sign-in mechanism / speed.
 *
 * Toggle: login.tsx / signup.tsx import this instead of `useAppleAuth`.
 * Revert by switching that import back. This file does NOT touch useAppleAuth.ts.
 *
 * Requires the Apple provider configured for WEB OAuth in Supabase (Services ID
 * + key) and the app deep link allow-listed — the same setup Google web OAuth
 * already uses.
 */

import { useState, useCallback } from "react";
import * as WebBrowser from "expo-web-browser";
import * as Linking from "expo-linking";
import { Alert, Platform } from "react-native";
import { supabase } from "@/lib/supabase";
import { useUserStore } from "@/stores/userStore";
import { authService } from "@/services";
import { completeAuthentication } from "@/hooks/usePostAuthFlow";
import { retryOnAuthNetworkError } from "@/utils/retryAuthOp";
import { saveAppleIdentity } from "@/utils/appleIdentityStore";
import { wrongProviderMessage } from "@/utils/authProvider";
import type { AppleAuthProgress, AppleAuthStage } from "@/hooks/useAppleAuth";

// Required for the web browser redirect to resolve the auth session.
WebBrowser.maybeCompleteAuthSession();

type AppleAuthMode = "login" | "signup";

// Hard ceiling on the POST-browser network flow only (mirrors the native hook).
const HARD_CEILING_MS = 25000;
const RETRY_BASE_DELAY_MS = 250;

// Sentinel thrown at an await boundary once the ceiling fired.
class AppleWebCanceledError extends Error {
  constructor() {
    super("__WEB_APPLE_CANCELED__");
    this.name = "AppleWebCanceledError";
  }
}

function decodeJwtPayload(token: string): Record<string, any> | null {
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;

    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(
      normalized.length + ((4 - (normalized.length % 4)) % 4),
      "=",
    );

    return JSON.parse(atob(padded));
  } catch (error) {
    console.warn("[useAppleAuthWeb] Failed to decode token payload:", error);
    return null;
  }
}

export function useAppleAuthWeb() {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signInWithApple = useCallback(
    async (options?: {
      mode?: AppleAuthMode;
      onProgress?: (progress: AppleAuthProgress) => void;
    }) => {
      const mode = options?.mode ?? "login";
      const onProgress = options?.onProgress;
      const emit = (stage: AppleAuthStage) => onProgress?.({ stage });

      if (Platform.OS !== "ios") {
        setError("Apple Sign-In only available on iOS");
        return;
      }

      setIsLoading(true);
      setError(null);

      useUserStore.getState().setAuthMode(mode);

      const startTime = Date.now();
      let lastMark = startTime;
      const mark = (label: string) => {
        const now = Date.now();
        console.log(
          `[useAppleAuthWeb][timing] ${label}: +${now - lastMark}ms (total ${now - startTime}ms)`,
        );
        lastMark = now;
      };

      console.log(`[useAppleAuthWeb] flow started (mode=${mode})`);

      let canceled = false;
      let ceiling: ReturnType<typeof setTimeout> | undefined;
      const throwIfCanceled = () => {
        if (canceled) throw new AppleWebCanceledError();
      };

      try {
        /* ---------- OAUTH URL ---------- */

        emit("verifying");

        const redirectUrl = Linking.createURL("auth/callback");

        const { data, error: oauthError } = await retryOnAuthNetworkError(
          () =>
            supabase.auth.signInWithOAuth({
              provider: "apple",
              options: {
                redirectTo: redirectUrl,
                skipBrowserRedirect: true,
                // NOTE: intentionally NOT requesting "name email" scopes.
                // Requesting them forces Apple's response_mode=form_post consent
                // path, which was failing with "Sign-Up Not Completed" right
                // after Touch ID. Without scopes Apple still returns the email
                // in the id_token for an already-authorized Apple ID. If a fresh
                // account ever returns no email, our signup hard-stop handles it.
              },
            }),
          {
            label: "signInWithOAuth(apple)",
            baseDelayMs: RETRY_BASE_DELAY_MS,
          },
        );

        if (oauthError) throw oauthError;
        if (!data?.url) throw new Error("No Apple OAuth URL returned");

        mark("oauth-url");

        // Diagnostic: the full authorize URL Supabase generated. Useful for
        // verifying the web config (provider, redirect_to, scopes) and can be
        // opened in a desktop browser to see Apple's full behavior.
        console.log("[useAppleAuthWeb] authorize URL:", data.url);
        try {
          const authUrl = new URL(data.url);
          console.log("[useAppleAuthWeb] authorize params:", {
            provider: authUrl.searchParams.get("provider"),
            redirect_to: authUrl.searchParams.get("redirect_to"),
            client_id: authUrl.searchParams.get("client_id"),
            redirect_uri: authUrl.searchParams.get("redirect_uri"),
            response_mode: authUrl.searchParams.get("response_mode"),
            scope: authUrl.searchParams.get("scope"),
          });
        } catch {
          /* non-parseable URL — the raw log above is enough */
        }

        /* ---------- BROWSER (user-driven) ---------- */

        let result: WebBrowser.WebBrowserAuthSessionResult;
        try {
          result = await WebBrowser.openAuthSessionAsync(
            data.url,
            redirectUrl,
            { createTask: true },
          );
        } catch (browserError) {
          console.error("[useAppleAuthWeb] WebBrowser error:", browserError);
          throw new Error("Browser error. Please try again.");
        }

        mark("web-browser");

        console.log("[useAppleAuthWeb] browser result:", {
          type: result.type,
          url: (result as any).url ?? null,
        });

        if (result.type === "cancel" || result.type === "dismiss") {
          // User backed out of the Apple consent page — not an error.
          // NOTE: tapping the X on Apple's "Sign-Up Not Completed" page also
          // lands here, so a silent return after that screen = Apple-side
          // config failure, not a real user cancel.
          console.warn(
            `[useAppleAuthWeb] browser closed without redirect (type=${result.type}); if you saw an Apple error page, it's a web-OAuth config issue (Services ID / Return URL / email source).`,
          );
          useUserStore.getState().resetAuthFlow();
          return;
        }

        if (result.type !== "success" || !(result as any).url) {
          throw new Error("Apple sign-in did not complete");
        }

        // Start the hard ceiling ONLY now — the browser above is user-driven,
        // exactly like the native sheet. It bounds just the post-browser flow.
        ceiling = setTimeout(() => {
          canceled = true;

          console.warn(
            `[useAppleAuthWeb] post-browser flow exceeded ${HARD_CEILING_MS}ms; aborting`,
          );

          setError("Apple Sign-In took too long. Please try again.");
          useUserStore.getState().resetAuthFlow();
          setIsLoading(false);
        }, HARD_CEILING_MS);

        /* ---------- TOKENS ---------- */

        const callbackUrl = new URL((result as any).url);
        const queryParams = new URLSearchParams(callbackUrl.search);
        const hashParams = new URLSearchParams(callbackUrl.hash.substring(1));

        // Apple / Supabase report failures as query OR hash params. Surface the
        // exact reason instead of a generic "missing tokens".
        const oauthErr = queryParams.get("error") || hashParams.get("error");
        const oauthErrDesc =
          queryParams.get("error_description") ||
          hashParams.get("error_description");

        if (oauthErr) {
          console.error("[useAppleAuthWeb] callback error:", {
            error: oauthErr,
            error_description: oauthErrDesc,
            url: (result as any).url,
          });
          throw new Error(
            `Apple sign-in failed: ${oauthErrDesc || oauthErr}`,
          );
        }

        const accessToken = hashParams.get("access_token");
        const refreshToken = hashParams.get("refresh_token");

        if (!accessToken || !refreshToken) {
          console.warn(
            "[useAppleAuthWeb] no tokens in callback URL:",
            (result as any).url,
          );
          throw new Error("Missing tokens from Apple callback");
        }

        const claims = decodeJwtPayload(accessToken);
        const tokenEmail = claims?.email?.toLowerCase() ?? null;

        /* ---------- SESSION ---------- */

        const { error: sessionError } = await retryOnAuthNetworkError(
          () =>
            supabase.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken,
            }),
          { label: "setSession(apple)", baseDelayMs: RETRY_BASE_DELAY_MS },
        );

        if (sessionError) throw sessionError;

        throwIfCanceled();
        mark("setSession");

        /* ---------- USER ---------- */

        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!user?.id) {
          throw new Error("User not found after auth");
        }

        throwIfCanceled();

        // The Apple stable user id (== native `credential.user`) is the apple
        // identity's `id` claim. Needed for the identifier existence check and
        // profile link, identical to the native flow.
        const appleIdentity = user.identities?.find(
          (i) => i.provider === "apple",
        );
        const appleIdentifier =
          appleIdentity?.id ||
          (appleIdentity?.identity_data as any)?.sub ||
          null;

        const email = user.email?.toLowerCase() || tokenEmail || undefined;

        // Name (first consent only) — mirror native's onboarding-name capture.
        const meta = user.user_metadata ?? {};
        const appleName =
          (meta.full_name as string) ||
          [meta.given_name, meta.family_name].filter(Boolean).join(" ") ||
          "";
        if (appleName) {
          useUserStore.getState().setOnboardingData({ name: appleName });
        }

        // Persist for parity with the native flow (survives uninstall).
        if (appleIdentifier && email) {
          void saveAppleIdentity(appleIdentifier, {
            email,
            name: appleName || null,
          });
        }

        /* ---------- ACCOUNT CHECK ---------- */

        emit("checking-account");

        const isRelayEmail = email?.includes("privaterelay.appleid.com");
        const lookupEmail = email && !isRelayEmail ? email : null;

        const [identifierExists, emailExists] = await Promise.all([
          appleIdentifier
            ? retryOnAuthNetworkError(
                () => authService.doesAppleIdentifierExist(appleIdentifier),
                {
                  label: "doesAppleIdentifierExist",
                  baseDelayMs: RETRY_BASE_DELAY_MS,
                },
              )
            : Promise.resolve(false),
          lookupEmail
            ? retryOnAuthNetworkError(
                () => authService.doesUserExist(lookupEmail),
                {
                  label: "doesUserExist(apple-web)",
                  baseDelayMs: RETRY_BASE_DELAY_MS,
                },
              )
            : Promise.resolve(false),
        ]);

        mark(
          `account-checks (identifierExists=${identifierExists}, emailExists=${emailExists})`,
        );

        throwIfCanceled();

        /* ---------- LOGIN RULES ---------- */

        if (mode === "login") {
          if (!identifierExists) {
            await supabase.auth.signOut();

            throwIfCanceled();

            if (emailExists) {
              let registeredProvider: string | null = null;
              if (lookupEmail) {
                try {
                  registeredProvider = (
                    await authService.getAccountStatus(lookupEmail)
                  ).provider;
                } catch (statusErr) {
                  console.warn(
                    "[useAppleAuthWeb] provider lookup failed:",
                    statusErr,
                  );
                }
              }

              const message = wrongProviderMessage(registeredProvider);
              setError(message);
              Alert.alert("Use Your Original Sign-In", message);
            } else {
              // Brand-new account: the OAuth exchange just created an orphan
              // auth user — remove it so a rejected login leaves nothing behind
              // (never in the emailExists branch above; that row may be real).
              try {
                if (user?.id) {
                  await authService.deleteAuthUser(user.id);
                }
              } catch (cleanupError) {
                console.warn(
                  "[useAppleAuthWeb] failed to delete orphan auth user:",
                  cleanupError,
                );
              }

              setError("Account does not exist. Please sign up first.");
              Alert.alert(
                "Account Not Found",
                "No account is registered with this Apple ID. Please sign up first.",
              );
            }

            useUserStore.getState().resetAuthFlow();
            return;
          }
        }

        /* ---------- SIGNUP RULES ---------- */

        if (mode === "signup") {
          if (identifierExists || emailExists) {
            await supabase.auth.signOut();

            throwIfCanceled();

            setError(
              "An account with this Apple ID already exists. Please sign in instead.",
            );
            Alert.alert(
              "Account Already Exists",
              "This Apple account is already registered. Please sign in instead.",
            );

            useUserStore.getState().resetAuthFlow();
            return;
          }

          // Hard stop: never create a profile without an email.
          if (!email) {
            console.warn(
              "[useAppleAuthWeb] aborting signup: no email available from Apple",
            );

            await supabase.auth.signOut();
            throwIfCanceled();

            // Brand-new orphan auth user (no existing account) — remove it.
            try {
              if (user?.id) await authService.deleteAuthUser(user.id);
            } catch (cleanupError) {
              console.warn(
                "[useAppleAuthWeb] failed to delete orphan auth user (no-email):",
                cleanupError,
              );
            }

            setError(
              "We couldn't get your email from Apple, which is required to create your account. Please sign up with email instead, or remove this app under Settings → Apple ID → Sign in with Apple and try again.",
            );
            Alert.alert(
              "Email Required",
              "We couldn't get your email from Apple. Please sign up with email and password, or remove this app under Settings → Apple ID → Sign in with Apple, then try again.",
            );

            useUserStore.getState().resetAuthFlow();
            return;
          }

          // Without the Apple identifier we can't link the profile correctly.
          if (!appleIdentifier) {
            console.warn(
              "[useAppleAuthWeb] aborting signup: no Apple identifier on session",
            );

            await supabase.auth.signOut();
            throwIfCanceled();

            // Brand-new orphan auth user — remove it.
            try {
              if (user?.id) await authService.deleteAuthUser(user.id);
            } catch (cleanupError) {
              console.warn(
                "[useAppleAuthWeb] failed to delete orphan auth user (no-identifier):",
                cleanupError,
              );
            }

            setError("Could not complete Apple sign-up. Please try again.");
            useUserStore.getState().resetAuthFlow();
            return;
          }

          emit("linking");

          await retryOnAuthNetworkError(
            () =>
              authService.ensureAppleUserProfile({
                userId: user.id,
                email,
                appleIdentifier,
              }),
            {
              label: "ensureAppleUserProfile",
              baseDelayMs: RETRY_BASE_DELAY_MS,
            },
          );

          mark("ensureAppleUserProfile");

          throwIfCanceled();
        }

        /* ---------- METADATA ---------- */

        emit("finalising");

        if (email) {
          void authService
            .backfillProfileEmail(user.id, email)
            .catch((backfillErr) => {
              console.warn(
                "[useAppleAuthWeb] profile email backfill failed:",
                backfillErr,
              );
            });
        }

        /* ---------- SUCCESS ---------- */

        throwIfCanceled();

        console.log(
          `[useAppleAuthWeb] ✅ flow completed in ${Date.now() - startTime}ms (mode=${mode})`,
        );

        completeAuthentication();
      } catch (err: any) {
        if (err instanceof AppleWebCanceledError) {
          try {
            await supabase.auth.signOut();
          } catch {}
          useUserStore.getState().resetAuthFlow();
          return;
        }

        console.error("[useAppleAuthWeb] error:", err);

        try {
          await supabase.auth.signOut();
        } catch (signOutError) {
          console.warn(
            "[useAppleAuthWeb] Failed to clear session after error:",
            signOutError,
          );
        }

        setError(err?.message || "Apple login failed");
        useUserStore.getState().resetAuthFlow();
      } finally {
        if (ceiling) clearTimeout(ceiling);

        console.log(
          `[useAppleAuthWeb][timing] flow ended — total ${Date.now() - startTime}ms`,
        );

        setIsLoading(false);
        useUserStore.getState().setAuthMode(null);
      }
    },
    [],
  );

  return {
    signInWithApple,
    isLoading,
    error,
    isAvailable: Platform.OS === "ios",
  };
}
