/**
 * Practices Service
 *
 * Handles practice-related operations using edge functions.
 * Follows the same pattern as checkInService for consistency.
 */

import { supabase } from "@/lib/supabase";
import type { PracticeProgress } from "@/types";

// Practice interface (matches the hook for compatibility)
export interface Practice {
  id: string;
  name: "Echo" | "Naming" | "Walking";
  title: string;
  description: string;
  when: string;
  dayNumber: number;
  date: Date;
  dateLabel: string;
  isToday: boolean;
  isPast: boolean;
  isFuture: boolean;
  isReleased?: boolean;
  pathId?: string | null;
  reflectionId: string;
  theme: string | null;
  tags: string[];
  completionCount: number;
  lastCompletedAt: string | null;
  reflectionDate: string;
}

export interface PracticeStatus {
  reflections: any[];
  practiceProgress: any[];
  practices: Practice[];
  currentPractice: Practice | null;
  currentDayInCycle: number;
  hasActiveCycle: boolean;
  reflection: any;
  // Pagination (populated when getPractices is called with a `limit`)
  hasMore: boolean;
  nextCursor: string | null;
}

export interface GetPracticesOptions {
  /** Page size. Omit for the original "return everything" behavior. */
  limit?: number;
  /** Keyset cursor (created_at of the last item from the previous page). */
  cursor?: string | null;
}

