import { AppState } from "react-native";
import * as SystemUI from "expo-system-ui";
import { activateKeepAwake, deactivateKeepAwake } from "expo-keep-awake";

export const isAppActive = () => AppState.currentState === "active";

export async function safeSetBackground(color: string | null) {
  if (!isAppActive()) return;
  try {
    await SystemUI.setBackgroundColorAsync(color as any);
  } catch (e) {
    console.warn("[safeNative] setBackgroundColorAsync failed:", e);
  }
}

export function safeActivateKeepAwake() {
  if (!isAppActive()) return Promise.resolve();
  try {
    // Return the promise but don't throw - silently catch any errors
    return activateKeepAwake().catch((e) => {
      console.debug("[safeNative] activateKeepAwake silently failed:", e);
      // Silently fail - keep-awake is not critical for app function
      return undefined;
    });
  } catch (e) {
    console.debug("[safeNative] activateKeepAwake sync failed:", e);
    return Promise.resolve();
  }
}

export function safeDeactivateKeepAwake() {
  try {
    return deactivateKeepAwake().catch((e) => {
      console.debug("[safeNative] deactivateKeepAwake silently failed:", e);
      return undefined;
    });
  } catch (e) {
    console.debug("[safeNative] deactivateKeepAwake sync failed:", e);
    return Promise.resolve();
  }
}

export default {
  isAppActive,
  safeSetBackground,
  safeActivateKeepAwake,
  safeDeactivateKeepAwake,
};
