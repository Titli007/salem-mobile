import * as AppleAuthentication from "expo-apple-authentication";
import * as Crypto from "expo-crypto";
import { useState, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { Alert, Platform } from "react-native";
import { useUserStore } from "@/stores/userStore";
import { completeAuthentication } from "@/hooks/usePostAuthFlow";
import { authService } from "@/services";
import { retryOnAuthNetworkError } from "@/utils/retryAuthOp";
import {
  decodeAppleIdentityToken,
  getStoredAppleIdentity,
  saveAppleIdentity,
} from "@/utils/appleIdentityStore";
import { wrongProviderMessage } from "@/utils/authProvider";

const SUPABASE_TIMEOUT_MS = 15000;
// Was 3. Failing faster beats hanging: a third sign-in attempt rarely lands,
// and three layered retry loops were compounding into 60s+ cold-start waits.
// If telemetry later shows the third attempt lands >~5% of the time, raise it
// back to 3 with a comment.
const MAX_RETRIES = 2;
// Hard ceiling on the whole post-sheet flow. Past this we reset the auth flow
// and surface a "took too long" error instead of hanging indefinitely.
const HARD_CEILING_MS = 25000;
// Halved from the retryAuthOp default (500) so cold-start backoffs don't
// compound into multi-minute waits.
const RETRY_BASE_DELAY_MS = 250;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(
      () => reject(new Error("Authentication timeout. Please retry.")),
      timeoutMs,
    );
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    // Clear the timer whether the promise resolved or rejected, so we
    // don't leave a pending timeout (and rejection callback) dangling.
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
  }
}

