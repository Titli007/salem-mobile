/**
 * Helpers for enforcing "one account, one sign-in method".
 *
 * Each account is bound to the single provider it was created with
 * (`email` | `google` | `apple`). Logging in with any other method is
 * rejected so we never accumulate multiple linked providers on one identity,
 * which is hard to reconcile in admin analytics.
 *
 * Source of truth is `auth.users.raw_app_meta_data->>'provider'`, surfaced to
 * the client by the `get_account_status` RPC (see the migration).
 */

export type AuthProvider = "email" | "google" | "apple" | (string & {});

/** Human-readable label for a provider, used in user-facing copy. */
export function providerLabel(provider: string | null | undefined): string {
    switch (provider) {
        case "email":
            return "email and password";
        case "google":
            return "Google";
        case "apple":
            return "Apple";
        default:
            return "a different sign-in method";
    }
}

/**
 * Whether a login attempt with `attempted` is allowed for an account whose
 * registered provider is `registered`. Unknown/missing registered provider is
 * treated as allowed (fail-open) so a lookup hiccup never locks a real user out.
 */
export function isProviderAllowed(
    registered: string | null | undefined,
    attempted: AuthProvider,
): boolean {
    if (!registered) return true;
    return registered === attempted;
}

/** Standard rejection copy when the wrong method is used. */
export function wrongProviderMessage(
    registered: string | null | undefined,
): string {
    return `This account uses ${providerLabel(
        registered,
    )} to sign in. Please continue with ${providerLabel(registered)}.`;
}
