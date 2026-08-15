import { useEffect, useRef } from "react";
import { Alert } from "react-native";
import * as Updates from "expo-updates";

import { BRAND } from "@/constants/brand";

/**
 * Over-the-air (expo-updates / EAS Update) restart nudge.
 *
 * app.json sets `updates.checkAutomatically = "ON_LOAD"` with
 * `fallbackToCacheTimeout = 0`: a new JS bundle is downloaded silently in the
 * background on launch and only applied on the NEXT cold start. Users who keep
 * the app warm for days never pick up the fix.
 *
 * `useUpdates()` reactively reports `isUpdatePending = true` once an update
 * has been fully downloaded and is staged for the next reload — whether it was
 * fetched by the automatic ON_LOAD mechanism or anything else. When that
 * happens we surface a friendly custom alert (Alert.alert is globally routed
 * to customAlertService) offering an immediate restart to apply it.
 *
 * Renders nothing. Distinct from `appUpdateService`, which handles native
 * App Store / Play Store binary updates; this is purely the JS OTA layer.
 */
export function OtaUpdatePrompt() {
  const { isUpdatePending } = Updates.useUpdates();
  const hasPrompted = useRef(false);

  useEffect(() => {
    if (__DEV__ || !isUpdatePending || hasPrompted.current) {
      return;
    }
    hasPrompted.current = true;

    Alert.alert(
      "Update ready",
      `A new version of ${BRAND.name} has been downloaded. Restart now to apply it.`,
      [
        { text: "Later", style: "cancel" },
        {
          text: "Restart now",
          onPress: () => {
            Updates.reloadAsync().catch((error) => {
              console.warn("[OtaUpdatePrompt] reloadAsync failed:", error);
            });
          },
        },
      ],
    );
  }, [isUpdatePending]);

  return null;
}
