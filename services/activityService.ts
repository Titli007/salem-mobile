import { supabase } from "@/lib/supabase";

const buildTimestamp = () => new Date().toISOString();

export const activityService = {
  async markLastActive(userId: string, context?: string) {
    const { error } = await supabase
      .from("users")
      .update({ last_active_at: buildTimestamp() })
      .eq("id", userId);

    if (error) {
      console.error("[activityService] Failed to mark last active", {
        userId,
        context,
        error,
      });
      throw error;
    }
  },
};
