import {
  View,
  Pressable,
  Image,
  Modal,
  ScrollView,
  ActivityIndicator,
  Alert,
  Linking,
  LayoutAnimation,
  Platform,
  UIManager,
  Animated,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { useState, useMemo, useRef, useEffect, useCallback } from "react";
import { GlowingAnimation, Button, CustomAlert } from "@/components/ui";
import { ScreenHeader, ResponsiveText } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { PathContextStrip } from "@/components/path";
import { Ionicons } from "@expo/vector-icons";
import { usePractices } from "@/hooks";
import { usePath } from "@/hooks/usePath";
import { supabase } from "@/lib/supabase";
import { getHebrewAwareTextStyle } from "@/utils/hebrew";
import { useGroupReminder } from "@/hooks/useGroupReminder";
import { TimeSlot } from "@/services";
import * as Notifications from "expo-notifications";
import { sanitizeServerError } from "@/utils/errorUtils";

if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const AnimatedSafeAreaView = Animated.createAnimatedComponent(SafeAreaView);

// Time ranges for each slot
const TIME_RANGES: Record<
  TimeSlot,
  { start: number; end: number; label: string }
> = {
  Morning: { start: 0, end: 12, label: "12:00 AM - 12:00 PM" },
  Afternoon: { start: 12, end: 16, label: "12:00 PM - 4:00 PM" },
  Evening: { start: 16, end: 20, label: "4:00 PM - 8:00 PM" },
};

// Generate time options for a given range
const generateTimeOptions = (startHour: number, endHour: number): string[] => {
  const times: string[] = [];
  for (let hour = startHour; hour <= endHour; hour++) {
    for (let minute = 0; minute < 60; minute += 15) {
      if (hour === endHour && minute > 0) continue;
      const displayHour = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour;
      const period = hour < 12 ? "AM" : "PM";
      const displayMinute = minute.toString().padStart(2, "0");
      times.push(`${displayHour}:${displayMinute} ${period}`);
    }
  }
  return times;
};

// Convert display time to 24h format for notifications
const parseTimeToHourMinute = (
  timeStr: string,
): { hour: number; minute: number } => {
  const [time, period] = timeStr.split(" ");
  const [hourStr, minuteStr] = time.split(":");
  let hour = parseInt(hourStr, 10);
  const minute = parseInt(minuteStr, 10);
  if (period === "PM" && hour !== 12) hour += 12;
  if (period === "AM" && hour === 12) hour = 0;
  return { hour, minute };
};

export default function PracticeDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { scale } = useResponsiveLayout();
  // Orb shrinks on compact devices so a long practice description never has to
  // fight it for vertical space.
  const orbSize = scale({ compact: 120, regular: 150, wide: 180 });
  const [showReminderModal, setShowReminderModal] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<TimeSlot>("Morning");
  const [selectedTime, setSelectedTime] = useState<string>("");
  const [isScheduling, setIsScheduling] = useState(false);
  const [isCompleting, setIsCompleting] = useState(false);
  const [showErrorAlert, setShowErrorAlert] = useState(false);
  const [errorAlertMessage, setErrorAlertMessage] = useState("");
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const timeScrollRef = useRef<ScrollView>(null);

  const {
    practices,
    isLoading: isPracticesLoading,
    error,
    markComplete,
    refresh,
  } = usePractices();

  const practice = useMemo(() => {
    if (!id || !practices.length) return null;
    return practices.find((p) => p.id === id) || null;
  }, [id, practices]);

  // Path v0.1 — when the practice's reflection belongs to a Path, show the
  // peach "Day N of your Path · <intention>" strip above the practice card.
  // We resolve `path_id` + `journey_day` directly from the reflections row;
  // the intention comes from usePath().activePath when it matches.
  const { activePath } = usePath();
  const [pathContext, setPathContext] = useState<{
    day: number;
    intention: string;
  } | null>(null);

  // Depend on the activePath *primitives* (not the object, whose reference
  // churns on focus refetches) and resolve straight into the final value —
  // never clear to null mid-resolve, which would unmount the strip and replay
  // its entrance animation each time the effect re-fired.
  const activePathId = activePath?.id;
  const activePathIntention = activePath?.intention;
  useEffect(() => {
    let cancelled = false;
    const reflectionId = practice?.reflectionId;
    if (!reflectionId) {
      setPathContext(null);
      return;
    }

    void (async () => {
      const { data, error: refErr } = await supabase
        .from("reflections")
        .select("path_id, journey_day")
        .eq("id", reflectionId)
        .maybeSingle();
      if (cancelled) return;
      if (refErr || !data?.path_id || !data.journey_day) {
        setPathContext(null);
        return;
      }

      // Prefer the active path's intention; if it doesn't match, fetch.
      if (activePathId === data.path_id && activePathIntention) {
        setPathContext({ day: data.journey_day, intention: activePathIntention });
        return;
      }
      const { data: pathRow } = await supabase
        .from("paths")
        .select("intention")
        .eq("id", data.path_id)
        .maybeSingle();
      if (!cancelled) {
        setPathContext(
          pathRow?.intention
            ? { day: data.journey_day, intention: pathRow.intention }
            : null,
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [practice?.reflectionId, activePathId, activePathIntention]);

  const groupPractices = useMemo(() => {
    if (!practice || !practices.length) return [];
    return practices
      .filter((p) => p.reflectionId === practice.reflectionId)
      .sort((a, b) => a.dayNumber - b.dayNumber);
  }, [practice, practices]);

  const currentIndex = useMemo(() => {
    if (!practice || !groupPractices.length) return -1;
    return groupPractices.findIndex((p) => p.id === practice.id);
  }, [practice, groupPractices]);

  const handlePrev = () => {
    if (currentIndex > 0) {
      router.replace(
        `/(screens)/practice/${groupPractices[currentIndex - 1].id}` as any,
      );
    } else {
      router.back();
    }
  };

  const handleBackPress = useCallback(() => {
    router.back();
  }, []);

  const handleNext = () => {
    if (currentIndex < groupPractices.length - 1) {
      router.replace(
        `/(screens)/practice/${groupPractices[currentIndex + 1].id}` as any,
      );
    }
  };

  const {
    reminder,
    setRecurringReminder,
    cancelReminder,
  } = useGroupReminder(practice ? practice.reflectionId : "");

  const availableTimes = useMemo(() => {
    const range = TIME_RANGES[selectedSlot];
    return generateTimeOptions(range.start, range.end);
  }, [selectedSlot]);

  useEffect(() => {
    if (availableTimes.length > 0) {
      const defaults: Record<TimeSlot, string> = {
        Morning: "8:00 AM",
        Afternoon: "1:00 PM",
        Evening: "6:00 PM",
      };
      const defaultTime = defaults[selectedSlot];
      if (availableTimes.includes(defaultTime)) {
        setSelectedTime(defaultTime);
      } else {
        setSelectedTime(availableTimes[Math.floor(availableTimes.length / 2)]);
      }
      setTimeout(() => {
        timeScrollRef.current?.scrollTo({ x: 0, animated: false });
      }, 100);
    }
  }, [selectedSlot, availableTimes]);

  const handleRetryDetailFetch = useCallback(async () => {
    setShowErrorAlert(false);
    if (!refresh) return;

    try {
      await refresh();
    } catch (err) {
      console.error("Retry fetch failed:", err);
    }
  }, [refresh]);

  useEffect(() => {
    if (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      setErrorAlertMessage(sanitizeServerError(errorMessage));
      setShowErrorAlert(true);
    } else {
      setErrorAlertMessage("");
      setShowErrorAlert(false);
    }
  }, [error]);

  const handleMarkComplete = async () => {
    if (!practice) return;
    setIsCompleting(true);
    try {
      await markComplete(practice.id);
      // Move to next practice if available, otherwise go back
      if (currentIndex < groupPractices.length - 1) {
        handleNext();
      } else {
        router.back();
      }
    } catch (err) {
      console.error("Failed to mark complete:", err);
      Alert.alert("Error", "Failed to mark as complete. Please try again.");
    } finally {
      setIsCompleting(false);
    }
  };


  const handleConfirmReminder = async () => {
    if (!selectedTime || !practice) return;
    const { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") {
      setShowReminderModal(false);
      Alert.alert(
        "Notifications Disabled",
        "Please enable notifications to receive practice reminders.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Open Settings", onPress: () => Linking.openSettings() },
        ],
      );
      return;
    }
    setIsScheduling(true);
    try {
      const { hour, minute } = parseTimeToHourMinute(selectedTime);
      const date = new Date();
      date.setHours(hour, minute, 0, 0);
      await setRecurringReminder(date, "daily");
      setShowReminderModal(false);
      Alert.alert(
        "Reminder Set",
        `You'll be reminded daily at ${selectedTime}`,
      );
    } catch (err) {
      console.error("Failed to set reminder:", err);
      const message =
        err instanceof Error && err.message
          ? err.message
          : "Failed to set reminder. Please try again.";
      Alert.alert("Error", message);
    } finally {
      setIsScheduling(false);
    }
  };

  const handleCloseModal = () => setShowReminderModal(false);
  const handleSlotSelect = (slot: TimeSlot) => setSelectedSlot(slot);

  // Only show loading when we truly have no practice data yet
  useEffect(() => {
    LayoutAnimation.configureNext(
      LayoutAnimation.create(
        220,
        LayoutAnimation.Types.easeInEaseOut,
        LayoutAnimation.Properties.opacity,
      ),
    );

    fadeAnim.setValue(0);
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [practice?.id, fadeAnim]);




  const isPracticeLoading = isPracticesLoading && !practice;

  const isCompleted = practice ? (practice.completionCount || 0) > 0 : false;
  const timingLabel = practice
    ? practice.isToday
      ? "Try this today"
      : practice.isPast
        ? "Past practice"
        : "Coming up"
    : "Practice";

  console.log(
    "pacticeLoading", isPracticeLoading,
    // "practice", practice
  );

  return (
    <SafeAreaView
      className="flex-1 bg-dark mx-4"
    // style={{ opacity: fadeAnim }}
    >
      <Animated.View style={{ opacity: fadeAnim }} className="flex-1">
        <ScreenHeader
          titleContent={
            <View className="flex-row items-center gap-2">
              <View>
                <ResponsiveText size="heading" className="text-light font-bricolage-bold" numberOfLines={1}>
                  {practice?.name}
                </ResponsiveText>
              </View>
            </View>
          }
          onBackPress={handleBackPress}
          rightAction="none"
        />

        {pathContext ? (
          <PathContextStrip
            day={pathContext.day}
            intention={pathContext.intention}
          />
        ) : null}

        <ScrollView
          className="flex-1"
          contentContainerStyle={{ flexGrow: 1 }}
          showsVerticalScrollIndicator={false}
        >
          {isPracticeLoading ? (
            <View className="flex-1 items-center justify-center">
              <ActivityIndicator size="large" color="#F4F6FF" />
            </View>
          ) : practice ? (
            <>
              <View className="bg-night rounded-3xl p-5 mb-8">
                <ResponsiveText
                  size="xlarge"
                  className="text-peach font-young-serif text-center"
                  style={{ lineHeight: scale({ compact: 24, regular: 26, wide: 28 }) }}
                >
                  {timingLabel}
                </ResponsiveText>
                <ResponsiveText
                  size="small"
                  className="text-light/50 font-bricolage text-center mt-1"
                >
                  {practice.when}
                </ResponsiveText>
              </View>

              {/* Center content with Next button. minHeight keeps the orb's
                  row from collapsing under a long description (which used to
                  make the orb overflow into the text). */}
              <View
                className="flex-row items-center justify-center relative"
                style={{ flex: 1, minHeight: orbSize, paddingVertical: 16 }}
              >
                <Pressable
                  onPress={handlePrev}
                  disabled={currentIndex <= 0}
                  className="absolute left-[-8] w-14 h-14 rounded-full items-center justify-center"
                  style={{
                    top: "50%",
                    transform: [{ translateY: -28 }],
                    opacity: currentIndex <= 0 ? 0.25 : 1,
                  }}
                >
                  <Ionicons name="chevron-back" size={32} color="#fff" />
                </Pressable>
                <View className="items-center justify-center">
                  <GlowingAnimation shape="orb" size={orbSize} />
                </View>

                <Pressable
                  onPress={handleNext}
                  disabled={currentIndex >= groupPractices.length - 1}
                  className="absolute right-[-8] w-14 h-14 rounded-full items-center justify-center"
                  style={{
                    top: "50%",
                    transform: [{ translateY: -28 }],
                    opacity: currentIndex >= groupPractices.length - 1 ? 0.25 : 1,
                  }}
                >
                  <Ionicons name="chevron-forward" size={32} color="#fff" />
                </Pressable>
              </View>

              <View className="bg-night rounded-3xl p-5 mb-6">
                <ResponsiveText
                  size="small"
                  className="text-light/50 font-bricolage mb-2"
                  style={{
                    ...getHebrewAwareTextStyle(practice.title, "center"),
                  }}
                >
                  {practice.title}
                </ResponsiveText>
                <ResponsiveText
                  size="subheading"
                  className="text-light font-bricolage"
                  style={{
                    ...getHebrewAwareTextStyle(practice.description, "center"),
                  }}
                >
                  {practice.description}
                </ResponsiveText>
              </View>

              <View className="mt-auto mb-8 gap-4">
                {(practice.isToday || practice.isPast) && (
                  <Button
                    onPress={handleMarkComplete}
                    loading={isCompleting}
                    color="peach"
                  >
                    {isCompleted ? "Do it again" : "I'm done"}
                  </Button>
                )}
                {practice.isFuture && (
                  <Button onPress={() => router.back()}>Done</Button>
                )}
              </View>
            </>
          ) : (
            <View className="flex-1 items-center justify-center">
              <ResponsiveText size="body" className="text-light/50 text-center font-bricolage">
                Practice not found
              </ResponsiveText>
            </View>
          )}
        </ScrollView>
      </Animated.View>

      <Modal
        visible={showReminderModal}
        transparent
        animationType="slide"
        onRequestClose={handleCloseModal}
      >
        <View className="flex-1 bg-black/50 justify-end">
          <View className="bg-night rounded-t-3xl p-6 border-t-2 border-sky">
            <View className="flex-row items-center justify-between mb-6">
              <ResponsiveText
                size="xlarge"
                className="text-light font-bricolage-semibold"
              >
                Remind me
              </ResponsiveText>
              <Pressable onPress={handleCloseModal}>
                <Ionicons name="close" size={24} color="#F4F6FF" />
              </Pressable>
            </View>
            <View className="flex-row justify-center gap-3 mb-4">
              {(["Morning", "Afternoon", "Evening"] as TimeSlot[]).map(
                (slot) => (
                  <Pressable
                    key={slot}
                    onPress={() => handleSlotSelect(slot)}
                    className={`px-5 py-3 rounded-3xl border ${selectedSlot === slot ? "bg-peach border-peach" : "bg-dark border-peach"}`}
                  >
                    <ResponsiveText
                      size="subheading"
                      className={`font-bricolage ${selectedSlot === slot ? "text-dark" : "text-peach"}`}
                    >
                      {slot}
                    </ResponsiveText>
                  </Pressable>
                ),
              )}
            </View>
            <View className="bg-dark rounded-2xl p-4 mb-6">
              <ResponsiveText
                size="small"
                className="text-light/50 font-bricolage text-center mb-3"
              >
                {TIME_RANGES[selectedSlot].label}
              </ResponsiveText>
              <ScrollView
                ref={timeScrollRef}
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}
              >
                {availableTimes.map((time) => (
                  <Pressable
                    key={time}
                    onPress={() => setSelectedTime(time)}
                    className={`px-4 py-3 rounded-2xl min-w-[90px] items-center ${selectedTime === time ? "bg-sky" : "bg-night border border-light/20"}`}
                  >
                    <ResponsiveText
                      size="body"
                      className={`font-bricolage ${selectedTime === time ? "text-dark font-semibold" : "text-light"}`}
                    >
                      {time}
                    </ResponsiveText>
                  </Pressable>
                ))}
              </ScrollView>
              {selectedTime && (
                <View className="mt-4 items-center">
                  <ResponsiveText
                    size="small"
                    className="text-light/50 font-bricolage"
                  >
                    Reminder will be set for
                  </ResponsiveText>
                  <ResponsiveText
                    size="heading"
                    className="text-sky font-bricolage-semibold mt-1"
                  >
                    {selectedTime}
                  </ResponsiveText>
                </View>
              )}
            </View>
            <Button
              onPress={handleConfirmReminder}
              disabled={!selectedTime || isScheduling}
            >
              {isScheduling ? "Setting..." : "Set reminder"}
            </Button>
          </View>
        </View>
      </Modal>

      <CustomAlert
        visible={showErrorAlert}
        title="Error"
        message={
          errorAlertMessage || "Failed to load practice details. Please try again."
        }
        primaryButton={{
          text: "Retry",
          onPress: handleRetryDetailFetch,
        }}
        secondaryButton={{
          text: "Close",
          onPress: () => setShowErrorAlert(false),
        }}
        onRequestClose={() => setShowErrorAlert(false)}
      />
    </SafeAreaView>
  );
}
