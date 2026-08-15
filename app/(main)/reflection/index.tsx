import {
  View,
  Pressable,
  Image,
  ActivityIndicator,
} from "react-native";
import { FlashList } from "@shopify/flash-list";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { ResponsiveRefreshControl, ResponsiveText, ScreenTitle } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { useIsFocused } from "@react-navigation/native";
import { Button } from "@/components/ui";
import { Ionicons } from "@expo/vector-icons";
import { useReflections } from "@/hooks";
import { usePath } from "@/hooks/usePath";
import { useSubscription } from "@/hooks/useSubscription";
import { pathService } from "@/services/pathService";
import {
  NextReflectionPaywallCard,
  PathActivateStrip,
  PathBundleCard,
  PathDayChild,
  PathLockedDayChild,
} from "@/components/path";
import type { PathDayChildState } from "@/components/path";
import { getHebrewAwareTextStyle } from "@/utils/hebrew";
import { getPathTrialLockInfo } from "@/utils/pathTrialLock";

// Reflections Screen - Empty & List States
export default function ReflectionsScreen() {
  const insets = useSafeAreaInsets();
  const { scale, isCompactHeight } = useResponsiveLayout();
  const headerTopPadding = Math.max(insets.top > 0 ? 10 : 8, isCompactHeight ? 8 : 10);
  const isFocused = useIsFocused();
  const {
    reflections,
    isLoading,
    isSyncing,
    error,
    hasReflections,
    loadReflections,
    hasMore,
    isLoadingMore,
    loadMoreError,
    loadMore,
    retryLoadMore,
  } = useReflections();
  const [isRefreshing, setIsRefreshing] = useState(false);


  // Path v0.1 — bundle card surfaced at the top of the Reflections list.
  const {
    activePath,
    recentCompletedPath,
    setActivePath,
    setRecentCompletedPath,
  } = usePath();
  const [isActiveBundleExpanded, setIsActiveBundleExpanded] = useState(false);
  const [isCompletedBundleExpanded, setIsCompletedBundleExpanded] = useState(false);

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

  const effectiveHasReflections =
    hasReflections || Boolean(activePath) || Boolean(recentCompletedPath);
  const effectiveReflections = reflections;

  // Refetch silently on every focus so the list stays fresh — the loading UI
  // (line 112 below) only renders when reflections.length === 0, so an
  // in-flight refresh over existing data is invisible to the user. No
  // throttle: the previous 3s gate was suppressing the refresh in the
  // exact case it was needed (post-share return: share → processing → detail
  // → list all happens inside the 3s window).
  useFocusEffect(
    useCallback(() => {
      void loadReflections();

      void Promise.all([
        pathService.getActivePath(),
        pathService.getRecentTerminalPath(),
      ]).then(([active, terminal]) => {
        setActivePath(active);
        setRecentCompletedPath(terminal);
      });
    }, [loadReflections, setActivePath, setRecentCompletedPath])
  );

  const handleShareFirstReflection = () => {
    router.push("/(sharing)" as any);
  };

  const handleOpenReflection = (id: string) => {
    router.push(`/(screens)/reflection/${id}` as any);
  };

  const handleOpenArchive = () => {
    // TODO: Open archive/calendar view
    console.log("Open archive");
  };

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await loadReflections();
    } finally {
      setIsRefreshing(false);
    }
  }, [loadReflections]);

  // Fire near the end of the list; the store guards against duplicate /
  // exhausted / mid-sync calls so this is safe to call eagerly.
  const handleEndReached = useCallback(() => {
    if (hasMore && !isLoadingMore && !loadMoreError) {
      loadMore();
    }
  }, [hasMore, isLoadingMore, loadMoreError, loadMore]);

  // Flat list of reflections (date label shown only when the day changes).
  const renderReflectionItem = useCallback(
    ({ item, index }: { item: (typeof effectiveReflections)[number]; index: number }) => {
      const showDateLabel =
        index === 0 ||
        effectiveReflections[index - 1]?.dateLabel !== item.dateLabel;
      return (
        <View>
          {showDateLabel && (
            <ResponsiveText
              size="caption"
              className="text-light/50 font-bricolage mb-2 tracking-wider"
            >
              {item.dateLabel}
            </ResponsiveText>
          )}
          <Pressable
            onPress={() =>
              item.id.startsWith("mock-")
                ? undefined
                : handleOpenReflection(item.id)
            }
            className="bg-night rounded-3xl p-5 mb-4 flex-row items-center justify-between"
          >
            <View className="flex-1 mr-4">
              <ResponsiveText
                size="xlarge"
                className="text-light font-bricolage"
                numberOfLines={1}
                style={{ ...getHebrewAwareTextStyle(item.title, "left") }}
              >
                {item.title}
              </ResponsiveText>
            </View>
            <Ionicons name="chevron-forward" size={24} color="#F4F6FF" />
          </Pressable>
        </View>
      );
    },
    [effectiveReflections],
  );

  // Bottom-of-list status: per-page spinner, or a retry affordance pinned to
  // the last loaded page when a page fetch fails.
  const renderListFooter = useCallback(() => {
    if (isLoadingMore) {
      return (
        <View className="py-6 items-center">
          <ActivityIndicator size="small" color="#F4F6FF" />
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
            Couldn't load more reflections.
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

  // Loading state (only show for initial load)
  if (isLoading && reflections.length === 0) {
    return (
      <SafeAreaView className="flex-1 bg-dark">
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color="#F4F6FF" />
          <ResponsiveText
            size="subheading"
            className="text-light font-bricolage mt-4"
          >
            Loading reflections...
          </ResponsiveText>
        </View>
      </SafeAreaView>
    );
  }

  // Error state
  if (error && reflections.length === 0) {
    return (
      <SafeAreaView className="flex-1 bg-dark">
        <View className="flex-1 px-6" style={{ paddingTop: headerTopPadding }}>
          <View className="flex-row items-center justify-between mb-8">
            <ScreenTitle>Reflections</ScreenTitle>
          </View>
          <View className="flex-1 items-center justify-center">
            <ResponsiveText size="body" className="text-light/50 text-center font-bricolage mb-4">
              {error}
            </ResponsiveText>
            <Button onPress={loadReflections}>Try Again</Button>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <View className="flex-1 px-6" style={{ paddingTop: headerTopPadding }}>
        {/* Header */}
        <View className="flex-row items-center justify-between mb-8">
          <ScreenTitle>Reflections</ScreenTitle>
          {/* <Pressable onPress={handleOpenArchive}>
            <Image
              source={
                hasReflections
                  ? require("@/assets/icons/List_Button.png")
                  : require("@/assets/icons/Shadowed_List_Button.png")
              }
              className="w-11 h-11"
              resizeMode="contain"
            />
          </Pressable> */}
        </View>

        {effectiveHasReflections ? (
          // List State — virtualized, paginated infinite scroll
          <View className="flex-1">
          <FlashList
            data={effectiveReflections}
            keyExtractor={(item) => item.id}
            renderItem={renderReflectionItem}
            showsVerticalScrollIndicator={false}
            onEndReached={handleEndReached}
            onEndReachedThreshold={0.5}
            ListFooterComponent={renderListFooter}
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
                showProgress
                expanded={isActiveBundleExpanded}
                onToggle={() => setIsActiveBundleExpanded((v) => !v)}
              >
                {activePath.days.map((day) => {
                  const isLocked = lockedDayNumbers.has(day.day);
                  if (isLocked) {
                    const showStrip = day.day === trialLock.firstLockedDay;
                    return (
                      <View key={day.day}>
                        {showStrip ? (
                          <PathActivateStrip
                            firstLockedDay={day.day}
                            onActivate={handleActivatePath}
                          />
                        ) : null}
                        <PathLockedDayChild day={day.day} />
                      </View>
                    );
                  }
                  const isFuture = day.status === "pending";
                  const isToday =
                    !isFuture && day.day === activePath.currentDay;
                  const childState: PathDayChildState = isFuture
                    ? "future"
                    : isToday
                      ? "today"
                      : "past";
                  const meta = isFuture
                    ? null
                    : isToday
                      ? `Day ${day.day} · today`
                      : `Day ${day.day} · ${activePath.currentDay - day.day} ${activePath.currentDay - day.day === 1 ? "day" : "days"} ago`;
                  const title = isFuture
                    ? day.day === activePath.currentDay + 1
                      ? `Day ${day.day} — arrives tomorrow`
                      : `Day ${day.day} — coming`
                    : day.title;
                  return (
                    <PathDayChild
                      key={day.day}
                      day={day.day}
                      state={childState}
                      title={title}
                      meta={meta}
                      onPress={
                        !isFuture && day.reflectionId && !day.reflectionId.startsWith("mock-")
                          ? () => handleOpenReflection(day.reflectionId!)
                          : undefined
                      }
                    />
                  );
                })}
              </PathBundleCard>
            ) : null}
            {trialLock.isTrialLocked && trialLock.firstLockedDay !== null ? (
              <NextReflectionPaywallCard
                nextDay={trialLock.firstLockedDay}
                lockedCount={trialLock.lockedDays.length}
                onActivate={handleActivatePath}
              />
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
                {recentCompletedPath.days.map((day) => {
                  const isDelivered = day.status === "delivered";
                  const childState: PathDayChildState = isDelivered
                    ? "past"
                    : "skipped";
                  const meta = isDelivered ? `Day ${day.day}` : null;
                  const title = isDelivered
                    ? day.title
                    : `Day ${day.day} — not delivered`;
                  return (
                    <PathDayChild
                      key={day.day}
                      day={day.day}
                      state={childState}
                      title={title}
                      meta={meta}
                      onPress={
                        isDelivered &&
                        day.reflectionId &&
                        !day.reflectionId.startsWith("mock-")
                          ? () => handleOpenReflection(day.reflectionId!)
                          : undefined
                      }
                    />
                  );
                })}
              </PathBundleCard>
            ) : null}
              </View>
            }
          />
          </View>
        ) : (
          // Empty State (with optional Path bundle on top)
          <View className="flex-1 justify-center">
            {activePath ? (
              <PathBundleCard
                variant="active"
                currentDay={Math.max(activePath.currentDay, 1)}
                intention={activePath.intention}
              />
            ) : null}
            <View className="bg-night rounded-3xl p-8 items-center">
              {/* Light Bulb Icon */}
              <View className="mb-6">
                <Image
                  source={require("@/assets/icons/Main_light_bulb.png")}
                  className="w-16 h-16"
                  resizeMode="contain"
                />
              </View>

              {/* Title */}
              <ResponsiveText
                size="heading"
                className="text-light font-bricolage font-semibold text-center mb-4"
              >
                Your reflections will{"\n"}appear here.
              </ResponsiveText>

              {/* Description */}
              <ResponsiveText
                size="subheading"
                className="text-light/70 font-bricolage text-center mb-6"
                style={{
                  lineHeight: scale({ compact: 22, regular: 25, wide: 28 }),
                }}
              >
                Each time you share what's on your neshama, a reflection is
                woven just for you — rooted in timeless wisdom. You'll find them
                all here, safe and waiting, as your journey unfolds.
              </ResponsiveText>

              {/* CTA Button */}
              <Button onPress={handleShareFirstReflection} className="w-full">
                Share your first reflection
              </Button>

              {/* Reassurance Text */}
              <ResponsiveText
                size="small"
                className="text-peach font-bricolage text-center mt-6"
              >
                Not ready? Come back anytime{"\n"}— your space is always safe
              </ResponsiveText>
            </View>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}
