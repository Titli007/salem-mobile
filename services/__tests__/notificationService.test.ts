import * as Notifications from "expo-notifications";
import { notificationService } from "../notificationService";
import { PRACTICE_READY_DELAY_MINS } from "@/constants/timeouts";

// Mock Notifications
jest.mock("expo-notifications", () => ({
    scheduleNotificationAsync: jest.fn().mockResolvedValue("test-id"),
    setNotificationChannelAsync: jest.fn().mockResolvedValue({}),
    requestPermissionsAsync: jest.fn().mockResolvedValue({ status: "granted", canAskAgain: true }),
    getNotificationChannelsAsync: jest.fn().mockResolvedValue([]),
    getAllScheduledNotificationsAsync: jest.fn().mockResolvedValue([]),
    cancelScheduledNotificationAsync: jest.fn().mockResolvedValue(undefined),
    SchedulableTriggerInputTypes: {
        DATE: "date",
        TIME_INTERVAL: "timeInterval",
        DAILY: "daily",
        WEEKLY: "weekly",
    },
    getPermissionsAsync: jest.fn().mockResolvedValue({ status: "granted" }),
}));

describe("notificationService - Practice Group reminders", () => {
    const mockReflectionId = "test-reflection-id";
    const mockBaseTime = new Date("2026-02-13T10:00:00Z");

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("should schedule 5 notifications for the practice sequence", async () => {
        const ids = await notificationService.scheduleGroupReminderSequence(
            mockReflectionId,
            mockBaseTime
        );

        expect(ids).toHaveLength(5);
        expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(5);
    });

    it("should calculate correct trigger times for Day 0, 1, and 2", async () => {
        await notificationService.scheduleGroupReminderSequence(
            mockReflectionId,
            mockBaseTime
        );

        const calls = (Notifications.scheduleNotificationAsync as jest.Mock).mock.calls;

        // Day 0: +X mins
        expect(calls[0][0].trigger.date).toEqual(new Date(mockBaseTime.getTime() + PRACTICE_READY_DELAY_MINS * 60 * 1000));

        // Day 1 Unlock: +24 hrs
        expect(calls[1][0].trigger.date).toEqual(new Date(mockBaseTime.getTime() + 24 * 60 * 60 * 1000));

        // Day 1 Ready: +24 hrs + X mins
        expect(calls[2][0].trigger.date).toEqual(new Date(mockBaseTime.getTime() + 24 * 60 * 60 * 1000 + PRACTICE_READY_DELAY_MINS * 60 * 1000));

        // Day 2 Unlock: +48 hrs
        expect(calls[3][0].trigger.date).toEqual(new Date(mockBaseTime.getTime() + 48 * 60 * 60 * 1000));

        // Day 2 Ready: +48 hrs + X mins
        expect(calls[4][0].trigger.date).toEqual(new Date(mockBaseTime.getTime() + 48 * 60 * 60 * 1000 + PRACTICE_READY_DELAY_MINS * 60 * 1000));
    });

    it("should include reflectionId and sequence data in notification payload", async () => {
        await notificationService.scheduleGroupReminderSequence(
            mockReflectionId,
            mockBaseTime
        );

        const firstCall = (Notifications.scheduleNotificationAsync as jest.Mock).mock.calls[0][0];
        expect(firstCall.content.data).toMatchObject({
            reflectionId: mockReflectionId,
            day: 0,
            type: 'group_sequence',
            subtype: 'reminder'
        });
    });

    it("should cancel specific notifications for a reflection and day", async () => {
        const mockScheduled = [
            { identifier: "id-1", content: { data: { reflectionId: "refl-A", day: 0, type: "group_sequence" } } },
            { identifier: "id-2", content: { data: { reflectionId: "refl-A", day: 1, type: "group_sequence" } } },
            { identifier: "id-3", content: { data: { reflectionId: "refl-B", day: 0, type: "group_sequence" } } },
        ];

        (Notifications.getAllScheduledNotificationsAsync as jest.Mock).mockResolvedValue(mockScheduled);
        (Notifications.cancelScheduledNotificationAsync as jest.Mock).mockResolvedValue(undefined);

        await notificationService.cancelSpecificGroupPracticeReminder("refl-A", 0);

        expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith("id-1");
        expect(Notifications.cancelScheduledNotificationAsync).not.toHaveBeenCalledWith("id-2");
        expect(Notifications.cancelScheduledNotificationAsync).not.toHaveBeenCalledWith("id-3");
    });

    it("should skip notifications that would be scheduled in the past", async () => {
        // If base time was 3 days ago, all 5 notifications are in the past
        const oldBaseTime = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);

        const ids = await notificationService.scheduleGroupReminderSequence(
            mockReflectionId,
            oldBaseTime
        );

        expect(ids).toHaveLength(0);
        expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
    });
});
