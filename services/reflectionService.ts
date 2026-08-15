/**
 * Reflection Service
 *
 * Handles reflection generation and retrieval.
 * Orchestrates calls to Edge Functions for AI processing.
 */

import { supabase } from "@/lib/supabase";
import type {
  GenerateReflectionRequest,
  GenerateReflectionResponse,
  Reflection,
  VoiceOption,
} from "@/types";
import { notificationService } from "@/services/notificationService";

export const reflectionService = {
  /**
   * Save a reflection to the database
   * The storyId is now included in the response from generate-reflection
   * Practices are: Echo (now), Naming (24h), Walking (in situation) - in order
   * 
   * Note: If reflectionId is provided in the response, the Edge Function already
   * created the reflection record, so we just fetch and return it.
   */
  async saveReflection(
    userId: string,
    sharingId: string,
    reflection: GenerateReflectionResponse,
  ): Promise<Reflection> {
    // If Edge Function already created the reflection, just fetch and return it
    if (reflection.reflectionId) {
      console.log(`[ReflectionService] Reflection already created by Edge Function: ${reflection.reflectionId}`);
      
      const { data, error } = await supabase
        .from("reflections")
        .select()
        .eq("id", reflection.reflectionId)
        .single();
      
      if (error) {
        console.error(`[ReflectionService] Failed to fetch existing reflection:`, error);
        throw error;
      }
      
      return data;
    }
    
    // Legacy path: Edge Function didn't create reflection, create it here
    console.log(`[ReflectionService] Creating new reflection record (legacy path)...`);
    
    // Extract practices by index (Claude returns them in order: Echo, Naming, Walking)
    // Also fallback to name matching in case order varies
    const practices = reflection.practices || [];

    const getPractice = (index: number, name: string) => {
      // Try by index first, then by name
      const byIndex = practices[index];
      const byName = practices.find((p) =>
        p.name?.toLowerCase().includes(name.toLowerCase()),
      );
      return byIndex?.practice || byName?.practice || "";
    };

    const { data, error } = await supabase
      .from("reflections")
      .insert({
        user_id: userId,
        sharing_id: sharingId,
        story_id: reflection.storyId || null,
        bridge_text: reflection.bridgeText,
        // Map new practice format to database columns
        practice_day_0: getPractice(0, "echo"),
        practice_day_1: getPractice(1, "naming"),
        practice_day_2: getPractice(2, "walking"),
        practices_theme: reflection.practicesTheme || null,
        spark_blessings: reflection.sparkBlessings,
        bridge_audio_url: reflection.bridgeAudioUrl || null,
        story_title: reflection.storyTitle,
        story_content: reflection.storyContent,
        canonical_ref: reflection.canonicalRef,
        story_audio_url: reflection.storyAudioUrl || null,
        // Story matching similarity score (0-1)
        similarity: reflection.similarity || null,
        // Mark as ready since we have all content
        status: "ready",
        status_updated_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (error) throw error;

    // Update sharing status to 'completed' when reflection is created
    if (sharingId) {
      console.log(`[ReflectionService] Attempting to update sharing status for ${sharingId} to completed...`);
      const { error: sharingError } = await supabase
        .from("sharings")
        .update({ status: "completed" })
        .eq("id", sharingId);
      if (sharingError) {
        console.error(
          `[ReflectionService] Failed to update sharing ${sharingId} status to completed:`,
          sharingError,
        );
      }
      console.log(`[ReflectionService] Sharing status updated for ${sharingId}.`);
    }
    return data;
  },

  /**
   * Generate a new reflection from user text
   *
   * This calls the generate-reflection Edge Function which:
   * 1. Extracts themes from the text
   * 2. Matches a story using pgvector
   * 3. Generates personalized reflection
   * 4. Returns audio URLs and text content
   */
  async generateReflection(
    text: string,
    voice: VoiceOption = "Liora",
    sharingId?: string,
  ): Promise<GenerateReflectionResponse> {
    console.log(
      `[ReflectionService] Calling generate-reflection for user input length: ${text.length}`,
    );
    const startTime = Date.now();

    const { data, error } =
      await supabase.functions.invoke<GenerateReflectionResponse>(
        "generate-reflection",
        {
          body: {
            text,
            voice,
            ...(sharingId ? { sharingId } : {}),
          } as GenerateReflectionRequest,
        },
      );

    const duration = Date.now() - startTime;
    console.log(`[ReflectionService] Edge function completed in ${duration}ms`);

    if (error) {
      console.error("[ReflectionService] Edge Function Error:", error);

      // Try to extract status code from various possible locations
      const status =
        (error as any)?.status ||
        (error as any)?.context?.status ||
        (error as any)?.context?.response?.status;
      console.error("[ReflectionService] Error status:", status);
      console.error(
        "[ReflectionService] Error message:",
        (error as any)?.message,
      );

      // Log the full error object structure for debugging
      console.error(
        "[ReflectionService] Full error object:",
        JSON.stringify(error, null, 2),
      );

      // Try to extract the actual error details from the response
      // The context IS the Response object from the Fetch API
      const response = (error as any)?.context;
      if (response && !response.bodyUsed) {
        try {
          console.log(
            "[ReflectionService] Attempting to read response body...",
          );

          // Try to read as JSON first
          try {
            const errorDetails = await response.json();
            console.error(
              "[ReflectionService] Error details (JSON):",
              errorDetails,
            );

            // Check if this is a 403 "locked" or "queued" response
            if (
              status === 403 &&
              (errorDetails.locked || errorDetails.queued)
            ) {
              console.log(
                "[ReflectionService] Share was queued due to lock period",
              );
              const queueError = new Error("QUEUED");
              (queueError as any).details = errorDetails;
              throw queueError;
            }

            const errorMessage =
              errorDetails.error ||
              errorDetails.details ||
              errorDetails.message ||
              JSON.stringify(errorDetails);
            throw new Error(
              `Edge Function Error (${status || "unknown"}): ${errorMessage}`,
            );
          } catch (jsonError) {
            // If this is our QUEUED error, re-throw it
            if (jsonError instanceof Error && jsonError.message === "QUEUED") {
              throw jsonError;
            }
            // If JSON parsing fails, try text
            try {
              const errorText = await response.text();
              console.error(
                "[ReflectionService] Error details (text):",
                errorText,
              );
              throw new Error(
                `Edge Function Error (${status || "unknown"}): ${errorText}`,
              );
            } catch (textError) {
              console.warn(
                "[ReflectionService] Could not read response body:",
                textError,
              );
            }
          }
        } catch (parseErr) {
          // If we caught our own thrown error, re-throw it
          if (
            parseErr instanceof Error &&
            (parseErr.message.includes("Edge Function Error") ||
              parseErr.message === "QUEUED")
          ) {
            throw parseErr;
          }
          console.warn(
            "[ReflectionService] Failed to parse error response:",
            parseErr,
          );
        }
      }

      // Check for timeout or network errors to provide better messages
      if (error.message?.includes("tim") || duration > 50000) {
        throw new Error("Reflection generation timed out. Please try again.");
      }

      // Provide a more user-friendly error message
      throw new Error(
        `Failed to generate reflection: ${(error as any)?.message || "Unknown error"}`,
      );
    }

    if (!data) {
      console.error("[ReflectionService] No data returned from Edge Function");
      throw new Error("No data returned from reflection service");
    }

    return data;
  },

  /**
   * Get a reflection by ID
   */
  async getReflection(reflectionId: string): Promise<Reflection> {
    const { data, error } = await supabase
      .from("reflections")
      .select("*")
      .eq("id", reflectionId)
      .single();

    if (error) throw error;
    return data;
  },

  /**
   * Get reflection with related sharing and story
   */
  async getReflectionWithDetails(reflectionId: string) {
    const { data, error } = await supabase
      .from("reflections")
      .select(
        `
        *,
        sharing:sharings(*),
        story:stories(*)
      `,
      )
      .eq("id", reflectionId)
      .single();

    if (error) throw error;
    return data;
  },

  /**
   * Get all reflections for a user
   */
  async getUserReflections(userId: string, limit = 30): Promise<Reflection[]> {
    const { data, error } = await supabase
      .from("reflections")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) throw error;
    return data || [];
  },

  /**
   * Get today's reflection (if exists)
   */
  async getTodayReflection(userId: string): Promise<Reflection | null> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const { data, error } = await supabase
      .from("reflections")
      .select("*")
      .eq("user_id", userId)
      .gte("created_at", today.toISOString())
      .lt("created_at", tomorrow.toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    return data;
  },

  /**
   * Get story details for a reflection
   */
  async getStoryForReflection(storyId: string) {
    const { data, error } = await supabase
      .from("stories")
      .select("*")
      .eq("id", storyId)
      .single();

    if (error) throw error;
    return data;
  },

  /**
   * Get a voice by name using the get-voices Edge Function
   */
  async getVoiceByName(voiceName: string) {
    const { data, error } = await supabase.functions.invoke("get-voices");
    if (error) throw error;

    const voices = (data as any[]) || [];
    const voice = voices.find((v) => v.name === voiceName) || null;
    if (!voice) {
      throw new Error(`Voice not found: ${voiceName}`);
    }
    return voice;
  },

  /**
   * Get story audio URL for a specific voice
   */
  async getStoryAudioUrl(storyId: string, voiceName: string): Promise<string> {
    const { data, error } = await supabase
      .from("stories")
      .select("audio_urls")
      .eq("id", storyId)
      .single();

    if (error) throw error;
    const relativePath = (data?.audio_urls as Record<string, string>)?.[
      voiceName
    ];
    if (!relativePath) return "";

    // Convert relative storage path to full public URL
    const {
      data: { publicUrl },
    } = supabase.storage.from("story-audio").getPublicUrl(relativePath);

    return publicUrl;
  },

  /**
   * Get existing reflection audio URL for a specific voice (merged audio)
   */
  async getReflectionAudioUrl(reflectionId: string, voiceId: string) {
    const { data, error } = await supabase
      .from("reflection_audio")
      .select("merged_audio_url")
      .eq("reflection_id", reflectionId)
      .eq("voice_id", voiceId)
      .maybeSingle();

    if (error) throw error;
    return data?.merged_audio_url || "";
  },

  /**
   * Generate (or fetch cached) merged audio for a reflection (story + bridge)
   */
  async generateReflectionAudio(reflectionId: string, voiceId: string) {
    const { data, error } = await supabase.functions.invoke(
      "generate-reflection-audio",
      {
        body: { reflection_id: reflectionId, voice_id: voiceId },
      },
    );

    if (error) throw error;
    return data as {
      story_audio_url: string;
      bridge_audio_url: string;
      cached: boolean;
    };
  },

  /**
   * Mark a reflection as viewed
   */
  async markAsViewed(reflectionId: string): Promise<void> {
    const { error } = await supabase
      .from("reflections")
      .update({ is_viewed: true })
      .eq("id", reflectionId);

    if (error) {
      console.warn(
        `[ReflectionService] Failed to mark reflection ${reflectionId} as viewed:`,
        error,
      );
    }
  },

  /**
   * Update reflection status in database
   * Status values: "queued" (waiting), "processing" (AI generating), "ready" (complete), "error" (failed)
   */
  async updateStatus(
    reflectionId: string,
    status: "queued" | "processing" | "ready" | "error",
    errorMessage?: string,
  ): Promise<void> {
    const updateData: any = {
      status,
      status_updated_at: new Date().toISOString(),
    };

    // If error status, include error message in a separate field if needed
    if (status === "error" && errorMessage) {
      updateData.reflection_text = errorMessage; // Store error message in reflection_text temporarily
    }

    const { error } = await supabase
      .from("reflections")
      .update(updateData)
      .eq("id", reflectionId);

    if (error) {
      console.error(
        `[ReflectionService] Failed to update reflection ${reflectionId} status to ${status}:`,
        error,
      );
      throw error;
    }
  },

  /**
   * Get reflection status
   */
  async getReflectionStatus(reflectionId: string): Promise<string> {
    const { data, error } = await supabase
      .from("reflections")
      .select("status")
      .eq("id", reflectionId)
      .single();

    if (error) throw error;
    return data?.status || "queued";
  },

  /**
   * Get all reflections for a user filtered by status
   */
  async getReflectionsByStatus(
    userId: string,
    status: string,
    limit = 30,
  ): Promise<Reflection[]> {
    const { data, error } = await supabase
      .from("reflections")
      .select("*")
      .eq("user_id", userId)
      .eq("status", status)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) throw error;
    return data || [];
  },


  /**
   * Get practice progress for a specific reflection
   */
  async getPracticeProgress(reflectionId: string, userId: string) {
    const { data, error } = await supabase
      .from("practice_progress")
      .select("*")
      .eq("reflection_id", reflectionId)
      .eq("user_id", userId);

    if (error) {
      console.error("[ReflectionService] Failed to get practice progress:", error);
      return [];
    }
    return data || [];
  },

  /**
   * Mark a practice as complete (increments count if repeats)
   */
  async markPracticeAsComplete(
    reflectionId: string,
    userId: string,
    practiceIndex: 0 | 1 | 2
  ) {
    // 1. Check if record exists
    const { data: existing } = await supabase
      .from("practice_progress")
      .select("*")
      .eq("reflection_id", reflectionId)
      .eq("user_id", userId)
      .eq("practice_index", practiceIndex)
      .maybeSingle();

    let result;
    const now = new Date().toISOString();

    if (existing) {
      // 2. Update existing: increment count
      const updates: Record<string, any> = {
        completion_count: existing.completion_count + 1,
        completed_at: now,
        updated_at: now,
      };

      if (existing.completion_count === 0) {
        updates.first_completed_at = now;
      }

      if (!existing.is_released) {
        updates.is_released = true;
        updates.released_at = now;
      }

      const { data, error } = await supabase
        .from("practice_progress")
        .update(updates)
        .eq("id", existing.id)
        .select()
        .single();

      if (error) throw error;
      result = data;
    } else {
      // 3. Insert new: count = 1
      const { data, error } = await supabase
        .from("practice_progress")
        .insert({
          user_id: userId,
          reflection_id: reflectionId,
          practice_index: practiceIndex,
          first_completed_at: now,
          completed_at: now,
          completion_count: 1,
          is_released: true,
          released_at: now,
        })
        .select()
        .single();

      if (error) throw error;
      result = data;
    }

    // 4. Cancel pending notification for this specific day if the user did it early
    try {
      await notificationService.cancelSpecificGroupPracticeReminder(reflectionId, practiceIndex);
    } catch (notifError) {
      // Don't let notification cancellation failure block the completion process
      console.warn("[ReflectionService] Failed to cancel specific practice reminder:", notifError);
    }

    return result;
  },

  async markPracticeAsReleased(
    reflectionId: string,
    userId: string,
    practiceIndex: 0 | 1 | 2
  ) {
    const now = new Date().toISOString();

    const { data: existing, error: fetchError } = await supabase
      .from("practice_progress")
      .select("id, is_released")
      .eq("reflection_id", reflectionId)
      .eq("user_id", userId)
      .eq("practice_index", practiceIndex)
      .maybeSingle();

    if (fetchError) {
      console.error("[ReflectionService] Failed to check release status:", fetchError);
      throw fetchError;
    }

    if (existing) {
      if (existing.is_released) {
        return existing;
      }

      const { data, error } = await supabase
        .from("practice_progress")
        .update({
          is_released: true,
          released_at: now,
          updated_at: now,
        })
        .eq("id", existing.id)
        .select()
        .single();

      if (error) throw error;
      return data;
    }

    const { data, error } = await supabase
      .from("practice_progress")
      .insert({
        user_id: userId,
        reflection_id: reflectionId,
        practice_index: practiceIndex,
        completion_count: 0,
        first_completed_at: now,
        completed_at: now,
        is_released: true,
        released_at: now,
      })
      .select()
      .single();

    if (error) throw error;
    return data;
  }
};
