import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { notificationService } from "@/services/notificationService";
import { useUserStore } from "@/stores/userStore";
import { PracticeGroupReminder, RecurrenceType } from "@/types";

export function useGroupReminder(reflectionId: string, groupTheme?: string) {
    const { user } = useUserStore();
    const [reminder, setReminder] = useState<PracticeGroupReminder | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Fetch reminder from DB
    const fetchReminder = useCallback(async () => {
        if (!user?.id || !reflectionId) return;

        try {
            setIsLoading(true);
            const { data, error } = await supabase
                .from("practice_group_reminders")
                .select("*")
                .eq("reflection_id", reflectionId)
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle();

            if (error) throw error;

            // Map back the original type if it was stored in details due to DB constraint
            const mappedData = data ? {
                ...data,
                recurrence_type: (data.recurrence_type === 'none' && (data.recurrence_details as any)?.originalType)
                    ? (data.recurrence_details as any).originalType
                    : data.recurrence_type
            } : null;

            setReminder(mappedData);
        } catch (err: any) {
            console.error("Error fetching reminder:", err);
            setError(err.message);
        } finally {
            setIsLoading(false);
        }
    }, [user?.id, reflectionId]);

    // Initial fetch
    useEffect(() => {
        fetchReminder();
    }, [fetchReminder]);



    // Set recurring reminder
    const setRecurringReminder = async (
        time: Date,
        type: "once" | "daily" | "weekly" | "monthly",
    ) => {
        if (!user?.id) return;

        try {
            setIsLoading(true);

            // Normalize time to ignore seconds/milliseconds
            const normalizedTime = new Date(time);
            normalizedTime.setSeconds(0);
            normalizedTime.setMilliseconds(0);

            // 1. Cancel existing if any (retrieved from DB json)
            if (reminder?.recurrence_details) {
                const details = reminder.recurrence_details as any;
                if (details.notificationIds) {
                    await notificationService.cancelGroupReminders(details.notificationIds);
                }
                if (details.notificationId) {
                    await notificationService.cancelGroupReminders([details.notificationId]);
                }
            }

            // 2. Schedule new
            const hour = normalizedTime.getHours();
            const minute = normalizedTime.getMinutes();
            const notificationId = await notificationService.scheduleGroupRecurringReminder(
                reflectionId,
                hour,
                minute,
                type,
                normalizedTime,
                groupTheme
            );

            // 3. Update DB
            const { data: existing, error: checkError } = await supabase
                .from("practice_group_reminders")
                .select("id")
                .eq("reflection_id", reflectionId)
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle();

            if (checkError) throw checkError;

            // Map types to supported DB values (IN ('none', 'daily', 'weekly', 'sequence'))
            // 'once' and 'monthly' are saved as 'none' with original type in details
            const dbType = (type === "once" || type === "monthly") ? "none" : type;

            const updateData = {
                scheduled_at: normalizedTime.toISOString(),
                recurrence_type: dbType,
                recurrence_details: {
                    notificationId,
                    hour,
                    minute,
                    originalType: type
                },
                is_active: true,
                status: "active",
            };

            if (existing) {
                const { error: updateError } = await supabase.from("practice_group_reminders").update(updateData).eq("id", existing.id);
                if (updateError) throw updateError;
            } else {
                const { error: insertError } = await supabase.from("practice_group_reminders").insert({
                    user_id: user.id,
                    reflection_id: reflectionId,
                    ...updateData
                });
                if (insertError) throw insertError;
            }

            await fetchReminder();
        } catch (err: any) {
            console.error("Error setting recurring reminder:", err);
            setError(err.message);
            throw err;
        } finally {
            setIsLoading(false);
        }
    };

    // Toggle/Cancel
    const cancelReminder = async () => {
        if (!reminder) return;
        try {
            setIsLoading(true);
            const details = reminder.recurrence_details as any;
            if (details?.notificationIds) {
                await notificationService.cancelGroupReminders(details.notificationIds);
            }
            if (details?.notificationId) {
                await notificationService.cancelGroupReminders([details.notificationId]);
            }

            const { error: updateError } = await supabase
                .from("practice_group_reminders")
                .update({
                    is_active: false,
                    status: "inactive",
                    recurrence_type: "none",
                    recurrence_details: {},
                })
                .eq("reflection_id", reflectionId);

            if (updateError) throw updateError;

            await fetchReminder();
        } catch (err) {
            console.error("Error canceling reminder", err);
        } finally {
            setIsLoading(false);
        }
    };

    return {
        reminder,
        isLoading,
        error,
        setRecurringReminder,
        cancelReminder,
        refresh: fetchReminder
    };
}
