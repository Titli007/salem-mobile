import {
  View,
  Pressable,
  Image,
  ActivityIndicator,
  Alert,
} from "react-native";
import { FlashList } from "@shopify/flash-list";
import { ResponsiveRefreshControl, ResponsiveText, ScreenTitle } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useState, useCallback, useRef, useEffect, memo } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { useIsFocused } from "@react-navigation/native";
import { Button } from "@/components/ui";
import { Ionicons } from "@expo/vector-icons";
import { useJournal } from "@/hooks";
import type { JournalEntryDisplay } from "@/types/journal";

// Memoized journal-list row. Receives only primitives + stable callbacks so
// rows that aren't affected by a selection/refresh change skip re-rendering.
// `onPress`/`onLongPress` take the entry id; the parent decides open-vs-toggle
// based on selection mode.
interface JournalEntryRowProps {
  entry: JournalEntryDisplay;
  showDateLabel: boolean;
  isSelected: boolean;
  isSelectionMode: boolean;
  onPress: (id: string) => void;
  onLongPress: (id: string) => void;
}

const JournalEntryRow = memo(function JournalEntryRow({
  entry,
  showDateLabel,
  isSelected,
  isSelectionMode,
  onPress,
  onLongPress,
}: JournalEntryRowProps) {
  return (
    <View>
      {/* Date Label - only show when date changes */}
      {showDateLabel && (
        <ResponsiveText
          size="caption"
          className="text-light/50 font-bricolage mb-2 tracking-wider"
        >
          {entry.dateLabel}
        </ResponsiveText>
      )}

      {/* Entry Item */}
      <Pressable
        onPress={() => onPress(entry.id)}
        onLongPress={() => onLongPress(entry.id)}
        className={`rounded-3xl p-5 mb-4 flex-row items-center justify-between ${isSelected
          ? "bg-sky/20 border-2 border-sky"
          : "bg-night"
          }`}
      >
        {/* Left Checkbox for Selection Mode */}
        {isSelectionMode && (
          <View className="mr-4">
            <Ionicons
              name={isSelected ? "checkbox" : "square-outline"}
              size={24}
              color={isSelected ? "#95DCFF" : "#F4F6FF"}
            />
          </View>
        )}

        <View className="flex-1 mr-4">
          <ResponsiveText
            size="subheading"
            className="text-light font-bricolage mb-1"
          >
            {entry.title || "Untitled"}
          </ResponsiveText>
        </View>

        {/* Right Chevron (hide in Selection Mode) */}
        {!isSelectionMode && (
          <Ionicons name="chevron-forward" size={24} color="#F4F6FF" />
        )}
      </Pressable>
    </View>
  );
});

