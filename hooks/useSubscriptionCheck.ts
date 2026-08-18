import { useCallback } from "react";
import { useSubscriptionStore } from "@/stores/subscriptionStore";
import { subscriptionService } from "@/services/subscriptionService";

export function useSubscriptionCheck() {
    const setBackendStatus = useSubscriptionStore((s) => s.setBackendStatus);

    /**
     * Verifies subscription against the backend on every call. Previously we
     * short-circuited on the local `hasActiveSubscription` cache, which let
     * expired users through whenever the realtime channel missed an update
     * (e.g. before `subscriptions` was added to `supabase_realtime`, or while
     * the app was backgrounded during a RevenueCat webhook). For user-initiated
     * actions like "Share" the 200-500 ms round-trip is acceptable and avoids
     * a hard-to-reproduce stale-state bug.
     */
    /**
     * Like {@link checkSubscription} but distinguishes a definitive
     * "not subscribed" from "couldn't reach the backend".
     *
     * `getBackendSubscriptionStatus()` returns `null` only when the edge
     * function call AND the RevenueCat fallback both failed (transport /
     * offline) — a genuinely expired user gets a real response with
     * `isValid: false`. Callers gating a user action should NOT punish a dead
     * connection as "not subscribed" (false renew prompt + blocked action), so
     * 'unknown' is surfaced separately.
     */
    const checkSubscriptionDetailed = useCallback(
        async (): Promise<"valid" | "invalid" | "unknown"> => {
            const state = useSubscriptionStore.getState();
            if (state.backendStatus?.isValid === true && state.isBackdoorActive === true) {
                return "valid";
            }
            try {
                const status = await subscriptionService.getBackendSubscriptionStatus();
                // Push the fresh row into the store regardless of validity so
                // every subscriber (banner, home center card, paywall gates)
                // sees the truth — not just this caller's local return value.
                setBackendStatus(status);
                if (status === null) return "unknown";
                return status.isValid === true ? "valid" : "invalid";
            } catch (e) {
                console.error("Subscription check failed:", e);
                return "unknown";
            }
        },
        [setBackendStatus],
    );

    const checkSubscription = useCallback(async () => {
        return (await checkSubscriptionDetailed()) === "valid";
    }, [checkSubscriptionDetailed]);

    return { checkSubscription, checkSubscriptionDetailed };
}
