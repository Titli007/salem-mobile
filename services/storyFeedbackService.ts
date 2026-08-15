import { supabase } from "@/lib/supabase";

export type StoryCompletionType = "read" | "listen";

export interface SubmitStoryFeedbackInput {
  reflectionId: string;
  rating: number;
  feedbackText?: string | null;
  completionType: StoryCompletionType;
}

export interface StoryFeedbackRow {
  id: string;
  user_id: string;
  reflection_id: string;
  rating: number;
  feedback_text: string | null;
  completion_type: StoryCompletionType;
  created_at: string;
}

export const storyFeedbackService = {
  async submit(input: SubmitStoryFeedbackInput): Promise<StoryFeedbackRow> {
    const { data, error } = await supabase.functions.invoke(
      "submit-story-feedback",
      {
        body: {
          reflection_id: input.reflectionId,
          rating: input.rating,
          feedback_text: input.feedbackText ?? null,
          completion_type: input.completionType,
        },
      }
    );

    if (error) {
      throw error;
    }

    const feedback = (data as any)?.feedback as StoryFeedbackRow | undefined;
    if (!feedback) {
      throw new Error("No feedback returned");
    }

    return feedback;
  },

  async loadMyFeedbackForReflection(
    reflectionId: string,
  ): Promise<StoryFeedbackRow | null> {
    const { data, error } = await (supabase as any)
      .from("story_feedback")
      .select(
        "id, user_id, reflection_id, rating, feedback_text, completion_type, created_at",
      )
      .eq("reflection_id", reflectionId)
      .order("created_at", { ascending: false })
      .limit(1);

    if (error) {
      throw error;
    }

    return ((data as unknown as StoryFeedbackRow[] | null | undefined)?.[0] ?? null);
  },

  async hasReadReflectionPreviously(reflectionId: string): Promise<boolean> {
    const { data, error } = await (supabase as any)
      .from("story_feedback")
      .select("id")
      .eq("reflection_id", reflectionId)
      .eq("completion_type", "read")
      .limit(1);

    if (error) {
      throw error;
    }

    return Array.isArray(data) && data.length > 0;
  },
};
