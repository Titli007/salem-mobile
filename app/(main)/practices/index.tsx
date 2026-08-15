import {
  View,
  Pressable,
  ActivityIndicator,
} from "react-native";
import { FlashList } from "@shopify/flash-list";
import { ResponsiveRefreshControl, ResponsiveText, ScreenTitle } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { usePracticesInfinite } from "@/hooks/usePracticesInfinite";
import { usePath } from "@/hooks/usePath";
import { useSubscription } from "@/hooks/useSubscription";
import {
  PathActivateStrip,
  PathBundleCard,
  PathDayGroup,
  PathLockedDayChild,
} from "@/components/path";
import { pathService } from "@/services/pathService";
import type { PathPracticeDay } from "@/types/path";
import { getHebrewAwareTextStyle } from "@/utils/hebrew";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useIsFocused } from "@react-navigation/native";
import { useGroupReminder } from "@/hooks/useGroupReminder";
import { notificationService } from "@/services/notificationService";
import { useUserStore } from "@/stores/userStore";
import { supabase } from "@/lib/supabase";
import type { Practice } from "@/hooks/usePractices";
import { CustomAlert } from "@/components/ui/CustomAlert";
import { deriveJourneys } from "@/constants/journey";
import { getHebrewLetterForDay } from "@/constants/path";
import { formatRelativeUnlock } from "@/utils/pathPracticeTiming";
import { HEBREW_GLYPH_STYLE } from "@/utils/hebrew";
import { getPathTrialLockInfo } from "@/utils/pathTrialLock";

const sanitizeServerError = (error?: Error | string | null, maxLength = 280) => {
  if (!error) return "";

  // Convert Error object to string if needed
  const message = typeof error === 'string' ? error : error.message || "";

  if (!message) return "";
  const stripped = message.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (!stripped) return message.trim();
  return stripped.length <= maxLength
    ? stripped
    : `${stripped.slice(0, maxLength - 1)}…`;
};

// Separate component for journey group to properly use hooks
const BOOST_TIMINGS = {
  1: "Within 6 hours",
  2: "Within 12 hours",
} as const;

