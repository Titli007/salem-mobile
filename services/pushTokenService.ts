/**
 * Push Token Service
 *
 * Simple, session-based push token management.
 * Call register() immediately after login or signup.
 * Completely disconnected from onboarding state.
 */

import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { supabase } from "@/lib/supabase";

const PUSH_TOKEN_KEY = "@neshama_push_token";

export const pushTokenService = {
  /**
   * Register for push notifications and save token
   * Call this immediately after login or signup
   *
   * @param userId - The authenticated user's ID
   * @returns The push token or null if registration failed
   */
  async register(userId: string): Promise<string | null> {
    console.log("[PushTokenService] register() called for user:", userId);

    // Only works on physical devices
    if (!Device.isDevice) {
      console.log("[PushTokenService] Skipping - not a physical device");
      return null;
    }

    try {
      // 1. Request permissions
      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;

      if (existingStatus !== "granted") {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }

      if (finalStatus !== "granted") {
        console.log("[PushTokenService] Permission denied");
        return null;
      }

      // 2. Set up Android channel
      if (Platform.OS === "android") {
        await Notifications.setNotificationChannelAsync("default", {
          name: "Default",
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: "#F5D5C8",
        });
      }

      // 3. Get Expo push token
      const projectId = Constants.expoConfig?.extra?.eas?.projectId;
      console.log("[PushTokenService] Project ID:", projectId);

      const tokenResponse = await Notifications.getExpoPushTokenAsync({
        projectId,
      });
      const token = tokenResponse.data;
      console.log("[PushTokenService] Got token:", token);

      // 4. Save to AsyncStorage (local)
      await AsyncStorage.setItem(PUSH_TOKEN_KEY, token);
      console.log("[PushTokenService] Saved to AsyncStorage");

      // 5. Save to Supabase (server)
      const { error } = await supabase
        .from("users")
        .update({ push_token: token })
        .eq("id", userId);

      if (error) {
        console.error("[PushTokenService] Supabase update error:", error);
        // Still return token - local save succeeded
      } else {
        console.log("[PushTokenService] Saved to Supabase");
      }

      return token;
    } catch (error) {
      console.error("[PushTokenService] Error:", error);
      return null;
    }
  },

  /**
   * Get cached token from AsyncStorage
   */
  async getCachedToken(): Promise<string | null> {
    try {
      return await AsyncStorage.getItem(PUSH_TOKEN_KEY);
    } catch {
      return null;
    }
  },

  /**
   * Clear token on logout
   */
  async clear(userId?: string): Promise<void> {
    console.log("[PushTokenService] Clearing token");

    try {
      // Clear local
      await AsyncStorage.removeItem(PUSH_TOKEN_KEY);

      try {
        await Notifications.unregisterForNotificationsAsync();
        console.log("[PushTokenService] Unregistered from Expo push notifications");
      } catch (unregisterError) {
        console.warn(
          "[PushTokenService] Failed to unregister push notifications:",
          unregisterError,
        );
      }

      // Clear from Supabase if userId provided
      if (userId) {
        await supabase
          .from("users")
          .update({ push_token: null })
          .eq("id", userId);
      }
    } catch (error) {
      console.error("[PushTokenService] Clear error:", error);
    }
  },
};
