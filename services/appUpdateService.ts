import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Application from "expo-application";
import * as ExpoInAppUpdates from "expo-in-app-updates";
import { Alert, Platform } from "react-native";
import { BRAND } from '@/constants/brand';

const LAST_PROMPTED_STORE_VERSION_KEY = "@neshama_last_prompted_store_version";

let hasCheckedOnStartup = false;

function getIosAppStoreId(): string | undefined {
  const infoPlist = Constants.expoConfig?.ios?.infoPlist as
    | Record<string, unknown>
    | undefined;

  const appStoreId = infoPlist?.AppStoreID;
  if (typeof appStoreId === "string" && appStoreId.trim().length > 0) {
    return appStoreId;
  }

  return undefined;
}

/**
 * Compares two semver-style version strings.
 * Returns true if the store version is strictly higher than the current version.
 */
function isVersionStrictlyNewer(current: string, store: string): boolean {
  const cParts = current.split(".").map((n) => parseInt(n, 10) || 0);
  const sParts = store.split(".").map((n) => parseInt(n, 10) || 0);

  for (let i = 0; i < Math.max(cParts.length, sParts.length); i++) {
    const c = cParts[i] || 0;
    const s = sParts[i] || 0;
    if (s > c) return true;
    if (s < c) return false;
  }
  return false;
}

async function wasPromptedForStoreVersion(storeVersion?: string | number) {
  if (storeVersion === undefined || storeVersion === null) {
    return false;
  }

  try {
    const lastPromptedVersion = await AsyncStorage.getItem(
      LAST_PROMPTED_STORE_VERSION_KEY,
    );
    return lastPromptedVersion === String(storeVersion);
  } catch (error) {
    console.error("[appUpdateService] Failed reading prompted version:", error);
    return false;
  }
}

async function savePromptedStoreVersion(storeVersion?: string | number) {
  if (storeVersion === undefined || storeVersion === null) {
    return;
  }

  try {
    await AsyncStorage.setItem(
      LAST_PROMPTED_STORE_VERSION_KEY,
      String(storeVersion),
    );
  } catch (error) {
    console.error("[appUpdateService] Failed saving prompted version:", error);
  }
}

export const appUpdateService = {
  async checkOnAppStart() {
    if (hasCheckedOnStartup || __DEV__ || Platform.OS === "web") {
      return;
    }

    hasCheckedOnStartup = true;

    if (Platform.OS === "ios" && !getIosAppStoreId()) {
      console.warn(
        "[appUpdateService] iOS update checks require ios.infoPlist.AppStoreID in app.json.",
      );
      return;
    }

    try {
      const result = await ExpoInAppUpdates.checkForUpdate();

      if (!result.updateAvailable) {
        return;
      }

      if (Platform.OS === "android") {
        // Best-effort: prefer an immediate (full-screen) update, fall back to
        // a flexible update if Play doesn't allow immediate for this release.
        //
        // We deliberately do NOT force-close the app on cancel:
        // expo-in-app-updates@0.9.0 exposes no update-status listener (the
        // previous "mandatory" retry/exit path relied on a non-existent
        // addUpdateListener API and was dead code), and Play already
        // auto-resumes an interrupted IMMEDIATE update on the next launch —
        // so a launch-time start is sufficient and self-healing.
        if (result.immediateAllowed === true) {
          await ExpoInAppUpdates.startUpdate(true);
        } else if (result.flexibleAllowed === true) {
          await ExpoInAppUpdates.startUpdate(false);
        } else {
          console.warn(
            "[appUpdateService] Update available but neither immediate nor flexible update is allowed by Play for this release.",
          );
        }
        return;
      }

      // iOS specific: Add a secondary verification to ensure the store version is strictly newer
      // than the current native version. This prevents phantom prompts when the App Store returns
      // the same version as "newer" due to region or caching issues in the iTunes lookup.
      if (Platform.OS === "ios") {
        const currentVersion =
          Application.nativeApplicationVersion || Constants.expoConfig?.version;

        if (!currentVersion || !result.storeVersion) {
          console.warn("[appUpdateService] iOS: Unable to determine local or store version, skipping prompt.");
          return;
        }

        if (currentVersion === String(result.storeVersion)) {
          console.log("[appUpdateService] Same version detected. Skipping update.");
          return;
        }

        // --- HARDCODE FIX FOR NESTED VERSION HISTORY ANOMALY ---
        // The App Store is physically reporting "1.01" for a previous build, and may
        // report "1.02" or similar if the App Store Connect dashboard isn't corrected.
        // Mathematically, SemVer and numeric comparators extract this as: [1, 1], [1, 2]
        // Which is strictly > [1, 0, x] ("1.0.x").
        if (/^1\.0[1-9]$/.test(String(result.storeVersion)) && currentVersion.startsWith("1.0.")) {
          console.log(`[appUpdateService] Ignoring historical version anomaly '${result.storeVersion}'. Skipping update.`);
          return;
        }

        const isHigher = isVersionStrictlyNewer(
          currentVersion,
          String(result.storeVersion),
        );

        if (!isHigher) {
          console.log(
            `[appUpdateService] iOS: App Store reports version ${result.storeVersion} but local is ${currentVersion}. Skipping prompt.`
          );
          return;
        }
      }

      if (await wasPromptedForStoreVersion(result.storeVersion)) {
        return;
      }

      Alert.alert(
        "Update available",
        `A newer version of ${BRAND.name} is available. Update now for the latest improvements.`,
        [
          {
            text: "Later",
            style: "cancel",
            onPress: async () => {
              await savePromptedStoreVersion(result.storeVersion);
            },
          },
          {
            text: "Update",
            onPress: async () => {
              try {
                await ExpoInAppUpdates.startUpdate();
                await savePromptedStoreVersion(result.storeVersion);
              } catch (error) {
                console.error("[appUpdateService] iOS update start failed:", error);
              }
            },
          },
        ],
      );
    } catch (error) {
      // Update-check failures are not actionable from the app side:
      //   - Android ERROR_APP_NOT_OWNED (-10): app installed outside Play
      //     (sideload, internal distribution, test build) — by design.
      //   - Play Services unavailable / out of date / signed-out user.
      //   - Network blip — check runs again next launch.
      // None of these warrant a Sentry event. console.warn is a noop in prod.
      console.warn("[appUpdateService] Update check failed:", error);
    }
  },
};