function JourneyGroupItem({
  group,
  onOpenReminderModal,
  onConfirmDeleteReminder,
  isBoostActive,
}: {
  group: any;
  onOpenReminderModal: (group: any, reminder: any) => void;
  onConfirmDeleteReminder: (cancelFn: () => Promise<void>) => void;
  isBoostActive: boolean;
}) {
  const { reminder, setRecurringReminder, cancelReminder, refresh } = useGroupReminder(group.id, group.title);

  // Refresh reminder data when screen comes into focus
  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  // Actual status from DB
  const reminderActive = reminder?.status === "active";

  // Visual state: Active if reminder is set OR if journey is ongoing (mandatory reminder)
  const isVisualActive = reminderActive || group.status === "ongoing";

  // Stable handlers — avoid fresh inline arrows on every render of this row.
  const handleOpenReminder = useCallback(() => {
    onOpenReminderModal(group, reminder);
  }, [onOpenReminderModal, group, reminder]);

  const handleConfirmDelete = useCallback(() => {
    onConfirmDeleteReminder(cancelReminder);
  }, [onConfirmDeleteReminder, cancelReminder]);

  const handleOpenPractice = useCallback((practiceId: string) => {
    router.push(`/(screens)/practice/${practiceId}` as any);
  }, []);

  return (
    <View key={group.id} className="mb-6">
      <View className="flex-row justify-between px-4 mb-3 gap-3">
        <View className="flex-1 pr-2">
          <ResponsiveText
            size="small"
            className="text-[#9195A7] font-bricolage-semibold uppercase tracking-[0.1em]"
            numberOfLines={2}
            ellipsizeMode="tail"
          >
            {group.title} · {group.date
              .toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
              })
              .toUpperCase()}
          </ResponsiveText>
          {/* <Text className="text-[#9195A7] text-sm font-bricolage-semibold uppercase mt-1">
            {group.status === "ongoing" ? "Ongoing" : "Completed"}
          </Text> */}
          {group.status === "ongoing" ? (
            <View className="bg-[#95DCFF]/20 px-2 py-0.5 rounded-full border border-[#95DCFF]/30 mt-1 self-start">
              <ResponsiveText
                size="caption"
                className="text-[#95DCFF] font-bricolage-semibold uppercase"
              >
                Ongoing
              </ResponsiveText>
            </View>
          ) : (
            <View className="bg-peach/20 px-2 py-0.5 rounded-full border border-peach/30 mt-1 self-start">
              <ResponsiveText
                size="caption"
                className="text-peach font-bricolage-semibold uppercase"
              >
                Completed
              </ResponsiveText>
            </View>
          )}
        </View>
        <View className="flex-row items-start gap-2 pl-2">
          {/* Bell icon - always shows, filled if active reminder */}
          <Pressable
            onPress={handleOpenReminder}
            className={`w-9 h-9 items-center justify-center rounded-full ${isVisualActive ? "bg-peach/10 border border-peach/30" : "bg-night border border-light/10"}`}
          >
            <Ionicons
              name={isVisualActive ? "notifications" : "notifications-outline"}
              size={18}
              color={isVisualActive ? "#D4A574" : "#9195A7"}
            />
          </Pressable>
          {/* Trash icon - show for any active custom (non-sequence) reminder */}
          {reminderActive && reminder?.recurrence_type !== "sequence" && (
            <Pressable
              onPress={handleConfirmDelete}
              className="w-9 h-9 items-center justify-center rounded-full bg-night border border-light/10"
            >
              <Ionicons name="trash-outline" size={18} color="#9195A7" />
            </Pressable>
          )}
        </View>
      </View>
      <View className="bg-night rounded-[24px] overflow-hidden">
        {group.practices.map((practice: Practice, index: number) => {
          const isCompleted = practice.completionCount > 0;
          const isLast = index === group.practices.length - 1;
          const defaultSubtitle =
            practice.when && practice.when !== "Now - under 60 seconds"
              ? practice.when
              : practice.title ?? null;
          const boostSubtitle = isBoostActive
            ? BOOST_TIMINGS[practice.dayNumber as keyof typeof BOOST_TIMINGS]
            : undefined;
          const subtitle = boostSubtitle ?? defaultSubtitle;
          return (
            <Pressable
              key={practice.id}
              onPress={() => handleOpenPractice(practice.id)}
              className={`px-6 py-4 flex-row items-center ${!isLast ? "border-b border-light/5" : ""}`}
            >
              <View className="flex-row items-center gap-4 flex-1">
                <View
                  className={`w-8 h-8 rounded-full items-center justify-center ${isCompleted ? "bg-peach/10" : "bg-dark"}`}
                >
                  {isCompleted ? (
                    <Ionicons name="checkmark" size={16} color="#D4A574" />
                  ) : (
                    <ResponsiveText
                      size="caption"
                      className="text-light/30 font-bricolage"
                    >
                      {practice.dayNumber + 1}
                    </ResponsiveText>
                  )}
                </View>
                <View className="flex-1">
                  <ResponsiveText
                    size="subheading"
                    className="text-light font-bricolage-semibold"
                    style={{ ...getHebrewAwareTextStyle(practice.name, "left") }}
                  >
                    {practice.name}
                  </ResponsiveText>
                  {subtitle ? (
                    <ResponsiveText
                      size="small"
                      className="text-[#9195A7] font-bricolage"
                      numberOfLines={1}
                      style={{ ...getHebrewAwareTextStyle(subtitle, "left") }}
                    >
                      {subtitle}
                    </ResponsiveText>
                  ) : null}
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/**
 * Placeholder row for a Path day that hasn't been delivered yet.
 * Renders inside the expanded `PathBundleCard` below the delivered-day
 * groups so the bundle visually represents the whole 7-day arc rather
 * than only the unlocked subset.
 *
 * Two visual states keyed off the day's scheduled_at:
 *   - Scheduled in the future → "Arrives in N hours/days"
 *   - Past its scheduled time but still pending → "Locked · subscribe to
 *     unlock". The backend `deliver-path-day` holds Day 3-7 pending for
 *     trial/free users until they upgrade; once paid the next cron run
 *     delivers and the row is replaced by a real `PathPracticeDayGroupItem`.
 */
function PathPendingDayRow({
  day,
  scheduledAt,
}: {
  day: number;
  scheduledAt: string;
}) {
  const scheduledMs = new Date(scheduledAt).getTime();
  const now = Date.now();
  const isPastDue =
    Number.isFinite(scheduledMs) && scheduledMs <= now;
  const subtitle = isPastDue
    ? "Locked · subscribe to unlock"
    : `Arrives ${formatRelativeUnlock(scheduledMs - now)}`;
  const hebrewLetter = getHebrewLetterForDay(day);

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        paddingVertical: 12,
        paddingHorizontal: 4,
        gap: 12,
        opacity: 0.55,
      }}
    >
      <Ionicons
        name={isPastDue ? "lock-closed-outline" : "hourglass-outline"}
        size={18}
        color="#9E9E9E"
      />
      <View style={{ flex: 1 }}>
        <ResponsiveText
          size="small"
          className="font-bricolage-semibold text-light"
        >
          Day {day}
        </ResponsiveText>
        <ResponsiveText
          size="caption"
          className="font-bricolage text-light/60"
          style={{ marginTop: 2 }}
        >
          {subtitle}
        </ResponsiveText>
      </View>
      {hebrewLetter ? (
        <ResponsiveText
          size="subheading"
          className="font-young-serif"
          style={{
            color: "#9E9E9E",
            opacity: 0.7,
            ...HEBREW_GLYPH_STYLE,
          }}
          allowFontScaling={false}
        >
          {hebrewLetter}
        </ResponsiveText>
      ) : null}
    </View>
  );
}

function PathPracticeDayGroupItem({
  group,
  onOpenPractice,
}: {
  group: PathPracticeDay;
  onOpenPractice: (day: number, index: number) => void;
}) {
  const reflectionId = group.reflectionId ?? "";
  const title = `Path Day ${group.day}`;
  const { reminder, refresh } = useGroupReminder(reflectionId, title);

  useFocusEffect(
    useCallback(() => {
      if (reflectionId) refresh();
    }, [reflectionId, refresh]),
  );

  const reminderActive = reminder?.status === "active";

  const openReminder = useCallback(() => {
    if (!reflectionId) return;
    router.push(`/(screens)/practice-reminder/${reflectionId}` as any);
  }, [reflectionId]);

  const openFirstPractice = useCallback(() => {
    if (!reflectionId) return;
    onOpenPractice(group.day, 0);
  }, [group.day, onOpenPractice, reflectionId]);

  return (
    <PathDayGroup
      group={group}
      reminderActive={reminderActive}
      onReminderPress={reflectionId ? openReminder : undefined}
      onDayPress={reflectionId ? openFirstPractice : undefined}
      onPracticePress={onOpenPractice}
    />
  );
}

export default function PracticesScreen() {
  const insets = useSafeAreaInsets();
  const { isCompactHeight } = useResponsiveLayout();
  const headerTopPadding = Math.max(insets.top > 0 ? 6 : 4, isCompactHeight ? 4 : 6);
  const isFocused = useIsFocused();
  const {
    practices,
    isLoading,
    error,
    refresh,
    isBoostActive,
    hasMore,
    isLoadingMore,
    loadMore,
    retryLoadMore,
    loadMoreError,
  } = usePracticesInfinite();
  const { user } = useUserStore();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showDeleteSuccess, setShowDeleteSuccess] = useState(false);
  const [showDeleteError, setShowDeleteError] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const pendingDeleteFn = useRef<(() => Promise<void>) | null>(null);
  const [showFetchErrorAlert, setShowFetchErrorAlert] = useState(false);
  const [fetchErrorMessage, setFetchErrorMessage] = useState("");

  // Path v0.1 — bundle card surfaced at the top of the Practices list.
  const {
    activePath,
    recentCompletedPath,
    setActivePath,
    setRecentCompletedPath,
  } = usePath();
  const [isActiveBundleExpanded, setIsActiveBundleExpanded] = useState(false);
  const [isCompletedBundleExpanded, setIsCompletedBundleExpanded] =
    useState(false);
  const [pathPracticeDaysActive, setPathPracticeDaysActive] = useState<
    PathPracticeDay[]
  >([]);
  const [pathPracticeDaysCompleted, setPathPracticeDaysCompleted] = useState<
    PathPracticeDay[]
  >([]);
  const [isPathPracticesLoading, setIsPathPracticesLoading] = useState(false);
  // Bumped on every focus so path practices refetch even when the path id is
  // unchanged. A Path's day reflections are generated asynchronously after the
  // path starts, so the first load can race ahead of Day 1's practices.
  const [pathRefreshTick, setPathRefreshTick] = useState(0);

  const { backendStatus } = useSubscription();
  const trialLock = useMemo(
    () => getPathTrialLockInfo(activePath, backendStatus?.status),
    [activePath, backendStatus?.status],
  );
  const lockedDayNumbers = useMemo(
    () => new Set(trialLock.lockedDays.map((d) => d.day)),
    [trialLock.lockedDays],
  );
  const handleActivatePath = useCallback(() => {
    router.push("/(paywall)/renew?source=path" as any);
  }, []);

  useEffect(() => {
    if (!activePath?.id) {
      setPathPracticeDaysActive([]);
      return;
    }
    let cancelled = false;
    setIsPathPracticesLoading(true);
    void pathService
      .getPathPractices(activePath.id, { isBoostActive })
      .then((days) => {
        if (!cancelled) setPathPracticeDaysActive(days);
      })
      .catch((err) => {
        console.warn("[practices] getPathPractices(active) failed", err);
        if (!cancelled) setPathPracticeDaysActive([]);
      })
      .finally(() => {
        if (!cancelled) setIsPathPracticesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activePath?.id, isBoostActive, pathRefreshTick]);

  useEffect(() => {
    if (!recentCompletedPath?.id) {
      setPathPracticeDaysCompleted([]);
      return;
    }
    let cancelled = false;
    void pathService
      .getPathPractices(recentCompletedPath.id, { isBoostActive })
      .then((days) => {
        if (!cancelled) setPathPracticeDaysCompleted(days);
      })
      .catch((err) => {
        console.warn("[practices] getPathPractices(completed) failed", err);
        if (!cancelled) setPathPracticeDaysCompleted([]);
      });
    return () => {
      cancelled = true;
    };
  }, [recentCompletedPath?.id, isBoostActive, pathRefreshTick]);

  const pathPracticesMeta = useMemo(() => {
    if (isPathPracticesLoading) return "Loading practices…";
    if (pathPracticeDaysActive.length === 0 && activePath)
      return "Practices arrive with each day.";
    const ready = pathPracticeDaysActive
      .filter((d) => d.delivered)
      .reduce((sum, d) => sum + d.practices.filter((p) => p.status === "ready").length, 0);
    const completed = pathPracticeDaysActive
      .filter((d) => d.delivered)
      .reduce(
        (sum, d) => sum + d.practices.filter((p) => p.status === "completed").length,
        0,
      );
    const remaining = (7 - pathPracticeDaysActive.filter((d) => d.delivered).length) * 3;
    return `${ready} ready · ${completed} done · ${remaining} to come`;
  }, [pathPracticeDaysActive, isPathPracticesLoading, activePath]);

  // Pull to refresh handler
  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await refresh();
    } finally {
      setIsRefreshing(false);
    }
  }, [refresh]);

  // Keep data fresh whenever the screen regains focus
  useFocusEffect(
    useCallback(() => {
      refresh();
      void Promise.all([
        pathService.getActivePath(),
        pathService.getRecentTerminalPath(),
      ]).then(([active, terminal]) => {
        setActivePath(active);
        setRecentCompletedPath(terminal);
      });
      // Re-pull path practices too, so Day-N practices that landed after the
      // initial load (path reflections generate asynchronously) show up.
      setPathRefreshTick((t) => t + 1);
      console.log("PracticesScreen refreshed on focus");
    }, [refresh, setActivePath, setRecentCompletedPath])
  );

  const journeyConfig = useMemo(() => {
    const sixHours = 6 * 60 * 60 * 1000;
    const dayMs = 24 * 60 * 60 * 1000;
    return {
      journeyLength: 3, // later from client settings
      practiceIntervalMs: isBoostActive ? sixHours : dayMs,
      autoCompleteAfterMs: isBoostActive ? 12 * 60 * 60 * 1000 : 72 * 60 * 60 * 1000,
    };
  }, [isBoostActive]);

  const journeys = useMemo(() => {
    return deriveJourneys(
      practices.filter((practice) => !practice.pathId),
      journeyConfig,
    );
  }, [practices, journeyConfig]);

  // All journeys in one list, most recent first
  const allJourneys = journeys;

  const handleOpenReminderModal = (group: any, reminder: any) => {
    router.push(`/(screens)/practice-reminder/${group.id}` as any);
  };

  const handleConfirmDeleteReminder = (cancelFn: () => Promise<void>) => {
    pendingDeleteFn.current = cancelFn;
    setShowDeleteConfirm(true);
  };

  const handleActivePathPracticePress = useCallback((day: number, index: number) => {
    const group = pathPracticeDaysActive.find((item) => item.day === day);
    const reflectionId = group?.reflectionId;
    if (!reflectionId) return;
    router.push(`/(screens)/practice/${reflectionId}-${index}` as any);
  }, [pathPracticeDaysActive]);

  const handleCompletedPathPracticePress = useCallback((day: number, index: number) => {
    const group = pathPracticeDaysCompleted.find((item) => item.day === day);
    const reflectionId = group?.reflectionId;
    if (!reflectionId) return;
    router.push(`/(screens)/practice/${reflectionId}-${index}` as any);
  }, [pathPracticeDaysCompleted]);

  const handleExecuteDelete = async () => {
    if (!pendingDeleteFn.current) return;

    setShowDeleteConfirm(false);
    setIsDeleting(true);

    try {
      await pendingDeleteFn.current();
      setShowDeleteSuccess(true);
    } catch (err) {
      setShowDeleteError(true);
    } finally {
      setIsDeleting(false);
      pendingDeleteFn.current = null;
    }
  };

  const [clearedReminderIds, setClearedReminderIds] = useState<string[]>([]);
  const clearedReminderIdsRef = useRef<Set<string>>(new Set());

  // Auto-clear reminders for completed groups
  useEffect(() => {
    if (!user?.id || journeys.length === 0) return;

    const completedIds = journeys
      .filter((group) => group.allCompleted || !group.isWithinCycle)
      .map((group) => group.id)
      .filter((id) => !clearedReminderIdsRef.current.has(id));

    if (completedIds.length === 0) return;

    let isCanceled = false;

    const clearCompletedReminders = async () => {
      const { data, error } = await supabase
        .from("practice_group_reminders")
        .select("id, reflection_id, recurrence_details, status")
        .in("reflection_id", completedIds)
        .eq("status", "active");

      if (error || !data?.length) return;

      const clearedIds: string[] = [];

      for (const reminder of data) {
        const details = reminder.recurrence_details as any;
        if (details?.notificationIds) {
          await notificationService.cancelGroupReminders(details.notificationIds);
        }
        if (details?.notificationId) {
          await notificationService.cancelGroupReminders([details.notificationId]);
        }

        await supabase
          .from("practice_group_reminders")
          .update({
            is_active: false,
            status: "cleared",
            recurrence_type: "none",
            recurrence_details: {},
          })
          .eq("id", reminder.id);

        clearedIds.push(reminder.reflection_id);
      }

      if (!isCanceled && clearedIds.length > 0) {
        clearedIds.forEach((id) => clearedReminderIdsRef.current.add(id));
        setClearedReminderIds((prev) =>
          Array.from(new Set([...prev, ...clearedIds])),
        );
      }
    };

    clearCompletedReminders();

    return () => {
      isCanceled = true;
    };
  }, [journeys, user?.id]);

  useEffect(() => {
    if (error) {
      setFetchErrorMessage(sanitizeServerError(error));
      setShowFetchErrorAlert(true);
    } else {
      setFetchErrorMessage("");
      setShowFetchErrorAlert(false);
    }
  }, [error]);

  const handleRetryFetch = useCallback(async () => {
    setShowFetchErrorAlert(false);
    try {
      await refresh();
    } catch (err) {
      console.error("Retry fetch failed:", err);
    }
  }, [refresh]);

  // Fire near the end; the hook guards against duplicate / exhausted calls.
  const handleEndReached = useCallback(() => {
    if (hasMore && !isLoadingMore && !loadMoreError) {
      loadMore();
    }
  }, [hasMore, isLoadingMore, loadMoreError, loadMore]);

  const renderJourney = useCallback(
    ({ item }: { item: (typeof allJourneys)[number] }) => (
      <JourneyGroupItem
        group={item}
        onOpenReminderModal={handleOpenReminderModal}
        onConfirmDeleteReminder={handleConfirmDeleteReminder}
        isBoostActive={isBoostActive}
      />
    ),
    [isBoostActive],
  );

  // Bottom-of-list status: per-page spinner, or a retry pinned to the last
  // loaded page when a page fetch fails.
  const renderJourneysFooter = useCallback(() => {
    if (isLoadingMore) {
      return (
        <View className="py-6 items-center">
          <ActivityIndicator size="small" color="#fff" />
        </View>
      );
    }
    if (loadMoreError) {
      return (
        <View className="py-6 items-center">
          <ResponsiveText
            size="small"
            className="text-light/50 font-bricolage text-center mb-3"
          >
            Couldn't load more practices.
          </ResponsiveText>
          <Pressable
            onPress={retryLoadMore}
            className="flex-row items-center gap-2 bg-night rounded-full px-5 py-2.5 border border-light/10"
          >
            <Ionicons name="refresh" size={16} color="#F4F6FF" />
            <ResponsiveText size="small" className="text-light font-bricolage-semibold">
              Retry
            </ResponsiveText>
          </Pressable>
        </View>
      );
    }
    return null;
  }, [isLoadingMore, loadMoreError, retryLoadMore]);

  // Modal state for all groups

  return (
    <SafeAreaView className="flex-1 bg-dark" edges={["top"]}>
      <View className="flex-1 px-6" style={{ paddingTop: headerTopPadding }}>
        {/* Header */}
        <View className="flex-row items-center justify-between mb-2">
          <ScreenTitle>Practices</ScreenTitle>
        </View>

        {/* State Handling */}
        {isLoading ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator size="large" color="#fff" />
          </View>
        ) : allJourneys.length === 0 && !activePath && !recentCompletedPath ? (
          <View className="flex-1 px-2">
            <View className="flex-1 items-center justify-center px-8">
              <ResponsiveText
                size="xlarge"
                className="text-light font-bricolage text-center mb-4"
              >
                No practices yet
              </ResponsiveText>
              <ResponsiveText size="body" className="text-light/50 text-center font-bricolage">
                Complete a sharing to start your first 3-day practice journey.
              </ResponsiveText>
            </View>
          </View>
        ) : (
          <View className="flex-1">
          <FlashList
            data={allJourneys}
            keyExtractor={(item) => item.id}
            renderItem={renderJourney}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 32, paddingTop: 8 }}
            onEndReached={handleEndReached}
            onEndReachedThreshold={0.5}
            ListFooterComponent={renderJourneysFooter}
            refreshControl={
              <ResponsiveRefreshControl
                refreshing={isRefreshing}
                onRefresh={handleRefresh}
              />
            }
            ListHeaderComponent={
              <View>
            {activePath ? (
              <PathBundleCard
                variant="active"
                currentDay={Math.max(activePath.currentDay, 1)}
                intention={activePath.intention}
                meta={pathPracticesMeta}
                showProgress={false}
                expanded={isActiveBundleExpanded}
                onToggle={() => setIsActiveBundleExpanded((v) => !v)}
              >
                {pathPracticeDaysActive.map((group) => (
                  <PathPracticeDayGroupItem
                    key={group.day}
                    group={group}
                    onOpenPractice={handleActivePathPracticePress}
                  />
                ))}
                {/* Placeholder rows for pending days. Trial-gated days (Day
                    3-7 for in_trial users) render as locked "WITH SHALEM"
                    rows with an activate CTA above the first one; otherwise
                    a wait row showing "Arrives in N". */}
                {activePath.days
                  .filter((d) => d.status === "pending")
                  .sort((a, b) => a.day - b.day)
                  .map((d) => {
                    const isLocked = lockedDayNumbers.has(d.day);
                    if (isLocked) {
                      const showStrip = d.day === trialLock.firstLockedDay;
                      return (
                        <View key={`pending-${d.day}`}>
                          {showStrip ? (
                            <PathActivateStrip
                              firstLockedDay={d.day}
                              onActivate={handleActivatePath}
                            />
                          ) : null}
                          <PathLockedDayChild day={d.day} />
                        </View>
                      );
                    }
                    return (
                      <PathPendingDayRow
                        key={`pending-${d.day}`}
                        day={d.day}
                        scheduledAt={d.scheduledAt}
                      />
                    );
                  })}
              </PathBundleCard>
            ) : null}
            {recentCompletedPath ? (
              <PathBundleCard
                variant="completed"
                currentDay={Math.max(recentCompletedPath.currentDay, 1)}
                intention={recentCompletedPath.intention}
                meta={
                  recentCompletedPath.completedAt
                    ? `7 reflections · 21 practices · closed ${new Date(
                        recentCompletedPath.completedAt,
                      ).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                      })}`
                    : undefined
                }
                showProgress={false}
                expanded={isCompletedBundleExpanded}
                onToggle={() => setIsCompletedBundleExpanded((v) => !v)}
              >
                {pathPracticeDaysCompleted.map((group) => (
                  <PathPracticeDayGroupItem
                    key={group.day}
                    group={group}
                    onOpenPractice={handleCompletedPathPracticePress}
                  />
                ))}
              </PathBundleCard>
            ) : null}
              </View>
            }
          />
          </View>
        )}
      </View>

      {/* Delete Confirmation Alert */}
      <CustomAlert
        visible={showDeleteConfirm}
        title="Delete Reminder"
        message="Are you sure you want to delete this reminder?"
        primaryButton={{
          text: "Delete",
          onPress: handleExecuteDelete,
          loading: isDeleting,
          style: "destructive",
        }}
        secondaryButton={{
          text: "Cancel",
          onPress: () => {
            setShowDeleteConfirm(false);
            pendingDeleteFn.current = null;
          },
        }}
        onRequestClose={() => {
          setShowDeleteConfirm(false);
          pendingDeleteFn.current = null;
        }}
      />

      {/* Delete Success Alert */}
      <CustomAlert
        visible={showDeleteSuccess}
        title="Success"
        message="Reminder deleted"
        primaryButton={{
          text: "OK",
          onPress: () => setShowDeleteSuccess(false),
        }}
        onRequestClose={() => setShowDeleteSuccess(false)}
      />

      <CustomAlert
        visible={showDeleteError}
        title="Error"
        message="Failed to delete reminder"
        primaryButton={{
          text: "OK",
          onPress: () => setShowDeleteError(false),
          style: "destructive",
        }}
        onRequestClose={() => setShowDeleteError(false)}
      />

      <CustomAlert
        visible={showFetchErrorAlert}
        title="Error"
        message={
          fetchErrorMessage || "Failed to load practices. Please try again."
        }
        primaryButton={{
          text: "Retry",
          onPress: handleRetryFetch,
        }}
        secondaryButton={{
          text: "Close",
          onPress: () => setShowFetchErrorAlert(false),
        }}
        onRequestClose={() => setShowFetchErrorAlert(false)}
      />

      {/* Ongoing Practice Alert */}
    </SafeAreaView>
  );
}