export const practicesService = {
  /**
   * Get all practices for a user
   * Uses edge function to avoid SSL 525 errors
   *
   * @param isBoostActive - When true, each reflection's 3 practices unlock
   *   within 12 hours (Echo 0h, Naming 6h, Walking 12h) instead of the normal
   *   3-day cycle. Driven by the active 7 Days of Light boost; callers should
   *   thread the value through from useBoostStatus.
   */
  async getPractices(
    userId: string,
    isBoostActive: boolean = false,
    options: GetPracticesOptions = {},
  ): Promise<PracticeStatus> {
    const { limit, cursor } = options;
    const { data, error } = await supabase.functions.invoke(
      "get-practices",
      {
        body: {
          userId,
          ...(limit != null ? { limit } : {}),
          ...(cursor != null ? { cursor } : {}),
        },
      }
    );

    if (error) throw error;

    // Convert raw data to practices
    const response = data as PracticeStatus;
    const practices = this.buildPracticesFromData(response.reflections, response.practiceProgress, isBoostActive);

    return {
      ...response,
      practices,
      hasMore: response.hasMore ?? false,
      nextCursor: response.nextCursor ?? null,
    };
  },

  buildPracticesFromData(reflections: any[], progress: any[], isBoostActive: boolean = false): Practice[] {
    const allPractices: Practice[] = [];
    const now = new Date();
    const nowMs = now.getTime();
    const dayMs = 24 * 60 * 60 * 1000;
    const hourMs = 60 * 60 * 1000;

    // Filter out reflections that don't have proper practice data and ready status
    const validReflections = reflections.filter(reflection => {
      // Only include reflections that have actual practice content AND are ready
      const hasPracticeContent = reflection.practice_day_0 || 
                                 reflection.practice_day_1 || 
                                 reflection.practice_day_2 ||
                                 reflection.practices_theme;
      const isReady = reflection.status === 'ready';
      return hasPracticeContent && isReady;
    });

    for (const reflection of validReflections) {
      const reflectionDate = new Date(reflection.created_at);
      
      // Boost timing: Echo=0h, Naming=6h, Walking=12h
      // Normal timing: Echo=0h, Naming=24h, Walking=48h
      const unlockOffsets = isBoostActive
        ? [0, 6 * hourMs, 12 * hourMs]
        : [0, dayMs, 2 * dayMs];

      const practiceNames = [
        { name: "Echo" as const, title: "Echo Practice" },
        { name: "Naming" as const, title: "Naming Practice" },
        { name: "Walking" as const, title: "Walking Practice" },
      ];

      for (let i = 0; i < 3; i++) {
        const progressItem = progress?.find(p => p.reflection_id === reflection.id && p.practice_index === i);
        const practiceStart = reflectionDate.getTime() + unlockOffsets[i];
        const practiceEnd = isBoostActive
          ? reflectionDate.getTime() + 12 * hourMs // All complete within 12h during boost
          : practiceStart + dayMs; // Normal 24h window

        const isFuture = nowMs < practiceStart;
        const isPast = nowMs >= practiceEnd;
        const isToday = !isFuture && !isPast;

        // Format date label
        const practiceDate = new Date(practiceStart);
        const today = new Date(now);
        today.setHours(0, 0, 0, 0);
        const diffDays = Math.floor(
          (practiceDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
        );

        let dateLabel = practiceDate.toLocaleDateString("en-US", {
          month: "long",
          day: "numeric",
        }).toUpperCase();

        if (diffDays === 0) dateLabel = "TODAY";
        else if (diffDays === 1) dateLabel = "TOMORROW";
        else if (diffDays === -1) dateLabel = "YESTERDAY";

        const timing = isBoostActive
          ? i === 0 ? "Now — under 60 seconds" : i === 1 ? "Within 6 hours" : "Within 12 hours"
          : i === 0 ? "Now — under 60 seconds" : i === 1 ? "Within 24 hours" : "In the situation itself";

        // Only use theme if it exists, otherwise skip this practice
        const theme = reflection.practices_theme;
        if (!theme) continue; // Skip practices without themes

        const practice: Practice = {
          id: `${reflection.id}-${i}`,
          name: practiceNames[i].name,
          title: practiceNames[i].title,
          description: (reflection as any)[`practice_day_${i}`] || "Complete this practice",
          when: timing,
          dayNumber: i,
          date: practiceDate,
          dateLabel,
          isToday,
          isPast,
          isFuture,
          isReleased: Boolean(progressItem?.is_released),
          pathId: reflection.path_id ?? null,
          reflectionId: reflection.id,
          theme: theme,
          tags: theme ? theme.split(',').map((t: string) => t.trim()).filter(Boolean) : [],
          completionCount: progressItem?.completion_count || 0,
          lastCompletedAt: progressItem?.completed_at || null,
          reflectionDate: reflectionDate.toISOString(),
        };

        allPractices.push(practice);
      }
    }

    return allPractices;
  },

  /**
   * Mark a practice as complete
   * Uses edge function to avoid SSL 525 errors
   */
  async markPracticeComplete(
    userId: string,
    practiceId: string
  ): Promise<PracticeProgress> {
    const { data, error } = await supabase.functions.invoke(
      "mark-practice-complete",
      {
        body: { userId, practiceId },
      }
    );

    if (error) throw error;
    return data as PracticeProgress;
  },

  /**
   * Get practice progress for a specific reflection
   * Uses edge function to avoid SSL 525 errors
   */
  async getPracticeProgress(
    userId: string,
    reflectionId: string
  ): Promise<PracticeProgress[]> {
    const { data, error } = await supabase.functions.invoke(
      "get-practice-progress",
      {
        body: { userId, reflectionId },
      }
    );

    if (error) throw error;
    return (data as PracticeProgress[]) || [];
  },

  /**
   * Release a practice (mark as available)
   * Uses edge function to avoid SSL 525 errors
   */
  async releasePractice(
    userId: string,
    reflectionId: string,
    practiceIndex: number
  ): Promise<PracticeProgress> {
    const { data, error } = await supabase.functions.invoke(
      "release-practice",
      {
        body: { userId, reflectionId, practiceIndex },
      }
    );

    if (error) throw error;
    return data as PracticeProgress;
  },

  /**
   * Get practice reminders for a user
   * Uses edge function to avoid SSL 525 errors
   */
  async getPracticeReminders(userId: string): Promise<any[]> {
    const { data, error } = await supabase.functions.invoke(
      "get-practice-reminders",
      {
        body: { userId },
      }
    );

    if (error) throw error;
    return (data as any[]) || [];
  },

  /**
   * Create a practice reminder
   * Uses edge function to avoid SSL 525 errors
   */
  async createPracticeReminder(
    userId: string,
    reminderData: any
  ): Promise<any> {
    const { data, error } = await supabase.functions.invoke(
      "create-practice-reminder",
      {
        body: { userId, ...reminderData },
      }
    );

    if (error) throw error;
    return data;
  },

  /**
   * Update a practice reminder
   * Uses edge function to avoid SSL 525 errors
   */
  async updatePracticeReminder(
    userId: string,
    reminderId: string,
    updateData: any
  ): Promise<any> {
    const { data, error } = await supabase.functions.invoke(
      "update-practice-reminder",
      {
        body: { userId, reminderId, ...updateData },
      }
    );

    if (error) throw error;
    return data;
  },

  /**
   * Cancel/delete a practice reminder
   * Uses edge function to avoid SSL 525 errors
   */
  async cancelPracticeReminder(
    userId: string,
    reminderId: string
  ): Promise<void> {
    const { error } = await supabase.functions.invoke(
      "cancel-practice-reminder",
      {
        body: { userId, reminderId },
      }
    );

    if (error) throw error;
  },
};
