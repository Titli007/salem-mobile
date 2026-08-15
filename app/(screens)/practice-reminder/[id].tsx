import {
  View,
  Pressable,
  ScrollView,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { useState, useEffect } from "react";
import { Ionicons } from "@expo/vector-icons";
import DatePicker from "react-native-date-picker";
import * as Linking from "expo-linking";
import { useGroupReminder } from "@/hooks/useGroupReminder";
import { usePractices } from "@/hooks/usePractices";
import { CustomAlert } from "@/components/ui/CustomAlert";
import { ScreenHeader } from "@/components/shared/ScreenHeader";
import { ResponsiveText } from "@/components/shared";

// Helper function for day suffix (1st, 2nd, 3rd, etc.)
function getDaySuffix(day: number): string {
  if (day >= 11 && day <= 13) return "th";
  switch (day % 10) {
    case 1: return "st";
    case 2: return "nd";
    case 3: return "rd";
    default: return "th";
  }
}

export default function PracticeReminderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { practices } = usePractices();

  // Find the group details
  const group = practices.reduce((found: any, practice) => {
    if (found) return found;
    if (practice.reflectionId === id) {
      return {
        id: practice.reflectionId,
        title: practice.theme || "Reflection Journey",
        date: new Date(practice.reflectionDate),
      };
    }
    return null;
  }, null);

  const { reminder, isLoading, setRecurringReminder, cancelReminder } = useGroupReminder(
    id,
    group?.title || "",
  );

  // Default to current date
  const now = new Date();
  const [selectedDateTime, setSelectedDateTime] = useState<Date>(new Date());
  const [isScheduling, setIsScheduling] = useState(false);
  const [recurrenceType, setRecurrenceType] = useState<
    "once" | "daily" | "weekly" | "monthly"
  >("once");
  const [clashError, setClashError] = useState<string | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [showConfirmAlert, setShowConfirmAlert] = useState(false);
  const [showSuccessAlert, setShowSuccessAlert] = useState(false);
  const [showErrorAlert, setShowErrorAlert] = useState(false);
  const [showNotificationGuideAlert, setShowNotificationGuideAlert] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const isEditingReminder = reminder?.status === "active" && reminder.recurrence_type !== "sequence";

  // Initialize with existing reminder values if editing
  useEffect(() => {
    if (isEditingReminder && reminder?.scheduled_at) {
      const existingDate = new Date(reminder.scheduled_at);
      setSelectedDateTime(existingDate);
      const type = reminder.recurrence_type as any;
      if (["once", "daily", "weekly", "monthly"].includes(type)) {
        setRecurrenceType(type);
      }
    }
  }, [reminder, isEditingReminder]);

  const handleSave = () => {
    setClashError(null);
    setShowConfirmAlert(true);
  };

  const handleConfirmSave = async () => {
    setShowConfirmAlert(false);
    setIsScheduling(true);
    try {
      await setRecurringReminder(
        selectedDateTime,
        recurrenceType,
      );

      setShowSuccessAlert(true);
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : "Failed to set reminder. Please try again.";
      
      // Check if error is related to notifications
      const isNotificationError = 
        message.toLowerCase().includes('notification') ||
        message.toLowerCase().includes('permission') ||
        message.toLowerCase().includes('allow') ||
        message.toLowerCase().includes('enable');
      
      if (isNotificationError) {
        setShowNotificationGuideAlert(true);
      } else {
        setErrorMessage(message);
        setShowErrorAlert(true);
      }
    } finally {
      setIsScheduling(false);
    }
  };

  // Prepare confirmation message for display
  const getFrequencyMessage = () => {
    const timeStr = selectedDateTime.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
    });
    const dateStr = selectedDateTime.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
    const weekday = dateStr.split(",")[0]; // Extract weekday (e.g., "Mon")

    return recurrenceType === "once"
      ? `once on ${dateStr} at ${timeStr}`
      : recurrenceType === "daily"
        ? `every day at ${timeStr}`
        : recurrenceType === "weekly"
          ? `every week on ${weekday} at ${timeStr}`
          : `every month on the ${selectedDateTime.getDate()}${getDaySuffix(selectedDateTime.getDate())} at ${timeStr}`;
  };

  const handleRemove = async () => {
    try {
      await cancelReminder();
      setShowSuccessAlert(true);
    } catch (err) {
      setErrorMessage("Failed to remove reminder.");
      setShowErrorAlert(true);
    }
  };

  if (!group) {
    return (
      <SafeAreaView className="flex-1 bg-dark">
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color="#F4F6FF" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <View className="flex-1 flex-col">
        {/* Header */}
        <View className="mx-4">
          <ScreenHeader 
            title={isEditingReminder ? "Edit Reminder" : "Set Reminder"} 
            onBackPress={() => router.back()} 
            rightAction="none" 
          />
        </View>

        {/* Content */}
        {isLoading ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator size="large" color="#F4F6FF" />
          </View>
        ) : (
          <>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingTop: 16, paddingBottom: 12, paddingHorizontal: 12 }}
              className="flex-1"
            >
              {/* Group Info */}
              <View className="bg-night/50 rounded-2xl p-4 mb-5 border border-light/10">
                <ResponsiveText
                  size="caption"
                  className="text-light/70 font-bricolage uppercase tracking-widest mb-1.5"
                >
                  Practice Group
                </ResponsiveText>
                <ResponsiveText
                  size="body"
                  className="text-light font-bricolage-semibold"
                >
                  {group.title}
                </ResponsiveText>
              </View>

              {/* Date Selection */}
              <View className="mb-5">
                <ResponsiveText
                  size="small"
                  className="text-light/70 font-bricolage uppercase tracking-widest mb-3"
                >
                  Date
                </ResponsiveText>
                <Pressable
                  onPress={() => setShowDatePicker(true)}
                  className="bg-night rounded-2xl p-4 flex-row items-center justify-between border border-light/10"
                >
                  <ResponsiveText
                    size="subheading"
                    className="text-light font-bricolage"
                  >
                    {selectedDateTime.toLocaleDateString("en-US", {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </ResponsiveText>
                  <Ionicons name="calendar-outline" size={24} color="#9195A7" />
                </Pressable>
              </View>

              {/* Time Selection */}
              <View className="mb-5">
                <ResponsiveText
                  size="small"
                  className="text-light/70 font-bricolage uppercase tracking-widest mb-3"
                >
                  Time
                </ResponsiveText>
                <Pressable
                  onPress={() => setShowTimePicker(true)}
                  className="bg-night rounded-2xl p-4 flex-row items-center justify-between border border-light/10"
                >
                  <ResponsiveText
                    size="subheading"
                    className="text-light font-bricolage"
                  >
                    {selectedDateTime.toLocaleTimeString("en-US", {
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </ResponsiveText>
                  <Ionicons name="time-outline" size={24} color="#9195A7" />
                </Pressable>
              </View>

              {/* Recurrence Type Selection */}
              <View className="mb-5">
                <ResponsiveText
                  size="small"
                  className="text-light/70 font-bricolage uppercase tracking-widest mb-3"
                >
                  Repeat
                </ResponsiveText>
                <View className="bg-night rounded-2xl border border-light/10 overflow-hidden">
                  {[
                    { value: "once" as const, label: "Once" },
                    { value: "daily" as const, label: "Every day" },
                    { value: "weekly" as const, label: "Every week" },
                    { value: "monthly" as const, label: "Every month" },
                  ].map((option, index) => (
                    <Pressable
                      key={option.value}
                      onPress={() => {
                        setRecurrenceType(option.value);
                      }}
                      className={`flex-row items-center px-5 py-4 ${index > 0 ? "border-t border-light/5" : ""
                        }`}
                    >
                      <View
                        className={`w-6 h-6 rounded-full border-2 mr-4 items-center justify-center ${recurrenceType === option.value
                          ? "border-peach"
                          : "border-light/30"
                          }`}
                      >
                        {recurrenceType === option.value && (
                          <View className="w-3.5 h-3.5 rounded-full bg-peach" />
                        )}
                      </View>
                      <ResponsiveText
                        size="body"
                        className={`font-bricolage ${recurrenceType === option.value
                          ? "text-light"
                          : "text-light/70"
                          }`}
                      >
                        {option.label}
                      </ResponsiveText>
                    </Pressable>
                  ))}
                </View>
              </View>

              {/* Error Message */}
              {clashError && (
                <View className="bg-red-900/20 border border-red-500/30 rounded-2xl p-3 mb-4">
                  <View className="flex-row items-start gap-2">
                    <Ionicons name="alert-circle" size={16} color="#EF4444" />
                    <ResponsiveText
                      size="caption"
                      className="text-red-400 font-bricolage flex-1"
                    >
                      {clashError}
                    </ResponsiveText>
                  </View>
                </View>
              )}
            </ScrollView>

            {/* Actions */}
            <View style={{ paddingHorizontal: 24 }} className="pb-4 border-t border-light/10 pt-4">
              <Pressable
                onPress={handleSave}
                className={`px-6 py-4 rounded-2xl bg-peach items-center ${isScheduling ? "opacity-50" : ""
                  }`}
                disabled={isScheduling}
              >
                <ResponsiveText
                  size="body"
                  className="text-dark text-center font-bricolage-semibold"
                >
                  {isScheduling
                    ? isEditingReminder
                      ? "Updating..."
                      : "Setting..."
                    : isEditingReminder
                      ? "Update"
                      : "Save"}
                </ResponsiveText>
              </Pressable>
            </View>
          </>
        )}

        {/* Date Picker Modal */}
        <DatePicker
          modal
          open={showDatePicker}
          date={selectedDateTime}
          mode="date"
          theme="dark"
          onConfirm={(date) => {
            setShowDatePicker(false);
            const newDate = new Date(selectedDateTime);
            newDate.setFullYear(date.getFullYear());
            newDate.setMonth(date.getMonth());
            newDate.setDate(date.getDate());
            setSelectedDateTime(newDate);
          }}
          onCancel={() => {
            setShowDatePicker(false);
          }}
        />

        {/* Time Picker Modal */}
        <DatePicker
          modal
          open={showTimePicker}
          date={selectedDateTime}
          mode="time"
          theme="dark"
          onConfirm={(time) => {
            setShowTimePicker(false);
            const newDate = new Date(selectedDateTime);
            newDate.setHours(time.getHours());
            newDate.setMinutes(time.getMinutes());
            setSelectedDateTime(newDate);
          }}
          onCancel={() => {
            setShowTimePicker(false);
          }}
        />

        {/* Confirmation Alert */}
        <CustomAlert
          visible={showConfirmAlert}
          title={isEditingReminder ? "Update Reminder?" : "Set Reminder?"}
          message={`You'll be reminded ${getFrequencyMessage()}`}
          primaryButton={{
            text: isEditingReminder ? "Update" : "Yes",
            onPress: handleConfirmSave,
            loading: isScheduling,
          }}
          secondaryButton={{
            text: "Cancel",
            onPress: () => setShowConfirmAlert(false),
          }}
          onRequestClose={() => setShowConfirmAlert(false)}
        />

        {/* Success Alert */}
        <CustomAlert
          visible={showSuccessAlert}
          title={isEditingReminder ? "Reminder Updated" : "Reminder Set"}
          message={`Your reminder has been ${isEditingReminder ? "updated" : "saved"}.`}
          primaryButton={{
            text: "OK",
            onPress: () => {
              setShowSuccessAlert(false);
              router.back();
            },
          }}
          onRequestClose={() => {
            setShowSuccessAlert(false);
            router.back();
          }}
        />

        {/* Error Alert */}
        <CustomAlert
          visible={showErrorAlert}
          title="Error"
          message={errorMessage}
          primaryButton={{
            text: "OK",
            onPress: () => setShowErrorAlert(false),
            style: "destructive",
          }}
          onRequestClose={() => setShowErrorAlert(false)}
        />

        {/* Notification Guide Alert */}
        <CustomAlert
          visible={showNotificationGuideAlert}
          title="Notifications Required"
          message="To set reminders, you need to enable notifications. Would you like to go to Settings to enable them?"
          primaryButton={{
            text: "Go to Settings",
            onPress: async () => {
              setShowNotificationGuideAlert(false);
              // Open native app settings
              await Linking.openSettings();
            },
          }}
          secondaryButton={{
            text: "Cancel",
            onPress: () => setShowNotificationGuideAlert(false),
          }}
          onRequestClose={() => setShowNotificationGuideAlert(false)}
        />
      </View>
    </SafeAreaView >
  );
}
