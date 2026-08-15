/**
 * Home State Messages Service
 *
 * Fetches UI messages and button texts from database
 * Cache with stale-while-revalidate pattern
 */

import { supabase } from "@/lib/supabase";
import type { HomeState } from "@/hooks/useHomeState";

export interface HomeStateMessage {
  state: HomeState;
  message: string;
  button_text: string;
  icon_name: string | null;
}

// Cache for messages (client-side)
let messageCache: Map<HomeState, HomeStateMessage> | null = null;
let cacheTime = 0;
const CACHE_DURATION = 24 * 60 * 60 * 1000; // 24 hours

export const homeStateMessageService = {
  /**
   * Fetch all home state messages from database
   * Uses simple caching - fetches from DB only once per 24h
   */
  async getAllMessages(): Promise<Map<HomeState, HomeStateMessage>> {
    const now = Date.now();

    // Return cached if still valid
    if (messageCache && now - cacheTime < CACHE_DURATION) {
      return messageCache;
    }

    // Auth gate: home_state_messages is read under RLS. If there's no
    // session (cold start, expired token, signed-out user retained on
    // screen briefly during teardown), the request will 401 and surface as
    // "Network request failed" / auth noise. The fallback covers UI either
    // way — short-circuit to it and let the next call retry once the
    // session is back.
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) {
      return getFallbackMessages();
    }

    try {
      const { data, error } = await supabase
        .from("home_state_messages")
        .select("*");

      if (error) {
        console.warn("[HomeStateMessageService] Failed to fetch messages:", error);
        // Return fallback if DB fetch fails
        return getFallbackMessages();
      }

      // Build map for O(1) lookups
      const messages = new Map<HomeState, HomeStateMessage>();
      (data || []).forEach((msg: any) => {
        messages.set(msg.state as HomeState, {
          state: msg.state,
          message: msg.message,
          button_text: msg.button_text,
          icon_name: msg.icon_name,
        });
      });

      // Update cache
      messageCache = messages;
      cacheTime = now;

      return messages;
    } catch (err) {
      // Network/auth blip — fallback messages cover the UI. Not actionable.
      console.warn("[HomeStateMessageService] Error fetching messages:", err);
      return getFallbackMessages();
    }
  },

  /**
   * Get message for a specific state
   * Fetches from cache (or DB if cold cache)
   */
  async getMessageForState(state: HomeState): Promise<HomeStateMessage> {
    const messages = await this.getAllMessages();
    return (
      messages.get(state) ||
      getFallbackMessages().get(state) || {
        state,
        message: "Loading...",
        button_text: "Continue",
        icon_name: null,
      }
    );
  },

  /**
   * Clear cache (used when app detects DB updates, or on logout)
   */
  clearCache() {
    messageCache = null;
    cacheTime = 0;
  },
};

/**
 * Fallback messages if DB is unreachable
 * Same as migration defaults
 */
function getFallbackMessages(): Map<HomeState, HomeStateMessage> {
  return new Map([
    [
      "new_user",
      {
        state: "new_user",
        message: "Share what you are feeling.",
        button_text: "Start sharing",
        icon_name: "Main_Microphone",
      },
    ],
    [
      "preparing",
      {
        state: "preparing",
        message: "Your reflection is being prepared.",
        button_text: "See last reflection",
        icon_name: "Main_light_bulb",
      },
    ],
    [
      "ready",
      {
        state: "ready",
        message: "Your reflection is ready.",
        button_text: "Open reflection",
        icon_name: "Main_fire",
      },
    ],
    [
      "locked",
      {
        state: "locked",
        message: "Your reflection will be available in {daysUntilNext} day{pluralSuffix}.",
        button_text: "See last reflection",
        icon_name: "Main_time",
      },
    ],
  ]);
}
