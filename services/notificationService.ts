/**
 * Practice Reminder Notification Service
 *
 * Handles scheduling and canceling local notifications for practice reminders.
 * Also handles push notification token registration for batch reflection notifications.
 * Stores reminder preferences in AsyncStorage.
 */

import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants, { ExecutionEnvironment } from "expo-constants";
import { PRACTICE_READY_DELAY_MINS } from "@/constants/timeouts";

const STORAGE_KEY = "@neshama_practice_reminders";
const SETTINGS_KEY = "@neshama_notification_settings";
const DEFAULT_NOTIFICATION_SETTINGS = {
  reflection_ready: true,
  practice_reminder: true,
  journey_checkin: false,
};

// Time slot mappings (24-hour format)
const TIME_SLOTS: Record<string, { hour: number; minute: number }> = {
  Morning: { hour: 8, minute: 0 },
  Afternoon: { hour: 13, minute: 0 },
  Evening: { hour: 19, minute: 0 },
};

export type TimeSlot = "Morning" | "Afternoon" | "Evening";

export interface PracticeReminder {
  practiceId: string;
  practiceName: string;
  times: TimeSlot[];
  notificationIds: string[];
  createdAt: string;
}

function isValidDate(date: Date): boolean {
  return date instanceof Date && Number.isFinite(date.getTime());
}

function isFiniteIntInRange(
  value: unknown,
  min: number,
  max: number,
): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  );
}

/**
 * Ensure Android notification channel exists
 */
async function ensureChannelWithId(channelId: string) {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(channelId, {
      name: "Practice Reminders",
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#F5D5C8",
    });
  }
}

/**
 * Calculate trigger for daily recurring notification
 */

function getDailyTrigger(
  hour: number,
  minute: number,
): Notifications.NotificationTriggerInput {
  if (!isFiniteIntInRange(hour, 0, 23) || !isFiniteIntInRange(minute, 0, 59)) {
    throw new Error(
      `[getDailyTrigger] Invalid time components hour=${String(hour)} minute=${String(minute)}`,
    );
  }
  // Use platform-specific trigger types for daily recurring notifications
  if (Platform.OS === "android") {
    return {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour,
      minute,
    };
  } else {
    // iOS supports specific calendar triggers
    return {
      type: Notifications.SchedulableTriggerInputTypes.CALENDAR,
      hour,
      minute,
      repeats: true,
    };
  }
}

/**
 * Parse time string (e.g., "8:00 AM") to hour and minute
 */
function parseTimeString(timeStr: string): { hour: number; minute: number } {
  const [time, period] = timeStr.split(" ");
  const [hourStr, minuteStr] = time.split(":");
  let hour = parseInt(hourStr, 10);
  const minute = parseInt(minuteStr, 10);

  if (period === "PM" && hour !== 12) hour += 12;
  if (period === "AM" && hour === 12) hour = 0;

  return { hour, minute };
}

/**
 * Get all stored reminders from AsyncStorage
 */
async function getAllReminders(): Promise<Record<string, PracticeReminder>> {
  try {
    const json = await AsyncStorage.getItem(STORAGE_KEY);
    return json ? JSON.parse(json) : {};
  } catch (error) {
    console.error("Failed to read reminders from storage:", error);
    return {};
  }
}

/**
 * Save all reminders to AsyncStorage
 */
async function saveAllReminders(
  reminders: Record<string, PracticeReminder>,
): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(reminders));
  } catch (error) {
    console.error("Failed to save reminders to storage:", error);
    throw error;
  }
}

async function isPracticeReminderEnabled(): Promise<boolean> {
  try {
    const saved = await AsyncStorage.getItem(SETTINGS_KEY);
    if (!saved) return DEFAULT_NOTIFICATION_SETTINGS.practice_reminder;
    const parsed = JSON.parse(saved) as Record<string, boolean>;
    if (typeof parsed.practice_reminder === "boolean") {
      return parsed.practice_reminder;
    }
    return DEFAULT_NOTIFICATION_SETTINGS.practice_reminder;
  } catch (error) {
    console.error("Failed to read notification settings:", error);
    return DEFAULT_NOTIFICATION_SETTINGS.practice_reminder;
  }
}

