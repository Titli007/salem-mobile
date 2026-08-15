import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/lib/supabase";
import { notificationService } from "@/services/notificationService";

const PROCESSED_REFLECTIONS_KEY = "notification-processed-reflections";

async function getProcessedReflections(): Promise<string[]> {
  try {
    const stored = await AsyncStorage.getItem(PROCESSED_REFLECTIONS_KEY);
    if (!stored) return [];
    const parsed = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.error("[reflectionReminderScheduler] Failed to read processed list:", error);
    return [];
  }
}

async function markReflectionAsProcessed(reflectionId: string): Promise<void> {
  try {
    const processed = await getProcessedReflections();
    if (processed.includes(reflectionId)) return;
    processed.push(reflectionId);
    await AsyncStorage.setItem(
      PROCESSED_REFLECTIONS_KEY,
      JSON.stringify(processed),
    );
  } catch (error) {
    console.error("[reflectionReminderScheduler] Failed to mark reflection as processed:", error);
  }
}

export async function hasReflectionReminderScheduled(
  reflectionId: string,
): Promise<boolean> {
  const processed = await getProcessedReflections();
  return processed.includes(reflectionId);
}

interface ScheduleOptions {
  reflectionId: string;
  userId?: string | null;
  baseTime?: Date;
  isBoostActive?: boolean;
  source?: string;
}

export async function scheduleReflectionReminderSequence(
  options: ScheduleOptions,
): Promise<{ scheduled: boolean; notificationIds: string[] }> {
  const {
    reflectionId,
    userId,
    baseTime = new Date(),
    isBoostActive = false,
    source = "reflection_detail_auto",
  } = options;

  if (!reflectionId) {
    return { scheduled: false, notificationIds: [] };
  }

  const alreadyScheduledLocally = await hasReflectionReminderScheduled(reflectionId);
  if (alreadyScheduledLocally) {
    console.log(
      `[reflectionReminderScheduler] Reminders already scheduled (local) for ${reflectionId}`,
    );
    return { scheduled: false, notificationIds: [] };
  }

  let hasServerReminder = false;
  try {
    const { data: existing, error: existingError } = await supabase
      .from("practice_group_reminders")
      .select("id, status, is_active")
      .eq("reflection_id", reflectionId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingError) {
      console.warn(
        `[reflectionReminderScheduler] Failed checking remote reminder for ${reflectionId}:`,
        existingError,
      );
    } else {
      hasServerReminder = Boolean(existing?.is_active && existing?.status === "active");
    }
  } catch (error) {
    console.warn(
      `[reflectionReminderScheduler] Unexpected error checking remote reminder for ${reflectionId}:`,
      error,
    );
  }

  if (hasServerReminder) {
    await markReflectionAsProcessed(reflectionId);
    console.log(
      `[reflectionReminderScheduler] Remote reminder already active for ${reflectionId}, skipping scheduling.`,
    );
    return { scheduled: false, notificationIds: [] };
  }

  try {
    const notificationIds = await notificationService.scheduleGroupReminderSequence(
      reflectionId,
      baseTime,
      false,
      isBoostActive,
    );

    if (!notificationIds.length) {
      return { scheduled: false, notificationIds };
    }

    if (userId) {
      const scheduledAt = new Date().toISOString();
      const payload = {
        scheduled_at: scheduledAt,
        recurrence_type: "sequence" as const,
        recurrence_details: {
          notificationIds,
          source,
        },
        is_active: true,
        status: "active" as const,
      };

      const { data: existing, error: existingError } = await supabase
        .from("practice_group_reminders")
        .select("id")
        .eq("reflection_id", reflectionId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (existingError) {
        console.warn(
          `[reflectionReminderScheduler] Failed checking reminder row for ${reflectionId}:`,
          existingError,
        );
      } else if (existing?.id) {
        const { error: updateError } = await supabase
          .from("practice_group_reminders")
          .update(payload)
          .eq("id", existing.id);

        if (updateError) {
          console.warn(
            `[reflectionReminderScheduler] Failed updating reminder row for ${reflectionId}:`,
            updateError,
          );
        }
      } else {
        const { error: insertError } = await supabase
          .from("practice_group_reminders")
          .insert({
            user_id: userId,
            reflection_id: reflectionId,
            ...payload,
          });

        if (insertError) {
          console.warn(
            `[reflectionReminderScheduler] Failed inserting reminder row for ${reflectionId}:`,
            insertError,
          );
        }
      }
    }

    await markReflectionAsProcessed(reflectionId);
    console.log(
      `[reflectionReminderScheduler] Scheduled reminder sequence for ${reflectionId} (source=${source})`,
    );
    return { scheduled: true, notificationIds };
  } catch (error) {
    console.error(
      `[reflectionReminderScheduler] Failed to schedule reminders for ${reflectionId}:`,
      error,
    );
    return { scheduled: false, notificationIds: [] };
  }
}
