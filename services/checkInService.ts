/**
 * Check-In & Sharing Service
 *
 * Handles two distinct features using SEPARATE database tables:
 *
 * 1. SHARINGS - Voice/text input that generates reflections
 *    - Table: sharings
 *    - Uses: createSharing, createEncryptedSharing, getQueuedSharings
 *    - Has encrypted_text field set
 *    - Used by the Sharing flow
 *
 * 2. EMOTION CHECK-INS - Daily mood tracking for the graph
 *    - Table: emotion_check_ins
 *    - Uses: createEmotionCheckIn, getEmotionCheckIns
 *    - Has mood field only (1-4 scale)
 *    - Used by the Check-in tab
 */

import { supabase } from "@/lib/supabase";
import { encryptText, initPRNG } from "@/lib/encryption";
import type { Sharing, EmotionCheckIn } from "@/types";

export interface EmotionCheckInsResponse {
  checkIns: EmotionCheckIn[];
  hasCheckedInToday: boolean;
}

export const checkInService = {
  // ===========================================
  // SHARING Methods (voice/text → reflection)
  // Table: sharings
  // ===========================================



  /**
   * Create a new encrypted sharing
   * Encrypts the text on-device before storing in database.
   * Server-side Edge Functions will decrypt for AI processing.
   */
  async createEncryptedSharing(
    userId: string,
    { text, processingType = "queued" }: { text: string; processingType?: "realtime" | "queued" }
  ): Promise<Sharing> {
    // Initialize PRNG before encryption (required for tweetnacl in React Native)
    await initPRNG();

    // Encrypt the text before sending to database
    const { encryptedText, nonce } = await encryptText(text);

    const { data, error } = await supabase.from("sharings")
      .insert({
        user_id: userId,
        text: null, // Don't store plain text
        encrypted_text: encryptedText,
        encryption_nonce: nonce,
        status: processingType === "realtime" ? "processing" : "queued",
        processing_type: processingType,
        themes: [] as string[],
      } as any)
      .select()
      .single();

    if (error) throw error;
    return data as Sharing;
  },

  /**
   * Update sharing status in database
   */
  async updateSharingStatus(sharingId: string, status: string): Promise<void> {
    const { error } = await supabase.from("sharings")
      .update({ status })
      .eq("id", sharingId);

    if (error) throw error;
  },

  /**
   * Get a single sharing by ID
   */
  async getSharing(sharingId: string): Promise<Sharing> {
    const { data, error } = await supabase.from("sharings")
      .select("*")
      .eq("id", sharingId)
      .single();

    if (error) throw error;
    return data as Sharing;
  },

  /**
   * Get all sharings for a user
   */
  async getUserSharings(userId: string, limit = 30): Promise<Sharing[]> {
    const { data, error } = await supabase.from("sharings")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) throw error;
    return (data as Sharing[]) || [];
  },

  /**
   * Update sharing themes (called after theme extraction)
   */
  async updateSharingThemes(sharingId: string, themes: string[]): Promise<void> {
    const { error } = await supabase.from("sharings")
      .update({ themes })
      .eq("id", sharingId);

    if (error) throw error;
  },

  /**
   * Delete a sharing
   */
  async deleteSharing(sharingId: string): Promise<void> {
    const { error } = await supabase.from("sharings")
      .delete()
      .eq("id", sharingId);

    if (error) throw error;
  },

  /**
   * Get queued (unprocessed) sharings using optimized SQL function.
   * These are sharings that don't have a corresponding reflection yet.
   * Used for the queue system where sharings during lock period are stored for later processing.
   */
  async getQueuedSharings(userId: string): Promise<Sharing[]> {
    const { data, error } = await supabase.rpc("get_queued_sharings", {
      p_user_id: userId,
    } as any);

    if (error) throw error;
    return (data as Sharing[]) || [];
  },

  /**
   * Check if user can share (3-day lock expired) and get queue status.
   * Uses optimized SQL function for efficient checking.
   */
  async canUserShare(userId: string): Promise<{
    canShare: boolean;
    daysRemaining: number;
    lastReflectionAt: string | null;
    queuedCount: number;
    isPreparing: boolean;
  }> {
    const { data, error } = await supabase.rpc("can_user_share", {
      p_user_id: userId,
    } as any);

    if (error) throw error;

    // RPC returns array with single row
    const result = data?.[0] as any;
    return {
      canShare: result?.can_share ?? true,
      daysRemaining: result?.days_remaining ?? 0,
      lastReflectionAt: result?.last_reflection_at ?? null,
      queuedCount: result?.queued_count ?? 0,
      isPreparing: result?.is_preparing ?? false,
    };
  },

  /**
   * Get current sharing status (processing + queued count)
   * Call this immediately after submission for accurate UI state
   */
  async getSharingStatus(): Promise<{
    processing: 0 | 1;
    queued: number;
  }> {
    const { data, error } = await supabase.functions.invoke(
      "get-sharing-status"
    );

    if (error) throw error;
    return data as { processing: 0 | 1; queued: number };
  },

  // ===========================================
  // EMOTION CHECK-IN Methods (mood → graph)
  // Table: emotion_check_ins
  // Now uses edge functions to avoid SSL 525 errors
  // ===========================================

  /**
   * Create an emotion check-in (for the Check-in tab graph)
   * emotionValue: 1=Heavier, 2=Same, 3=Steadier, 4=Lighter
   */
  async createEmotionCheckIn(
    userId: string,
    emotionValue: number
  ): Promise<EmotionCheckIn> {
    // Validate emotion value (1-4)
    if (emotionValue < 1 || emotionValue > 4) {
      throw new Error("Invalid emotion value. Must be between 1 and 4.");
    }

    const { data, error } = await supabase.functions.invoke(
      "create-emotion-check-in",
      {
        body: { emotionValue },
      }
    );

    if (error) throw error;
    return data as EmotionCheckIn;
  },

  /**
   * Get all emotion check-ins for a user (for the graph)
   * Now uses edge function to avoid SSL 525 errors
   */
  async getEmotionCheckIns(): Promise<EmotionCheckInsResponse> {
    const { data, error } = await supabase.functions.invoke(
      "get-emotion-check-ins"
    );

    if (error) throw error;

    const response = data as EmotionCheckInsResponse | null;
    return {
      checkIns: response?.checkIns || [],
      hasCheckedInToday: response?.hasCheckedInToday || false,
    };
  },

  /**
   * Get today's emotion check-in (if exists)
   * Used to enforce one check-in per day limit
   * Now uses edge function to avoid SSL 525 errors
   */
  async getTodayEmotionCheckIn(): Promise<EmotionCheckIn | null> {
    const { data, error } = await supabase.functions.invoke(
      "get-emotion-check-ins"
    );

    if (error) throw error;
    
    const response = data as { checkIns: EmotionCheckIn[]; hasCheckedInToday: boolean };
    if (!response.hasCheckedInToday) return null;

    // Find today's check-in from the array
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    return response.checkIns.find(checkIn => {
      if (!checkIn.created_at) return false;
      const checkInDate = new Date(checkIn.created_at);
      return checkInDate >= today && checkInDate < tomorrow;
    }) || null;
  },

  /**
   * Check if user has already done today's emotion check-in
   * Now uses edge function to avoid SSL 525 errors
   */
  async hasCheckedInToday(): Promise<boolean> {
    const { data, error } = await supabase.functions.invoke(
      "get-emotion-check-ins"
    );

    if (error) throw error;
    return (data as { hasCheckedInToday: boolean })?.hasCheckedInToday || false;
  },

  /**
   * Delete an emotion check-in
   */
  async deleteEmotionCheckIn(checkInId: string): Promise<void> {
    const { error } = await supabase.from("emotion_check_ins")
      .delete()
      .eq("id", checkInId);

    if (error) throw error;
  },
};
