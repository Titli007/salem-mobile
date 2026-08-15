import * as Updates from "expo-updates";
import { router } from "expo-router";

/**
 * Safely reloads the application.
 * In production/preview (EAS builds), it uses Updates.reloadAsync() for a hard restart.
 * In development mode, it resets the navigation and clears state manually since
 * Updates.reloadAsync() is not available.
 */
export async function safeReloadApp(reason?: string) {
    expo.reloadAppAsync(reason || "")
    // console.log(`[Reload] Requested reload. Reason: ${reason || "none"}`);

    // if (__DEV__) {
    //     console.log("[Reload] Development mode detected. Performing a soft reset.");
    //     // In dev, usually we just want to reset the navigation state
    //     // and go back to the root dispatch screen.
    //     if (router.canGoBack()) {
    //         router.dismissAll();
    //     }
    //     router.replace("/");
    //     return;
    // }

    // try {
    //     console.log("[Reload] Production mode detected. Using Updates.reloadAsync()");
    //     await Updates.reloadAsync();
    // } catch (error) {
    //     console.error("[Reload] Failed to reload app:", error);
    //     // Ultimate fallback: navigate to root
    //     router.replace("/");
    // }
}
