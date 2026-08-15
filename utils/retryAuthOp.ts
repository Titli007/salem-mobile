/**
 * Wraps a Supabase auth (or auth-adjacent) network call in retry-on-network-error
 * logic with linear backoff. Used by the email / Google / Apple signup flows
 * because cold-start network calls intermittently fail with "Network request
 * failed" / "Failed to fetch" / "AuthRetryableFetchError" on the very first
 * attempt, and the user-facing toast was hiding what was really a transient
 * connectivity blip.
 *
 * Non-network errors (invalid credentials, user-already-exists, etc.) bubble
 * up immediately so the caller can show their normal copy.
 */

export const isAuthNetworkError = (err: unknown): boolean => {
  if (!err) return false;
  const anyErr = err as { name?: string; message?: string; status?: number };
  if (anyErr.name === "AuthRetryableFetchError") return true;
  if (anyErr.status === 0) return true; // RN reports network failure as 0
  const message = anyErr.message?.toLowerCase() ?? "";
  return (
    message.includes("network request failed") ||
    message.includes("failed to fetch") ||
    message.includes("network error") ||
    message.includes("network") ||
    message.includes("timeout") ||
    message.includes("timed out") ||
    message.includes("offline")
  );
};

interface RetryOptions {
  /** Max attempts including the first one. Defaults to 3. */
  attempts?: number;
  /** Base delay between retries in ms (multiplied by attempt index). Defaults to 500. */
  baseDelayMs?: number;
  /** Tag for log lines, e.g. "signUp", "signInWithIdToken". */
  label?: string;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function retryOnAuthNetworkError<T>(
  op: () => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const { attempts = 3, baseDelayMs = 500, label = "auth-op" } = options;
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const result = await op();
      // Supabase auth methods (signUp, signInWithPassword,
      // signInWithOAuth, signInWithIdToken, setSession) DO NOT throw on
      // transient network errors — they resolve with `{ data, error }`
      // where `error` is an AuthRetryableFetchError. Detect that shape
      // and re-throw into the retry loop so cold-start network blips
      // actually get retried instead of bubbling straight to the caller.
      const errorOnResult = (result as { error?: unknown } | null | undefined)?.error;
      if (errorOnResult && isAuthNetworkError(errorOnResult)) {
        throw errorOnResult;
      }
      return result;
    } catch (err) {
      lastError = err;
      if (!isAuthNetworkError(err) || attempt === attempts) {
        throw err;
      }
      const delay = baseDelayMs * attempt;
      console.warn(
        `[retryAuthOp:${label}] attempt ${attempt}/${attempts} hit network error; retrying in ${delay}ms`,
        err,
      );
      await sleep(delay);
    }
  }
  // Unreachable; the throw inside the loop covers exhaustion.
  throw lastError;
}
