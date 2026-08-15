/**
 * Streak Service
 *
 * Handles user streak tracking and updates.
 */

import { supabase } from "@/lib/supabase";
import type { Streak } from "@/types";

export const streakService = {
  /**
   * Get user's streak data
   */
  async getStreak(userId: string): Promise<Streak | null> {
    const { data, error } = await supabase
      .from("streaks")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) throw error;
    return data;
  },

  /**
   * Update streak after a check-in
   * Returns the updated streak data
   */
  async updateStreak(userId: string): Promise<Streak> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayStr = today.toISOString().split("T")[0];

    // Get current streak
    const currentStreak = await this.getStreak(userId);

    if (!currentStreak) {
      // Create new streak record
      const { data, error } = await supabase
        .from("streaks")
        .insert({
          user_id: userId,
          current_streak: 1,
          longest_streak: 1,
          last_check_in_date: todayStr,
        })
        .select()
        .single();

      if (error) throw error;
      return data;
    }

    // Calculate new streak
    const lastCheckIn = currentStreak.last_check_in_date
      ? new Date(currentStreak.last_check_in_date)
      : null;

    let newStreak = currentStreak.current_streak;

    if (lastCheckIn) {
      const yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayStr = yesterday.toISOString().split("T")[0];
      const lastCheckInStr = lastCheckIn.toISOString().split("T")[0];

      if (lastCheckInStr === todayStr) {
        // Already checked in today, no change
        return currentStreak;
      } else if (lastCheckInStr === yesterdayStr) {
        // Consecutive day, increment streak
        newStreak += 1;
      } else {
        // Streak broken, reset to 1
        newStreak = 1;
      }
    }

    // Update streak
    const newLongestStreak = Math.max(newStreak, currentStreak.longest_streak);

    const { data, error } = await supabase
      .from("streaks")
      .update({
        current_streak: newStreak,
        longest_streak: newLongestStreak,
        last_check_in_date: todayStr,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId)
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  /**
   * Check if user has checked in today
   */
  async hasCheckedInToday(userId: string): Promise<boolean> {
    const streak = await this.getStreak(userId);
    if (!streak || !streak.last_check_in_date) return false;

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayStr = today.toISOString().split("T")[0];

    return streak.last_check_in_date === todayStr;
  },

  /**
   * Get streak statistics
   */
  async getStreakStats(userId: string) {
    const streak = await this.getStreak(userId);

    return {
      currentStreak: streak?.current_streak ?? 0,
      longestStreak: streak?.longest_streak ?? 0,
      lastCheckIn: streak?.last_check_in_date ?? null,
      hasCheckedInToday: streak
        ? streak.last_check_in_date ===
          new Date().toISOString().split("T")[0]
        : false,
    };
  },
};