function generateNonce() {
  const bytes = Crypto.getRandomBytes(32);

  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function isRetryableError(error: any) {
  if (!error) return false;

  const msg = error?.message?.toLowerCase() || "";

  return (
    error?.name === "AuthRetryableFetchError" ||
    msg.includes("network") ||
    msg.includes("fetch") ||
    msg.includes("timeout")
  );
}

type AppleAuthMode = "login" | "signup";

export type AppleAuthStage =
  | "verifying"
  | "checking-account"
  | "linking"
  | "finalising";

export interface AppleAuthProgress {
  stage: AppleAuthStage;
}

// Thrown at an await boundary once the hard-ceiling timer has fired, so an
// in-flight network call that resolves *after* the timeout can't navigate the
// user. Caught and swallowed in the catch block (state is already reset).
class AppleAuthCanceledError extends Error {
  constructor() {
    super("__APPLE_AUTH_CANCELED__");
    this.name = "AppleAuthCanceledError";
  }
}

export function useAppleAuth() {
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

      // Per-phase timing so we can see on-device where the flow spends
      // its time. Each mark logs the delta since the previous mark and
      // the running total. Grep device logs for "[useAppleAuth][timing]".
      let lastMark = startTime;
      const mark = (label: string) => {
        const now = Date.now();
        console.log(
          `[useAppleAuth][timing] ${label}: +${now - lastMark}ms (total ${now - startTime}ms)`,
        );
        lastMark = now;
      };

      console.log(`[useAppleAuth] flow started (mode=${mode})`);

      // Cancellation machinery. The hard-ceiling timer is started AFTER the
      // native Apple sheet (see below), flips `canceled`, releases the UI, and
      // resets auth-flow state; session cleanup happens when the flow unwinds
      // into the AppleAuthCanceledError catch path. Every `await` boundary
      // re-checks via throwIfCanceled() so a call that resolves *after* the
      // timer fired can never navigate the user.
      let canceled = false;
      let ceiling: ReturnType<typeof setTimeout> | undefined;

      const throwIfCanceled = () => {
        if (canceled) {
          throw new AppleAuthCanceledError();
        }
      };

      try {
        /* ---------- NONCE ---------- */

        const rawNonce = generateNonce();

        const hashedNonce = await Crypto.digestStringAsync(
          Crypto.CryptoDigestAlgorithm.SHA256,
          rawNonce,
        );

        mark("nonce+sha256");

        /* ---------- APPLE ---------- */

        // Always request email + name, even on login. Apple only
        // delivers them at the FIRST authorization and only for the
        // scopes requested then — so if a brand-new user's first tap is
        // "login" with no scopes, the email is lost forever. Requesting
        // here means the first authorization (whichever flow it is)
        // captures the email; it's a no-op re-prompt for users who have
        // already authorized the app.
        const requestedScopes = [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ];

        const credential = await AppleAuthentication.signInAsync({
          requestedScopes,
          nonce: hashedNonce,
        });

        // Time spent in the native Apple sheet (incl. user interaction
        // / Face ID), so a slow total here usually means the user, not
        // the network.
        mark("apple-native-sheet");

        // Start the hard ceiling ONLY now. The native sheet above is
        // user-driven (Apple ID password, Face ID, even first-time iCloud
        // setup) and on a real device can legitimately take 30–60s+ — that
        // must NOT count as "took too long". The ceiling bounds only the
        // post-sheet network flow, which is the part that actually hung in the
        // original bug. (JS timers are throttled while the app is backgrounded
        // during the sheet anyway, so starting earlier wouldn't measure
        // wall-clock reliably.)
        ceiling = setTimeout(() => {
          canceled = true;

          console.warn(
            `[useAppleAuth] post-sheet flow exceeded ${HARD_CEILING_MS}ms; aborting`,
          );

          setError("Apple Sign-In took too long. Please try again.");

          // Release the UI synchronously as a backstop; session cleanup is
          // owned by the AppleAuthCanceledError catch path.
          useUserStore.getState().resetAuthFlow();

          setIsLoading(false);
        }, HARD_CEILING_MS);

        if (!credential.identityToken) {
          throw new Error("Apple identity token missing");
        }

        const appleIdentifier = credential.user;

        if (!appleIdentifier) {
          throw new Error("Apple identifier missing");
        }

        /* ---------- USER INFO ---------- */

        const { givenName, familyName } = credential.fullName ?? {};

        const appleName = [givenName, familyName].filter(Boolean).join(" ");

        // Apple only returns email/name on the FIRST authorization.
        // Recover the email from (a) the identity-token JWT, whose
        // `email` claim survives later sign-ins, and (b) the Keychain,
        // which survives app uninstalls — keyed by the stable Apple id.
        const tokenClaims = decodeAppleIdentityToken(credential.identityToken);
        const tokenEmail = tokenClaims?.email?.toLowerCase() ?? null;
        const credEmail = credential.email?.toLowerCase() || null;

        // Prefer the email Apple just gave us (credential or identity-token
        // JWT) — both are available synchronously. Only fall back to the
        // Keychain when we have nothing, since that read can be slow or
        // throttled (e.g. iPad slide-over while the Apple sheet is up) and
        // isn't worth blocking the common path for.
        let appleEmail = credEmail || tokenEmail || null;
        let cachedAppleName: string | null = null;
        let emailSource = credEmail ? "credential" : tokenEmail ? "jwt" : "none";

        if (!appleEmail) {
          const cachedIdentity = await getStoredAppleIdentity(appleIdentifier);
          throwIfCanceled();

          if (cachedIdentity?.email) {
            appleEmail = cachedIdentity.email;
            emailSource = "keychain";
          }
          cachedAppleName = cachedIdentity?.name ?? null;
        }

        // Persist whatever we have right now — regardless of whether
        // this account is valid or even completes auth — so a later
        // attempt (e.g. after a rejected login) still has the email
        // Apple will never resend. Fire-and-forget: Keychain latency
        // must never block (or stall) the auth flow.
        void saveAppleIdentity(appleIdentifier, {
          email: appleEmail,
          name: appleName || null,
        });

        mark(
          `identity-recovery (email=${appleEmail ? "yes" : "no"}, source=${emailSource})`,
        );

        const onboardingName = useUserStore.getState().onboardingData.name;

        const resolvedName = appleName || cachedAppleName || onboardingName || "";

        if (appleName) {
          useUserStore.getState().setOnboardingData({
            name: appleName,
          });
        }

        /* ---------- SUPABASE AUTH ---------- */

        emit("verifying");

        let authResult = null;
        let lastError = null;

        for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
          const attemptStart = Date.now();
          try {
            const res = await withTimeout(
              supabase.auth.signInWithIdToken({
                provider: "apple",
                token: credential.identityToken,
                nonce: rawNonce,
              }),
              SUPABASE_TIMEOUT_MS,
            );

            // A late success must not even become the selected authResult if
            // the ceiling already fired while this call was in flight.
            throwIfCanceled();

            if (res.error) throw res.error;

            authResult = res;

            console.log(
              `[useAppleAuth][timing] signInWithIdToken attempt ${attempt} succeeded in ${Date.now() - attemptStart}ms`,
            );

            break;
          } catch (err) {
            // A cancellation is not a retryable sign-in failure — let it
            // propagate straight to the outer catch.
            if (err instanceof AppleAuthCanceledError) {
              throw err;
            }

            lastError = err;

            console.warn(
              `[useAppleAuth][timing] signInWithIdToken attempt ${attempt}/${MAX_RETRIES} failed in ${Date.now() - attemptStart}ms (retryable=${isRetryableError(err)})`,
              err,
            );

            // The request may have reached Supabase and established the session
            // even though the RESPONSE was lost — common right after a long,
            // backgrounded native sheet (a SIGNED_IN event fires but our fetch
            // reports "Network request failed"). If a session now exists, adopt
            // it instead of burning another full ~10s+ retry.
            try {
              const { data: sessionData } = await supabase.auth.getSession();
              if (sessionData.session?.user) {
                authResult = {
                  data: {
                    user: sessionData.session.user,
                    session: sessionData.session,
                  },
                  error: null,
                };
                console.log(
                  `[useAppleAuth][timing] adopted existing session after failed attempt ${attempt} (response was lost, sign-in actually succeeded); skipping retry`,
                );
                break;
              }
            } catch {
              /* no session to adopt — fall through to normal retry */
            }

            if (!isRetryableError(err) || attempt === MAX_RETRIES) {
              break;
            }

            await sleep(attempt * 600);

            throwIfCanceled();
          }
        }

        if (!authResult) {
          throw lastError || new Error("Apple auth failed");
        }

        mark("supabase-signInWithIdToken");

        /* ---------- USER ---------- */

        throwIfCanceled();

        // signInWithIdToken already returns the authenticated user —
        // the previous extra getUser() round-trip was pure overhead on
        // the critical path.
        const user = authResult.data.user;

        if (!user?.id) {
          throw new Error("User not found after auth");
        }

        let email = appleEmail || user.email?.toLowerCase() || undefined;

        // If Supabase surfaced an email we didn't already have, cache
        // it too so future sign-ins on a fresh install recover it.
        if (user.email && !appleEmail) {
          void saveAppleIdentity(appleIdentifier, {
            email: user.email.toLowerCase(),
            name: null,
          });
        }

        /* ---------- RELAY EMAIL ---------- */

        const isRelayEmail = email?.includes("privaterelay.appleid.com");

        /* ---------- ACCOUNT CHECK ---------- */

        emit("checking-account");

        // The two existence checks are independent reads — run them
        // concurrently to save a full network round-trip. Each still
        // gets its own cold-start retry, now with the halved backoff.
        const lookupEmail = email && !isRelayEmail ? email : null;

        const [identifierExists, emailExists] = await Promise.all([
          retryOnAuthNetworkError(
            () => authService.doesAppleIdentifierExist(appleIdentifier),
            {
              label: "doesAppleIdentifierExist",
              baseDelayMs: RETRY_BASE_DELAY_MS,
            },
          ),
          lookupEmail
            ? retryOnAuthNetworkError(
                () => authService.doesUserExist(lookupEmail),
                {
                  label: "doesUserExist(apple)",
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
          // Strict single-provider login: an Apple login is only
          // valid when THIS Apple ID is already registered. We never
          // link Apple onto an account created with another method —
          // that's what produced multi-provider accounts before.
          if (!identifierExists) {
            await supabase.auth.signOut();

            throwIfCanceled();

            if (emailExists) {
              // The email belongs to a non-Apple account. Look up
              // which provider so we can point the user to it.
              let registeredProvider: string | null = null;

              if (lookupEmail) {
                try {
                  registeredProvider = (
                    await authService.getAccountStatus(lookupEmail)
                  ).provider;
                } catch (statusErr) {
                  console.warn(
                    "[useAppleAuth] provider lookup failed:",
                    statusErr,
                  );
                }
              }

              const message = wrongProviderMessage(registeredProvider);

              setError(message);

              Alert.alert("Use Your Original Sign-In", message);
            } else {
              // Brand-new Apple ID with no existing account: signInWithIdToken
              // just created an orphan auth user. Delete it so a rejected login
              // never leaves an account behind in Supabase (mirrors Google).
              // Only safe here — in the emailExists branch above the row may be
              // a real, linked account, so we never delete there.
              try {
                if (user?.id) {
                  await authService.deleteAuthUser(user.id);
                  console.log(
                    "[useAppleAuth] deleted orphan auth user after account-not-found login",
                  );
                }
              } catch (cleanupError) {
                console.warn(
                  "[useAppleAuth] failed to delete orphan auth user:",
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

          // identifierExists === true → genuine Apple account; allow.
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
          // `email` here is already resolved from credential → JWT →
          // Keychain (and a relay address counts as a valid email), so
          // a miss means Apple gave us nothing usable. Abort cleanly
          // instead of inserting a blank-email account.
          if (!email) {
            console.warn(
              "[useAppleAuth] aborting signup: no email available from Apple",
            );

            await supabase.auth.signOut();

            throwIfCanceled();

            // Brand new (identifierExists & emailExists were both false above),
            // so this is an orphan auth user we just created — remove it.
            try {
              if (user?.id) {
                await authService.deleteAuthUser(user.id);
              }
            } catch (cleanupError) {
              console.warn(
                "[useAppleAuth] failed to delete orphan auth user (no-email signup):",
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

        // Backfill a previously-blank profile email. Covers existing
        // Apple users whose email Apple never resent — we now recover
        // it from the JWT/Keychain. Backgrounded; only writes if blank.
        if (email) {
          void authService
            .backfillProfileEmail(user.id, email)
            .catch((backfillErr) => {
              console.warn(
                "[useAppleAuth] profile email backfill failed:",
                backfillErr,
              );
            });
        }

        // Backgrounded: persisting the display name doesn't need to
        // block navigation. Fire-and-forget and let it settle.
        if (resolvedName && !user.user_metadata?.name) {
          void supabase.auth
            .updateUser({
              data: {
                name: resolvedName,
              },
            })
            .catch((metaErr) => {
              console.warn(
                "[useAppleAuth] background metadata update failed:",
                metaErr,
              );
            });
        }

        /* ---------- SUCCESS ---------- */

        throwIfCanceled();

        mark(`finalising (mode=${mode})`);

        console.log(
          `[useAppleAuth] ✅ flow completed in ${Date.now() - startTime}ms (mode=${mode})`,
        );

        completeAuthentication();

        return authResult.data;
      } catch (err: any) {
        // Ceiling timer already reset state and set the user-facing
        // error; stop here without overwriting it or navigating.
        if (err instanceof AppleAuthCanceledError) {
          // The ceiling already reset UI state. signInWithIdToken may
          // have established a session *after* the ceiling fired
          // (slow network) — clear that zombie session so it can't
          // drive navigation, then ensure flow state is reset.
          try {
            await supabase.auth.signOut();
          } catch {}

          useUserStore.getState().resetAuthFlow();

          return;
        }

        // expo-apple-authentication surfaces a user cancel with a
        // dedicated code. Match on code only — broad message matching
        // ("canceled") could silently swallow genuine errors.
        const isCanceled =
          err?.code === "ERR_CANCELED" || err?.code === "ERR_REQUEST_CANCELED";

        if (isCanceled) {
          useUserStore.getState().resetAuthFlow();
        } else {
          console.error("Apple auth error:", err);

          try {
            await supabase.auth.signOut();
          } catch (signOutError) {
            console.warn(
              "[useAppleAuth] Failed to clear Supabase session after Apple auth error:",
              signOutError,
            );
          }

          setError(err?.message || "Apple login failed");

          useUserStore.getState().resetAuthFlow();
        }
      } finally {
        if (ceiling) clearTimeout(ceiling);

        // Total wall-clock for the whole flow on EVERY exit path
        // (success, rejection, error, or timeout) — the single number
        // to watch on a real device.
        console.log(
          `[useAppleAuth][timing] flow ended — total ${Date.now() - startTime}ms`,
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
