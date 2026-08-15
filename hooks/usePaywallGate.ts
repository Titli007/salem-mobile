import { useCallback } from "react";
import { useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSubscription } from "./useSubscription";
import { useSubscriptionCheck } from "./useSubscriptionCheck";

const LAST_PAYWALL_SHOWN_KEY = "last_paywall_shown_ts";
const PASSIVE_SHOW_THROTTLE_MS = 24 * 60 * 60 * 1000; // 24 hours

export function usePaywallGate() {
    const router = useRouter();
    const { checkSubscription } = useSubscriptionCheck();
    const { hasActiveSubscription, isLoading } = useSubscription();

    const showPaywall = useCallback(() => {
        router.push("/(paywall)/renew");
    }, [router]);

    /**
     * Gate an action behind a subscription check.
     *
     * @param action The action to perform if subscribed
     * @param type "active" (user triggered) or "passive" (system check)
     */
    const gate = useCallback(
        async (
            action?: () => void,
            type: "active" | "passive" = "active"
        ) => {
            // If still loading, maybe block or allow?
            // Safer to block sensitive actions, but annoying if slow.
            // For now, if loading, we proceed optimistically OR return early.
            // Let's return early if loading to prevent flash of paywall.
            if (isLoading) return;

            if (type === "active") {
                // Use robust check for active actions (e.g. clicking Share)
                const isValid = await checkSubscription();
                if (isValid) {
                    action?.();
                }
                // checkSubscription handles redirect if invalid
                return;
            }

            // Passive check (e.g. expiry, app open)
            // Still uses simple state check to avoid API hammer on every mount
            if (hasActiveSubscription) {
                action?.();
                return;
            }

            // User is NOT subscribed (Passive)
            try {
                const lastShownStr = await AsyncStorage.getItem(LAST_PAYWALL_SHOWN_KEY);
                const lastShown = lastShownStr ? parseInt(lastShownStr, 10) : 0;
                const now = Date.now();

                if (now - lastShown > PASSIVE_SHOW_THROTTLE_MS) {
                    // showPaywall();
                    // await AsyncStorage.setItem(LAST_PAYWALL_SHOWN_KEY, now.toString());
                }
            } catch (error) {
                console.error("[usePaywallGate] Error checking/setting storage:", error);
            }
        },
        [hasActiveSubscription, isLoading, showPaywall, checkSubscription]
    );

    return {
        gate,
        isLoading,
        hasActiveSubscription,
    };
}
