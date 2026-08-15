import { useEffect, useRef } from "react";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { AppState } from "@/lib/appState";
import { queryClient } from "@/lib/queryClient";
import { LOCK_BOOST_STATUS_KEY } from "@/hooks/useLockBoostStatus";
import { useUserStore } from "@/stores/userStore";

const parseReferrerParams = (referrer?: string): Record<string, string> => {
    if (!referrer) return {};

    try {
        const queryString = referrer.includes("?")
            ? referrer.slice(referrer.indexOf("?") + 1)
            : referrer;
        const parsed = new URLSearchParams(queryString);
        const entries = Object.fromEntries(parsed.entries());
        return entries;
    } catch (error) {
        console.warn("[useNotificationNavigation] Failed to parse referrer:", error);
        return {};
    }
};

const safeDecode = (value?: unknown): string | undefined => {
    if (typeof value !== "string" || !value) return undefined;
    const normalized = value.replace(/\+/g, " ");

    try {
        return decodeURIComponent(normalized);
    } catch {
        return normalized;
    }
};

export function useNotificationNavigation(appState: AppState, isNavigationReady: boolean) {
    const router = useRouter();
    const hasHandledInitialRef = useRef(false);
    const { user } = useUserStore();
    const setFinalDestination = useUserStore((s) => s.setFinalDestination);

    const refreshLockBoostStatus = async () => {
        if (!user?.id) return;

        try {
            await queryClient.invalidateQueries({
                queryKey: [...LOCK_BOOST_STATUS_KEY, user.id],
            });
            console.log(
                `[useNotificationNavigation] Invalidated lock boost status after notification for user ${user.id}`,
            );
        } catch (error) {
            console.warn(
                `[useNotificationNavigation] Failed to invalidate lock boost status after notification for user ${user.id}`,
                error,
            );
        }
    };

    useEffect(() => {
        if (!isNavigationReady || appState === "LOADING") return;

        // 1. Handle notification responses (when user taps on notification while app is running)
        const responseSubscription = Notifications.addNotificationResponseReceivedListener(
            (response) => {
                const data = response.notification.request.content.data;
                console.log("[useNotificationNavigation] Notification tapped:", data);
                handleNotificationData(data, true);
            }
        );

        // 2. Handle notifications received while app is in foreground
        const notificationSubscription = Notifications.addNotificationReceivedListener(
            (notification) => {
                const data = notification.request.content.data;
                console.log("[useNotificationNavigation] Notification received in foreground:", data);
                handleNotificationData(data, false);
            }
        );

        // 3. Handle initial notification (when app is opened via notification from a cold start)
        if (!hasHandledInitialRef.current) {
            Notifications.getLastNotificationResponseAsync().then((response) => {
                if (response) {
                    const data = response.notification.request.content.data;
                    console.log("[useNotificationNavigation] Cold start notification:", data);
                    handleNotificationData(data, true);
                }
                hasHandledInitialRef.current = true;
            });
        }

        return () => {
            responseSubscription.remove();
            notificationSubscription.remove();
        };
    }, [isNavigationReady, appState]);

    const handleNotificationData = (data: any, isTap: boolean) => {
        if (!data) return;

        // Open tracking: attribute this tap to the originating send. The backend
        // threads `logId` into the push payload (notification_log row id); we
        // report the open so delivered-vs-opened reporting works. Fire-and-forget
        // — never blocks navigation, and is a no-op for older pushes with no logId.
        if (isTap && data.logId) {
            import("@/lib/supabase").then(({ supabase }) => {
                supabase.functions
                    .invoke("notification-opened", { body: { logId: data.logId } })
                    .then(({ error }) => {
                        if (error) {
                            console.warn("[useNotificationNavigation] Failed to record notification open:", error);
                        }
                    })
                    .catch((error) => {
                        console.warn("[useNotificationNavigation] notification-opened invoke threw:", error);
                    });
            });
        }

        // AppsFlyer fallback: parse referrer payload when deep link callback is not fired
        const marketReferrerParams = parseReferrerParams(data.market_referrer);
        const androidIntentReferrerParams = parseReferrerParams(data["android.intent.extra.REFERRER"]);
        const referrerParams = {
            ...androidIntentReferrerParams,
            ...marketReferrerParams,
        };
        const sparkId = data.spark_id || referrerParams.spark_id || referrerParams.deep_link_sub1;
        const sparkText = safeDecode(data.spark_text || referrerParams.spark_text || referrerParams.deep_link_sub2);
        const sharerId = data.sharer_id || referrerParams.sharer_id || referrerParams.deep_link_sub3;

        if (sparkId && isTap) {
            console.log(
                "[useNotificationNavigation] AppsFlyer referrer deep link detected; opening spark view",
                {
                    appState,
                    sparkId,
                    hasSparkText: Boolean(sparkText),
                    sharerId,
                },
            );

            setFinalDestination("/(screens)/spark/view");
            router.replace({
                pathname: "/(screens)/spark/view",
                params: {
                    sparkId,
                    ...(sparkText ? { sparkText } : {}),
                    ...(sharerId ? { sharerId } : {}),
                },
            } as any);

            setTimeout(() => {
                setFinalDestination(null);
            }, 2000);

            return;
        }

        // We only redirect if the user is fully onboarded and has a subscription
        // If they aren't, the AppStateProvider will redirect them back to where they belong anyway.
        if (appState !== "AUTHENTICATED" && appState !== "NEEDS_SUBSCRIPTION") {
            console.log(
                `[useNotificationNavigation] User in state ${appState}, delaying navigation until AUTHENTICATED or NEEDS_SUBSCRIPTION. Path attempted: ${JSON.stringify(data)}`,
            );
            return;
        }

        console.log(`[useNotificationNavigation] Processing notification data:`, data);

        // Path v0.1 push notifications (spec §12). All carry `path_id`,
        // and day-delivery / completion notifications include a
        // `reflection_id` we can deep-link straight into.
        if (
          data.type === "path_day_delivered" ||
          data.type === "path_completed" ||
          data.type === "path_inactivity_nudge"
        ) {
            console.log(
                `[useNotificationNavigation] Path notification: type=${data.type}, path_id=${data.path_id}, day=${data.day}, reflection_id=${data.reflection_id}`,
            );

            // Refresh share-side status too in case a paired share is also active.
            void refreshLockBoostStatus();

            if (!isTap) return;

            const reflectionId =
                data.reflection_id ?? data.reflectionId ?? null;

            // Path-day deliveries deep-link to reflection detail; completion
            // and inactivity nudges drop the user on the Reflections list so
            // they can see the bundle.
            if (data.type === "path_day_delivered" && reflectionId) {
                router.push({
                    pathname: "/(screens)/reflection/[id]",
                    params: { id: reflectionId },
                });
                return;
            }

            router.push("/(main)/reflection" as any);
            return;
        }

        if (data.type === "reflection_ready" && data.reflectionId) {
            console.log(
                `[useNotificationNavigation] Reflection ready notification: ${data.reflectionId}, generationType: ${data.generationType}`,
            );

            void refreshLockBoostStatus();

            if (isTap) {
                console.log(`[useNotificationNavigation] Navigating to reflection: ${data.reflectionId}`);
                router.push({
                    pathname: "/(screens)/reflection/[id]",
                    params: { id: data.reflectionId },
                });
            }
            return;
        }

        if (data.type === "group_recurring") {
            if (data.recurrenceType === "once" && data.reflectionId) {
                console.log(
                    `[useNotificationNavigation] Auto-deactivating 'once' reminder for reflection: ${data.reflectionId}`,
                );
                import("@/lib/supabase").then(({ supabase }) => {
                    supabase
                        .from("practice_group_reminders")
                        .update({
                            is_active: false,
                            status: "inactive",
                            recurrence_type: "none",
                            recurrence_details: {},
                        })
                        .eq("reflection_id", data.reflectionId)
                        .eq("recurrence_type", "none")
                        .then(({ error }) => {
                            if (error) {
                                console.error(
                                    "[useNotificationNavigation] Failed to auto-deactivate 'once' reminder:",
                                    error,
                                );
                            }
                        });
                });
            }

            if (isTap) {
                const practiceId = `${data.reflectionId}-0`;
                console.log(`[useNotificationNavigation] DEEP LINK: Navigating to practice screen: /(screens)/practice/${practiceId}`);

                // Use router.push with object for reliability
                router.push({
                    pathname: "/(screens)/practice/[id]",
                    params: { id: practiceId },
                } as any);
            }
            return;
        }
    };
}
