import { supabase } from "@/lib/supabase";

export interface UpdateFinishedReadingInput {
  reflectionId: string;
  isFinishedReading: boolean;
}

export interface UpdateFinishedReadingResult {
  id: string;
  user_id: string;
  is_finished_reading: boolean;
}

export const finishedReadingService = {
  async update(input: UpdateFinishedReadingInput): Promise<UpdateFinishedReadingResult> {
    const { data, error } = await supabase.functions.invoke(
      "update-finished-reading",
      {
        body: {
          reflection_id: input.reflectionId,
          is_finished_reading: input.isFinishedReading,
        },
      }
    );

    if (error) {
      throw error;
    }

    const reflection = (data as any)?.reflection as UpdateFinishedReadingResult | undefined;
    if (!reflection) {
      throw new Error("No reflection returned");
    }

    return reflection;
  },
};