export const notificationService = {
  async pauseAllPracticeReminders(): Promise<void> {
    const reminders = await getAllReminders();

    const reminderEntries = Object.values(reminders);
    if (reminderEntries.length === 0) {
      return;
    }

    for (const reminder of reminderEntries) {
      for (const id of reminder.notificationIds) {
        try {
          await Notifications.cancelScheduledNotificationAsync(id);
        } catch (error) {
          console.warn(`[pauseAllPracticeReminders] Failed to cancel ${id}:`, error);
        }
      }
      reminder.notificationIds = [];
    }

    if (Platform.OS === "android") {
      try {
        await Notifications.deleteNotificationChannelAsync("practice_reminders");
      } catch (error) {
        console.warn("[pauseAllPracticeReminders] Failed to delete Android channel", error);
      }
    }

    await saveAllReminders(reminders);
  },

  async resumeAllPracticeReminders(): Promise<void> {
    const reminders = await getAllReminders();
    const entries = Object.values(reminders);
    if (entries.length === 0) {
      return;
    }

    for (const reminder of entries) {
      if (!reminder.times?.length) continue;
      try {
        await notificationService.schedulePracticeReminder(reminder.practiceId, reminder.practiceName, reminder.times);
      } catch (error) {
        console.error(`[resumeAllPracticeReminders] Failed to reschedule ${reminder.practiceId}:`, error);
      }
    }
  },

  /**
   * Schedule practice reminder notifications
   * @param practiceId - Unique practice identifier
   * @param practiceName - Name of the practice (e.g., "Echo Practice")
   * @param times - Array of time slots to schedule (Morning, Afternoon, Evening)
   */
  async schedulePracticeReminder(
    practiceId: string,
    practiceName: string,
    times: TimeSlot[],
  ): Promise<void> {
    // 1. Check permissions first
    const hasPermission = await this.checkPermissions();
    if (!hasPermission) {
      console.log(
        "[schedulePracticeReminder] Missing permissions, requesting...",
      );
      const granted = await this.requestPermissions();
      if (!granted) {
        console.warn("[schedulePracticeReminder] Permission denied");
        return;
      }
    }

    if (times.length === 0) {
      throw new Error("At least one time slot must be selected");
    }

    // 2. Ensure Android channel exists
    await ensureChannelWithId("default");

    // 3. Cancel existing reminders
    await this.cancelPracticeReminder(practiceId);

    const notificationIds: string[] = [];

    // 4. Schedule new recurring notifications
    for (const time of times) {
      const { hour, minute } = TIME_SLOTS[time];
      let trigger: Notifications.NotificationTriggerInput;
      try {
        trigger = getDailyTrigger(hour, minute);
      } catch (err) {
        console.error("[schedulePracticeReminder] Invalid trigger params:", err);
        continue;
      }

      console.log(
        `[schedulePracticeReminder] Scheduling daily ${time} at ${hour}:${minute}`,
      );

      try {
        const id = await Notifications.scheduleNotificationAsync({
          content: {
            title: "Practice Reminder",
            body: `Time for your ${practiceName}`,
            data: { practiceId, timeSlot: time },
            sound: true,
          },
          trigger,
        });
        notificationIds.push(id);
      } catch (err) {
        console.error("[schedulePracticeReminder] Failed to schedule:", err);
      }
    }

    // Store in AsyncStorage
    const reminders = await getAllReminders();
    reminders[practiceId] = {
      practiceId,
      practiceName,
      times,
      notificationIds,
      createdAt: new Date().toISOString(),
    };
    await saveAllReminders(reminders);
  },

  /**
   * Schedule practice reminder at a specific time
   * @param practiceId - Unique practice identifier
   * @param practiceName - Name of the practice (e.g., "Echo Practice")
   * @param timeStr - Time string (e.g., "8:00 AM")
   * @param timeSlot - Time slot category (Morning, Afternoon, Evening)
   */
  async schedulePracticeReminderAtTime(
    practiceId: string,
    practiceName: string,
    timeStr: string,
    timeSlot: TimeSlot,
  ): Promise<void> {
    // 1. Check permissions first
    const hasPermission = await this.checkPermissions();
    if (!hasPermission) {
      const granted = await this.requestPermissions();
      if (!granted) return;
    }

    // 2. Ensure Android channel exists
    await ensureChannelWithId("default");

    // 3. Cancel existing
    await this.cancelPracticeReminder(practiceId);

    const { hour, minute } = parseTimeString(timeStr);
    let trigger: Notifications.NotificationTriggerInput;
    try {
      trigger = getDailyTrigger(hour, minute);
    } catch (err) {
      console.error("[schedulePracticeReminderAtTime] Invalid trigger params:", err);
      return;
    }

    console.log(
      `[schedulePracticeReminderAtTime] Scheduling daily at ${hour}:${minute}`,
    );

    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: "Practice Reminder",
        body: `Time for your ${practiceName}`,
        data: { practiceId, timeSlot, specificTime: timeStr },
        sound: true,
      },
      trigger,
    });

    // Store in AsyncStorage
    const reminders = await getAllReminders();
    reminders[practiceId] = {
      practiceId,
      practiceName,
      times: [timeSlot],
      notificationIds: [id],
      createdAt: new Date().toISOString(),
    };
    await saveAllReminders(reminders);
  },

  /**
   * Cancel all reminders for a specific practice
   * @param practiceId - Unique practice identifier
   */
  async cancelPracticeReminder(practiceId: string): Promise<void> {
    const reminders = await getAllReminders();
    const reminder = reminders[practiceId];

    if (reminder) {
      // Cancel all scheduled notifications for this practice
      for (const id of reminder.notificationIds) {
        try {
          await Notifications.cancelScheduledNotificationAsync(id);
        } catch (error) {
          // Notification may have already fired or been dismissed
          console.warn(`Failed to cancel notification ${id}:`, error);
        }
      }

      // Remove from storage
      delete reminders[practiceId];
      await saveAllReminders(reminders);
    }
  },

  /**
   * Get reminder for a specific practice
   * @param practiceId - Unique practice identifier
   * @returns PracticeReminder or null if not found
   */
  async getPracticeReminder(
    practiceId: string,
  ): Promise<PracticeReminder | null> {
    const reminders = await getAllReminders();
    return reminders[practiceId] || null;
  },

  /**
   * Get all scheduled notifications (useful for debugging)
   */
  async getScheduledNotifications(): Promise<
    Notifications.NotificationRequest[]
  > {
    return await Notifications.getAllScheduledNotificationsAsync();
  },

  /**
   * Clear all practice reminders
   */
  async clearAllReminders(): Promise<void> {
    const reminders = await getAllReminders();

    // Cancel all notifications
    for (const reminder of Object.values(reminders)) {
      for (const id of reminder.notificationIds) {
        try {
          await Notifications.cancelScheduledNotificationAsync(id);
        } catch (error) {
          console.warn(`Failed to cancel notification ${id}:`, error);
        }
      }
    }

    // Clear storage
    await AsyncStorage.removeItem(STORAGE_KEY);
  },

  /**
   * Cancel all scheduled group reminders (sequence + recurring)
   */
  async cancelAllGroupNotifications(): Promise<void> {
    try {
      const scheduled = await Notifications.getAllScheduledNotificationsAsync();
      const targets = scheduled.filter((request) => {
        const data = request.content?.data as any;
        return data?.type === "group_sequence" || data?.type === "group_recurring";
      });

      for (const request of targets) {
        await Notifications.cancelScheduledNotificationAsync(
          request.identifier,
        );
      }
    } catch (error) {
      console.error("Failed to cancel group notifications:", error);
    }
  },

  /**
   * Clear every locally scheduled notification and related reminder state.
   * Use when signing out or deleting an account to avoid stale reminders.
   */
  async clearAllLocalNotifications(): Promise<void> {
    try {
      await this.clearAllReminders();
      await this.cancelAllGroupNotifications();
      await Notifications.cancelAllScheduledNotificationsAsync();
    } catch (error) {
      console.error("[notificationService] Failed to clear local notifications:", error);
    }
  },

  /**
   * Check if notifications are enabled
   */
  async checkPermissions(): Promise<boolean> {
    const { status } = await Notifications.getPermissionsAsync();
    return status === "granted";
  },

  /**
   * Request notification permissions
   * Returns true if granted, false otherwise
   */
  async requestPermissions(): Promise<boolean> {
    const { status: existingStatus } =
      await Notifications.getPermissionsAsync();
    if (existingStatus === "granted") {
      return true;
    }

    const { status } = await Notifications.requestPermissionsAsync();
    return status === "granted";
  },

  /**
   * Register for push notifications and get Expo push token
   * This token is used for batch reflection notifications
   * @param skipPermissionRequest - If true, skip requesting permissions and only proceed if already granted
   * @returns Expo push token string or null if registration fails
   */
  async registerForPushNotifications(skipPermissionRequest: boolean = false): Promise<string | null> {
    console.log("[registerForPushNotifications] Starting...");
    console.log(
      "[registerForPushNotifications] Device.isDevice:",
      Device.isDevice,
    );
    console.log("[registerForPushNotifications] Platform.OS:", Platform.OS);

    // Push notifications only work on physical devices.
    if (!Device.isDevice) {
      console.log(
        "[registerForPushNotifications] Skipping registration on simulator/emulator",
      );
      return null;
    }

    // Check/request permissions
    if (skipPermissionRequest) {
      console.log("[registerForPushNotifications] Skipping permission request (caller will handle)");
      const hasPermission = await this.checkPermissions();
      console.log(
        "[registerForPushNotifications] Permission check result:",
        hasPermission,
      );

      if (!hasPermission) {
        console.log(
          "[registerForPushNotifications] FAILED: Permission not granted and skipPermissionRequest=true",
        );
        return null;
      }
    } else {
      console.log("[registerForPushNotifications] Requesting permissions...");
      const hasPermission = await this.requestPermissions();
      console.log(
        "[registerForPushNotifications] Permission result:",
        hasPermission,
      );

      if (!hasPermission) {
        console.log(
          "[registerForPushNotifications] FAILED: Permission denied by user",
        );
        return null;
      }
    }

    try {
      // Set up Android notification channel
      if (Platform.OS === "android") {
        console.log(
          "[registerForPushNotifications] Setting up Android notification channel...",
        );
        await Notifications.setNotificationChannelAsync("default", {
          name: "default",
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: "#F5D5C8", // Peach color
        });
        console.log("[registerForPushNotifications] Android channel created");
      }

      const projectId =
        Constants.expoConfig?.extra?.eas?.projectId ??
        Constants.easConfigProjectID ??
        "4a924617-05b2-4834-beb6-053c3f240440";

      console.log("[registerForPushNotifications] Using projectId:", projectId);

      // In development / local builds, we sometimes need to specify the experienceId
      // because the slug/owner might be different from the production project.
      const experienceId = Constants.expoConfig?.owner
        ? `@${Constants.expoConfig.owner}/${Constants.expoConfig.slug}`
        : undefined;

      console.log("[registerForPushNotifications] Getting Expo push token...");
      const token = await Notifications.getExpoPushTokenAsync({
        projectId,
      });

      console.log("[registerForPushNotifications] SUCCESS! Token:", token.data);
      return token.data;
    } catch (error) {
      console.error("[registerForPushNotifications] ERROR:", error);
      return null;
    }
  },

  /**
   * Set up notification handlers for foreground notifications
   * Call this once at app startup
   */
  setupNotificationHandlers(): void {
    // Handle notifications received while app is in foreground
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldPlaySound: true,
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });
  },

  /**
   * Ensure specific notification channel for Practice Reminders exists
   */
  async ensureGroupReminderChannel() {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("practice_reminders", {
        name: "Practice Reminders",
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: "#F5D5C8",
        sound: "default",
      });
    }
  },

  /**
   * Schedule a group reminder sequence (3-day flow or boost 12h flow)
   * Normal: T+24h, T+48h
   * Boost: T+6h, T+12h
   */
  async scheduleGroupReminderSequence(
    reflectionId: string,
    baseTime: Date, // usually reflection.created_at
    isSimulation: boolean = false,
    isBoostActive: boolean = false,
  ): Promise<string[]> {
    // 1. Check permissions first
    const hasPermission = await this.checkPermissions();
    console.log(
      `[scheduleGroupReminderSequence] Has permissions: ${hasPermission}, isSimulation: ${isSimulation}`,
    );

    if (!hasPermission) {
      console.log(
        "[scheduleGroupReminderSequence] Permissions not granted, attempting request...",
      );
      const granted = await this.requestPermissions();
      console.log(
        `[scheduleGroupReminderSequence] Permission request result: ${granted}`,
      );
      if (!granted) {
        console.warn(
          "[scheduleGroupReminderSequence] Permission denied. Skipping reminders.",
        );
        return [];
      }
    }

    await this.ensureGroupReminderChannel();

    const notificationIds: string[] = [];

    // Define the sequence of notifications
    // If simulation, use short intervals. Otherwise use real timing based on boost status.
    // Boost: 6h and 12h | Normal: 24h and 48h
    const scheduleItems = isBoostActive
      ? [
          {
            delay: isSimulation ? 20 * 1000 : 6 * 60 * 60 * 1000, // Naming: +6 hrs
            title: "Your second practice is ready",
            body: "A few words to name what matters.",
            day: 1,
            subtype: "unlock",
          },
          {
            delay: isSimulation ? 30 * 1000 : 12 * 60 * 60 * 1000, // Walking: +12 hrs
            title: "Your final practice for today is here",
            body: "Something to carry into your day.",
            day: 2,
            subtype: "unlock",
          },
        ]
      : [
          {
            delay: isSimulation ? 20 * 1000 : 24 * 60 * 60 * 1000, // Day 1: +24 hrs
            title: "Keep Reflecting",
            body: "Day 2 — revisit yesterday's insight with fresh eyes.",
            day: 1,
            subtype: "unlock",
          },
          {
            delay: isSimulation ? 30 * 1000 : 48 * 60 * 60 * 1000, // Day 2: +48 hrs
            title: "Final Practice",
            body: "Day 3 — one last reflection to make this wisdom yours.",
            day: 2,
            subtype: "unlock",
          },
        ];

    for (let i = 0; i < scheduleItems.length; i++) {
      const item = scheduleItems[i];
      const triggerDate = new Date(baseTime.getTime() + item.delay);

      // Don't schedule if time has passed
      if (triggerDate.getTime() <= Date.now()) continue;

      try {
        const id = await Notifications.scheduleNotificationAsync({
          content: {
            title: item.title,
            body: item.body,
            data: {
              reflectionId,
              day: item.day,
              type: "group_sequence",
              subtype: item.subtype,
              generationType: "realtime",
            },
            sound: true,
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: triggerDate,
          },
        });
        console.log(
          `[scheduleGroupReminderSequence] Scheduled '${item.body}' (ID: ${id}) at ${triggerDate.toLocaleTimeString()}`,
        );
        notificationIds.push(id);
      } catch (error) {
        console.error(
          `[scheduleGroupReminderSequence] Failed to schedule item ${i}:`,
          error,
        );
      }
    }
    return notificationIds;
  },

  /**
   * Schedule a recurring group reminder (Once/Daily/Weekly/Monthly)
   */
  async scheduleGroupRecurringReminder(
    reflectionId: string,
    hour: number,
    minute: number,
    type: "once" | "daily" | "weekly" | "monthly",
    selectedDate: Date, // Use the selected date for once/weekly/monthly context
    groupTheme?: string,
  ): Promise<string> {
    const hasPermission = await this.checkPermissions();
    if (!hasPermission) {
      const granted = await this.requestPermissions();
      if (!granted) {
        throw new Error(
          "[scheduleGroupRecurringReminder] Notification permission not granted",
        );
      }
    }

    if (!isFiniteIntInRange(hour, 0, 23) || !isFiniteIntInRange(minute, 0, 59)) {
      throw new Error(
        `[scheduleGroupRecurringReminder] Invalid time components hour=${String(hour)} minute=${String(minute)}`,
      );
    }

    if (!isValidDate(selectedDate)) {
      throw new Error(
        `[scheduleGroupRecurringReminder] Invalid selectedDate: ${String(selectedDate)}`,
      );
    }

    await this.ensureGroupReminderChannel();

    // Initialize with a default to satisfy TS, though it will be overwritten
    let trigger: Notifications.NotificationTriggerInput = {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour,
      minute,
    };

    if (Platform.OS === "android") {
      if (type === "once") {
        // One-time notification at specific date/time
        if (!isValidDate(selectedDate)) {
          throw new Error(
            "[scheduleGroupRecurringReminder] Invalid selectedDate for once trigger",
          );
        }
        trigger = {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: selectedDate,
        };
      } else if (type === "daily") {
        trigger = {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour,
          minute,
        };
      } else if (type === "weekly") {
        const weekday = selectedDate.getDay() + 1;
        if (!isFiniteIntInRange(weekday, 1, 7)) {
          throw new Error(
            `[scheduleGroupRecurringReminder] Invalid weekday=${String(weekday)}`,
          );
        }
        trigger = {
          type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
          hour,
          minute,
          weekday, // 1-7 (Sunday=1)
        };
      } else {
        // monthly
        const day = selectedDate.getDate();
        if (!isFiniteIntInRange(day, 1, 31)) {
          throw new Error(
            `[scheduleGroupRecurringReminder] Invalid day-of-month=${String(day)}`,
          );
        }
        trigger = {
          type: Notifications.SchedulableTriggerInputTypes.CALENDAR,
          hour,
          minute,
          day,
          repeats: true,
        };
      }
    } else {
      if (type === "once") {
        // One-time notification at specific date/time
        if (!isValidDate(selectedDate)) {
          throw new Error(
            "[scheduleGroupRecurringReminder] Invalid selectedDate for once trigger",
          );
        }
        trigger = {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: selectedDate,
        };
      } else if (type === "daily") {
        trigger = {
          type: Notifications.SchedulableTriggerInputTypes.CALENDAR,
          hour,
          minute,
          second: 0,
          repeats: true,
        };
      } else if (type === "weekly") {
        const weekday = selectedDate.getDay() + 1;
        if (!isFiniteIntInRange(weekday, 1, 7)) {
          throw new Error(
            `[scheduleGroupRecurringReminder] Invalid weekday=${String(weekday)}`,
          );
        }
        trigger = {
          type: Notifications.SchedulableTriggerInputTypes.CALENDAR,
          hour,
          minute,
          second: 0,
          weekday, // 1-7 (Sunday=1)
          repeats: true,
        };
      } else {
        // monthly
        const day = selectedDate.getDate();
        if (!isFiniteIntInRange(day, 1, 31)) {
          throw new Error(
            `[scheduleGroupRecurringReminder] Invalid day-of-month=${String(day)}`,
          );
        }
        trigger = {
          type: Notifications.SchedulableTriggerInputTypes.CALENDAR,
          hour,
          minute,
          second: 0,
          day,
          repeats: true,
        };
      }
    }

    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: "Practice Reminder",
        body: groupTheme
          ? `You saved a ${groupTheme} practice to revisit. Tap to return to it.`
          : "You saved a practice to revisit. Tap to return to it.",
        data: {
          reflectionId,
          type: "group_recurring",
          subtype: "reminder",
          recurrenceType: type // Pass type (once, daily, etc) for cleanup logic
        },
        sound: true, // Use default sound or custom if configured
      },
      trigger,
    });
    return id;
  },

  /**
   * Cancel all reminders for a specific group (reflectionId)
   */
  async cancelGroupReminders(notificationIds: string[]): Promise<void> {
    for (const id of notificationIds) {
      try {
        await Notifications.cancelScheduledNotificationAsync(id);
      } catch (error) {
        console.warn(`[cancelGroupReminders] Failed to cancel ${id}:`, error);
      }
    }
  },

  /**
   * Cancel specific notifications for a practice group on a specific day
   * Used when a user completes a practice before the reminder triggers
   */
  async cancelSpecificGroupPracticeReminder(
    reflectionId: string,
    day: number,
  ): Promise<void> {
    try {
      const scheduled = await Notifications.getAllScheduledNotificationsAsync();

      for (const request of scheduled) {
        const data = request.content.data;
        // Match by reflectionId, day, and type
        if (
          data &&
          data.reflectionId === reflectionId &&
          data.day === day &&
          data.type === "group_sequence"
        ) {
          await Notifications.cancelScheduledNotificationAsync(
            request.identifier,
          );
          console.log(
            `[cancelSpecificGroupPracticeReminder] Canceled notification ${request.identifier} for reflection ${reflectionId}, day ${day}`,
          );
        }
      }
    } catch (error) {
      console.error(
        "[cancelSpecificGroupPracticeReminder] Error while cancelling specific reminders:",
        error,
      );
    }
  },
};