// Journal Screen - Empty & List States
export default function JournalScreen() {
  const insets = useSafeAreaInsets();
  const { scale, isCompactHeight } = useResponsiveLayout();
  const headerTopPadding = Math.max(insets.top > 0 ? 6 : 4, isCompactHeight ? 4 : 6);
  const isFocused = useIsFocused();
  const { entries, isLoading, error, hasEntries, loadEntries, deleteEntry } = useJournal();
  const [refreshing, setRefreshing] = useState(false);

  // Multi-select State
  const [selectedEntryIds, setSelectedEntryIds] = useState<Set<string>>(new Set());
  const isSelectionMode = selectedEntryIds.size > 0;
  // Mirror of isSelectionMode for the stable row-press handler — lets it
  // branch open-vs-toggle without depending on selection state (which would
  // change the callback identity and defeat row memoization).
  const isSelectionModeRef = useRef(isSelectionMode);
  isSelectionModeRef.current = isSelectionMode;
  // Guards the multi-delete loop so a double-tap on the confirm button can't
  // kick off two concurrent delete passes over the same ids.
  const isDeletingRef = useRef(false);

  // Reload entries when screen comes into focus
  useFocusEffect(
    useCallback(() => {
      if (entries.length === 0) {
        void loadEntries();
      }
    }, [entries.length, loadEntries])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadEntries();
    setRefreshing(false);
  }, [loadEntries]);

  const handleNewEntry = () => {
    router.push("/(screens)/journal/new" as any);
  };

  const handleOpenEntry = useCallback((id: string) => {
    router.push(`/(screens)/journal/${id}` as any);
  }, []);

  const handleOpenArchive = () => {
    // TODO: Open archive/calendar view
    console.log("Open archive");
  };

  const handleLongPress = useCallback((id: string) => {
    setSelectedEntryIds((prev) => {
      // Only start selection mode when nothing is selected yet.
      if (prev.size > 0) return prev;
      const newSet = new Set<string>();
      newSet.add(id);
      return newSet;
    });
  }, []);

  const handleToggleSelection = useCallback((id: string) => {
    setSelectedEntryIds((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(id)) {
        newSet.delete(id);
      } else {
        newSet.add(id);
      }
      return newSet;
    });
  }, []);

  // Single stable press handler — decides open-vs-toggle from a ref so it
  // stays referentially stable (the memoized rows aren't invalidated each
  // time selection changes).
  const handleRowPress = useCallback((id: string) => {
    if (isSelectionModeRef.current) {
      handleToggleSelection(id);
    } else {
      handleOpenEntry(id);
    }
  }, [handleToggleSelection, handleOpenEntry]);

  const handleSelectAll = () => {
    if (selectedEntryIds.size === entries.length) {
      // Deselect all if all are selected (optional UX, usually Select All just selects all)
      // keeping it simple: just select all
      // If user wants to deselect, they use Cancel button
    }
    const allIds = new Set(entries.map(e => e.id));
    setSelectedEntryIds(allIds);
  };

  const handleClearSelection = () => {
    setSelectedEntryIds(new Set());
  };

  const handleDeleteSelected = () => {
    if (selectedEntryIds.size === 0) return;

    const count = selectedEntryIds.size;

    Alert.alert(
      "Delete Entries",
      `Are you sure you want to delete ${count} journal entr${count > 1 ? 'ies' : 'y'}? This cannot be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            // Run-once guard: ignore re-entry if a delete pass is already
            // in flight (e.g. rapid double-tap on Delete).
            if (isDeletingRef.current) return;
            isDeletingRef.current = true;
            const ids = Array.from(selectedEntryIds);
            try {
              // Delete all selected in parallel.
              await Promise.all(ids.map((id) => deleteEntry(id)));
              setSelectedEntryIds(new Set());
              // No need to reload manually if deleteEntry updates the store/hook automatically
              // But standard useJournal might need triggering or it auto-updates
              await loadEntries();
            } catch (err) {
              console.error("Failed to delete entries:", err);
              Alert.alert("Error", "Failed to delete entries. Please try again.");
            } finally {
              isDeletingRef.current = false;
            }
          },
        },
      ]
    );
  };

  // Handle tap anywhere on empty state
  const handleEmptyStateTap = () => {
    handleNewEntry();
  };

  const keyExtractor = useCallback((item: JournalEntryDisplay) => item.id, []);

  const renderItem = useCallback(
    ({ item, index }: { item: JournalEntryDisplay; index: number }) => (
      <JournalEntryRow
        entry={item}
        // Show the date label when this entry starts a new date group.
        showDateLabel={index === 0 || entries[index - 1]?.dateLabel !== item.dateLabel}
        isSelected={selectedEntryIds.has(item.id)}
        isSelectionMode={isSelectionMode}
        onPress={handleRowPress}
        onLongPress={handleLongPress}
      />
    ),
    [entries, selectedEntryIds, isSelectionMode, handleRowPress, handleLongPress],
  );

  // Loading state
  if (isLoading && entries.length === 0) {
    return (
      <SafeAreaView className="flex-1 bg-dark">
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color="#F4F6FF" />
        </View>
      </SafeAreaView>
    );
  }

  // Error state
  if (error && entries.length === 0) {
    return (
      <SafeAreaView className="flex-1 bg-dark">
        <View className="flex-1 px-6" style={{ paddingTop: headerTopPadding }}>
          <View className="flex-row items-center justify-between mb-8">
            <ScreenTitle>Journal</ScreenTitle>
          </View>
          <View className="flex-1 items-center justify-center">
            <ResponsiveText size="body" className="text-light/50 text-center font-bricolage mb-4">
              {error}
            </ResponsiveText>
            <Button onPress={loadEntries}>Try Again</Button>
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
          {isSelectionMode ? (
            <Pressable onPress={handleSelectAll} className="flex-row items-center">
              <Ionicons name="checkmark-done-circle-outline" size={24} color="#95DCFF" />
              <ResponsiveText size="body" className="text-light font-bricolage ml-2">Select All</ResponsiveText>
            </Pressable>
          ) : (
            <ScreenTitle>Journal</ScreenTitle>
          )}

          <View className="flex-row items-center gap-3">
            {isSelectionMode ? (
              <>
                <Pressable onPress={handleDeleteSelected}>
                  <View className="w-11 h-11 bg-[#FF6B6B] rounded-full items-center justify-center">
                    <Ionicons name="trash-outline" size={22} color="#FFFFFF" />
                  </View>
                </Pressable>
                <Pressable onPress={handleClearSelection}>
                  <View className="w-11 h-11 bg-night rounded-full items-center justify-center">
                    <Ionicons name="close" size={22} color="#F4F6FF" />
                  </View>
                </Pressable>
              </>
            ) : (
              <>
                {/* <Pressable onPress={handleOpenArchive}>
                  <Image
                    source={
                      hasEntries
                        ? require("@/assets/icons/List_Button.png")
                        : require("@/assets/icons/Shadowed_List_Button.png")
                    }
                    className="w-11 h-11"
                    resizeMode="contain"
                  />
                </Pressable> */}
                <Pressable onPress={handleNewEntry}>
                  <Image
                    source={require("@/assets/icons/Plus-Sky.png")}
                    className="w-11 h-11"
                    resizeMode="contain"
                  />
                </Pressable>
              </>
            )}
          </View>
        </View>

        {hasEntries ? (
          // List State — virtualized so only on-screen rows render.
          <FlashList
            data={entries}
            keyExtractor={keyExtractor}
            renderItem={renderItem}
            extraData={`${isSelectionMode}-${selectedEntryIds.size}`}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <ResponsiveRefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
              />
            }
          />
        ) : (
          // Empty State - Pressable to create new entry
          <Pressable className="flex-1 justify-center" onPress={handleEmptyStateTap}>
            <View className="bg-night rounded-3xl p-8 items-center">
              {/* Journal Icon */}
              <View className="mb-6">
                <Image
                  source={require("@/assets/icons/journal-sky.png")}
                  className="w-16 h-16"
                  resizeMode="contain"
                />
              </View>

              {/* Title */}
              <ResponsiveText
                size="heading"
                className="text-light font-bricolage-semibold text-center mb-4"
              >
                Your journal awaits.
              </ResponsiveText>

              {/* Description */}
              <ResponsiveText
                size="subheading"
                className="text-light/70 font-bricolage text-center mb-6"
                style={{
                  lineHeight: scale({ compact: 22, regular: 25, wide: 28 }),
                }}
              >
                Write what today's reflection moved inside you. This is your
                private space. Nothing you write is used to create reflections.
              </ResponsiveText>

              {/* CTA Button */}
              <Button onPress={handleNewEntry} className="w-full">
                Start your first entry
              </Button>

              {/* Reassurance Text */}
              <ResponsiveText
                size="small"
                className="text-peach font-bricolage text-center mt-6"
              >
                Tap anywhere to start
              </ResponsiveText>
            </View>
          </Pressable>
        )}
      </View>
    </SafeAreaView>
  );
}
