/**
 * Sharing Store
 *
 * Manages the SHARING flow state across screens with local caching.
 * (This is for voice/text input that generates reflections,
 * NOT for the emotion check-in tab which uses useEmotionCheckIn hook)
 *
 * Processing Modes:
 * - First-time users (no reflections) → process immediately
 * - Returning users (can share) → process immediately
 * - Returning users (in 3-day lock) → queue only, no reflection generated
 *
 * Caching:
 * - Persists sharings list to AsyncStorage for offline access
 * - Uses stale-while-revalidate pattern (5-minute threshold)
 */

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { checkInService } from "@/services/checkInService";
import { reflectionService } from "@/services/reflectionService";
import { supabase } from "@/lib/supabase";
import { queryClient } from "@/lib/queryClient";
import { router } from "expo-router";
import { decryptText } from "@/lib/encryption";
import { useReflectionStore } from "@/stores/reflectionStore";
import type { VoiceOption, Sharing, Reflection } from "@/types";

// 5 minute stale threshold
const STALE_THRESHOLD_MS = 5 * 60 * 1000;

const seedReflectionCache = (userId: string, savedReflection: Reflection) => {
  const reflectionStore = useReflectionStore.getState();
  const currentReflections = reflectionStore.reflections;
  const nextReflections = currentReflections.some((reflection) => reflection.id === savedReflection.id)
    ? currentReflections.map((reflection) =>
        reflection.id === savedReflection.id ? savedReflection : reflection,
      )
    : [savedReflection, ...currentReflections];

  reflectionStore.setReflections(nextReflections);
  reflectionStore.setCurrentReflection(savedReflection);

  void queryClient.invalidateQueries({
    queryKey: ["reflections", userId],
  });
};

interface SharingStore {
  // Current submission state (transient, not persisted)
  text: string;
  isProcessing: boolean;
  reflectionId: string | null;
  error: string | null;
  wasQueued: boolean;

  // Background processing state (for first share flow)
  backgroundProcessingStarted: boolean;
  backgroundError: string | null;

  // Cached sharings list (persisted)
  sharings: Sharing[];
  lastSyncedAt: number | null;
  isSyncing: boolean;

  // Realtime subscription (transient, not persisted)
  realtimeChannel: any | null;

  // Actions - submission
  setText: (text: string) => void;
  submitSharing: (
    userId: string,
    voice?: VoiceOption,
    forceImmediate?: boolean,
    onReflectionCreated?: (reflection: Reflection) => void
  ) => Promise<string | null>;
  submitSharingInBackground: (
    userId: string,
    voice?: VoiceOption,
    onComplete?: (reflectionId: string | null, error?: string) => void,
    textOverride?: string
  ) => void;
  setProcessingSharing: (sharingId: string) => void;
  reset: () => void;
  setError: (error: string | null) => void;
  clearError: () => void; // Standard cleanup interface

  // Actions - caching
  setSharings: (sharings: Sharing[]) => void;
  addSharing: (sharing: Sharing) => void;
  updateSharingStatus: (sharingId: string, status: string) => void;
  syncFromServer: (userId: string) => Promise<void>;
  isStale: () => boolean;
  clearCache: () => void;

  // Actions - realtime
  subscribeToSharings: (userId: string) => () => void;
  unsubscribeFromSharings: () => void;

  // Actions - reflection status
  checkReflectionStatus: (reflectionId: string) => Promise<string>;
}

// Define what we persist - only cache-related state
type PersistedState = Pick<SharingStore, "sharings" | "lastSyncedAt">;

export const useSharingStore = create<SharingStore>()(
  persist(
    (set, get) => ({
      // Initial state - submission (transient)
      text: "",
      isProcessing: false,
      reflectionId: null,
      error: null,
      wasQueued: false,

      // Initial state - background processing (transient)
      backgroundProcessingStarted: false,
      backgroundError: null,

      // Initial state - cache (persisted)
      sharings: [],
      lastSyncedAt: null,
      isSyncing: false,

      // Initial state - realtime (transient)
      realtimeChannel: null,

      // Actions - submission
      setText: (text) => set({ text }),

      setError: (error) => set({ error }),

      /**
       * Submit a sharing with smart processing:
       * - First-time users (no reflections) → process immediately
       * - Returning users who can share (3-day lock expired) → process immediately
       * - Returning users in lock period → queue only (no reflection generated)
       *
       * @param forceImmediate - Force immediate processing (for onboarding flow)
       * @param onReflectionCreated - Callback when reflection is created (for UI updates)
       */
      submitSharing: async (userId, voice = "Liora", forceImmediate = false, onReflectionCreated) => {
        const { text } = get();

        if (!text.trim()) {
          set({ error: "Please enter some text" });
          return null;
        }

        set({ isProcessing: true, error: null, wasQueued: false });

        try {
          // 1. Check if user can share (3-day lock check)
          const shareStatus = await checkInService.canUserShare(userId);

          const hasIncompleteInStore = get().sharings.some(s => s.status !== 'completed');
          const canGenerateRealTime = shareStatus.canShare && shareStatus.queuedCount === 0 && !hasIncompleteInStore;
          const shouldProcessImmediately = forceImmediate || canGenerateRealTime;

          // 2. Create the sharing record (encrypted, no mood)
          const sharing = await checkInService.createEncryptedSharing(userId, {
            text,
            processingType: shouldProcessImmediately ? "realtime" : "queued",
          });

          // Clear text IMMEDIATELY after successful DB save
          // This prevents stale text from reappearing in the input later
          set({ text: "" });

          // Add to local cache
          get().addSharing(sharing);

          if (shouldProcessImmediately) {
            // IMMEDIATE MODE - Kick off generation in background and return early
            console.log("[SharingStore] Starting immediate reflection generation in background...");

            // Execute the slow part in an async block WITHOUT awaiting it here
            // This allows the UI to proceed to the processing screen while work continues
            (async () => {
              try {
                // Check FIFO (queued sharings)
                if (shareStatus.queuedCount > 0) {
                  const queuedSharings = await checkInService.getQueuedSharings(userId);
                  if (queuedSharings.length > 0) {
                    const oldestSharing = queuedSharings[0];
                    if (oldestSharing.id !== sharing.id) {
                      console.log("[SharingStore] FIFO: Processing older sharing in background:", oldestSharing.id);

                      let textToProcess = oldestSharing.text;
                      if (!textToProcess && oldestSharing.encrypted_text && oldestSharing.encryption_nonce) {
                        try {
                          textToProcess = await decryptText(oldestSharing.encrypted_text, oldestSharing.encryption_nonce);
                        } catch (e) { textToProcess = null; }
                      }

                      if (textToProcess) {
                        get().updateSharingStatus(oldestSharing.id, 'processing');
                        const reflection = await reflectionService.generateReflection(textToProcess, voice, oldestSharing.id);
                        const savedReflection = await reflectionService.saveReflection(userId, oldestSharing.id, reflection);
                        seedReflectionCache(userId, savedReflection);
                        get().updateSharingStatus(oldestSharing.id, 'completed');

                        if (onReflectionCreated) onReflectionCreated(savedReflection);
                        set({
                          isProcessing: false,
                          reflectionId: savedReflection.id,
                          wasQueued: false
                        });
                        return;
                      }
                    }
                  }
                }

                // Default: Process current sharing
                // Update BOTH database and store status to 'processing'
                try {
                  await checkInService.updateSharingStatus(sharing.id, 'processing');
                } catch (statusError) {
                  console.warn("[SharingStore] Failed to update sharing status in DB:", statusError);
                }
                get().updateSharingStatus(sharing.id, 'processing');

                const reflection = await reflectionService.generateReflection(text, voice, sharing.id);
                const savedReflection = await reflectionService.saveReflection(userId, sharing.id, reflection);
                seedReflectionCache(userId, savedReflection);
                get().updateSharingStatus(sharing.id, 'completed');

                if (onReflectionCreated) onReflectionCreated(savedReflection);
                set({
                  isProcessing: false,
                  reflectionId: savedReflection.id,
                  wasQueued: false
                });
                console.log("[SharingStore] Background generation complete for sharing:", sharing.id);
              } catch (bgError: any) {
                console.error("[SharingStore] Background generation error:", bgError);
                set({
                  isProcessing: false,
                  error: bgError?.message || "Background processing failed"
                });
              }
            })();

            // Return sharing ID immediately so UI can transition
            return sharing.id;
          } else {
            // QUEUED MODE: Sharing saved, will be processed later by batch job
            set({
              isProcessing: false,
              reflectionId: null,
              wasQueued: true,
            });
            return sharing.id;
          }
        } catch (err: any) {
          // ... handle errors ...
          if (err?.message === "QUEUED") {
            set({ isProcessing: false, reflectionId: null, wasQueued: true });
            return null;
          }

          set({ isProcessing: false, error: err?.message || "Failed to process sharing" });
          return null;
        }
      },

      /**
       * Submit a sharing and process in the background (for first share flow).
       * This allows the user to continue through paywalls while reflection generates.
       * Does NOT block the UI - fires and forgets.
       */
      submitSharingInBackground: async (userId, voice = "Liora", onComplete, textOverride) => {
        const { text: storeText, backgroundProcessingStarted } = get();
        const text = textOverride || storeText;
        const sessionId = Date.now().toString(36);

        console.log(`[BG-${sessionId}] ========== BACKGROUND REFLECTION START ==========`);
        console.log(`[BG-${sessionId}] User ID: ${userId}`);
        console.log(`[BG-${sessionId}] Voice: ${voice}`);
        console.log(`[BG-${sessionId}] Text length: ${text?.length || 0}`);
        console.log(`[BG-${sessionId}] Already started: ${backgroundProcessingStarted}`);

        // Prevent duplicate processing or empty text
        if (backgroundProcessingStarted) {
          console.warn(`[BG-${sessionId}] Skipping - already started`);
          return;
        }

        if (!text || !text.trim()) {
          console.warn(`[BG-${sessionId}] Skipping - empty text`);
          return;
        }

        set({ backgroundProcessingStarted: true, backgroundError: null });
        console.log(`[BG-${sessionId}] State updated: backgroundProcessingStarted = true`);

        // Clear store text if we're using it (it's safe now as it's captured in the 'text' variable)
        if (!textOverride) {
          set({ text: "" });
        }

        try {
          // Create the sharing record (encrypted, no mood)
          console.log(`[BG-${sessionId}] Step 1: Creating encrypted sharing...`);
          const sharingStartTime = Date.now();

          const sharing = await checkInService.createEncryptedSharing(userId, {
            text,
            processingType: "realtime",
          });

          console.log(`[BG-${sessionId}] Sharing created in ${Date.now() - sharingStartTime}ms - ID: ${sharing.id}`);

          // Add to local cache
          get().addSharing(sharing);
          console.log(`[BG-${sessionId}] Sharing added to local cache`);

          // Optimistically update status to 'processing' in local cache for immediate UI feedback
          get().updateSharingStatus(sharing.id, 'processing');

          // Generate reflection (calls Edge Function)
          console.log(`[BG-${sessionId}] Step 2: Calling Edge Function to generate reflection...`);
          const reflectionStartTime = Date.now();

          const reflection = await reflectionService.generateReflection(text, voice, sharing.id);

          console.log(`[BG-${sessionId}] Reflection generated in ${Date.now() - reflectionStartTime}ms`);
          console.log(`[BG-${sessionId}] Reflection data:`, {
            storyId: reflection.storyId,
            storyTitle: reflection.storyTitle,
            bridgeTextLength: reflection.bridgeText?.length || 0,
            practicesCount: reflection.practices?.length || 0,
          });

          // Save the reflection
          console.log(`[BG-${sessionId}] Step 3: Saving reflection to database...`);
          const saveStartTime = Date.now();

          const savedReflection = await reflectionService.saveReflection(
            userId,
            sharing.id,
            reflection
          );

          seedReflectionCache(userId, savedReflection);

          console.log(`[BG-${sessionId}] Reflection saved in ${Date.now() - saveStartTime}ms - ID: ${savedReflection.id}`);

          // Update local cache status to 'completed'
          get().updateSharingStatus(sharing.id, 'completed');

          set({
            reflectionId: savedReflection.id,
            backgroundProcessingStarted: false,
          });

          console.log(`[BG-${sessionId}] ========== BACKGROUND REFLECTION SUCCESS ==========`);
          console.log(`[BG-${sessionId}] Total time: ${Date.now() - parseInt(sessionId, 36)}ms`);

          if (onComplete) {
            onComplete(savedReflection.id);
          }
        } catch (err: any) {
          console.error(`[BG-${sessionId}] ========== BACKGROUND REFLECTION FAILED ==========`);
          console.error(`[BG-${sessionId}] Error:`, err);
          console.error(`[BG-${sessionId}] Error message:`, err?.message);
          console.error(`[BG-${sessionId}] Error stack:`, err?.stack);

          const errorMsg = err?.message || "Failed to process sharing";
          set({
            backgroundError: errorMsg,
            backgroundProcessingStarted: false,
          });

          if (onComplete) {
            onComplete(null, errorMsg);
          }
        }
      },

      reset: () =>
        set({
          text: "",
          isProcessing: false,
          reflectionId: null,
          error: null,
          wasQueued: false,
          backgroundProcessingStarted: false,
          backgroundError: null,
        }),

      // Standard cleanup interface
      clearError: () => set({ error: null }),

      // Set processing sharing for boost immediate processing
      setProcessingSharing: (sharingId: string) =>
        set({
          isProcessing: true,
          reflectionId: null,
          error: null,
          wasQueued: false,
        }),

      // Actions - caching
      setSharings: (sharings) => set({ sharings }),

      addSharing: (sharing) =>
        set((state) => {
          // Prevent duplicates
          if (state.sharings.some((s) => s.id === sharing.id)) {
            return state;
          }
          return {
            sharings: [sharing, ...state.sharings],
          };
        }),

      /**
       * Update sharing status in local cache (for optimistic UI updates)
       */
      updateSharingStatus: (sharingId: string, status: string) =>
        set((state) => ({
          sharings: state.sharings.map((s) =>
            s.id === sharingId ? { ...s, status } : s
          ),
        })),

      /**
       * Sync sharings from Supabase server
       */
      syncFromServer: async (userId: string) => {
        set({ isSyncing: true });

        try {
          // Fetch sharings from server (most recent first)
          const { data: sharings, error } = await supabase
            .from("sharings")
            .select("*")
            .eq("user_id", userId)
            .order("created_at", { ascending: false })
            .limit(50);

          if (error) {
            console.error("[SharingStore] Sync error:", error);
            // Don't throw - just log and continue with cached data
          } else {
            set({
              sharings: sharings || [],
            });
          }

          set({
            lastSyncedAt: Date.now(),
            isSyncing: false,
          });
        } catch (error: any) {
          console.error("[SharingStore] Sync error:", error);
          set({ isSyncing: false });
        }
      },

      /**
       * Check if cached data is stale (>5 minutes old)
       */
      isStale: () => {
        const { lastSyncedAt } = get();
        if (!lastSyncedAt) return true;
        return Date.now() - lastSyncedAt > STALE_THRESHOLD_MS;
      },

      /**
       * Clear cached data (used on logout)
       * Preserves current submission state to avoid losing in-progress work
       */
      clearCache: () => {
        // Unsubscribe from realtime before clearing
        get().unsubscribeFromSharings();
        set({
          sharings: [],
          lastSyncedAt: null,
          isSyncing: false,
        });
      },

      /**
       * Subscribe to realtime updates for sharings table
       * Returns unsubscribe function for cleanup
       */
      subscribeToSharings: (userId: string) => {
        console.log(`[SharingStore] Starting realtime subscription for user ${userId}`);

        // Unsubscribe from existing channel if any
        get().unsubscribeFromSharings();

        const channel = supabase
          .channel(`sharings-${userId}`)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'sharings',
              filter: `user_id=eq.${userId}`,
            },
            (payload) => {
              console.log(`[SharingStore] Realtime update:`, payload.eventType, (payload.new as any)?.id);

              if (payload.eventType === 'INSERT') {
                // New sharing created (possibly from another device or batch job)
                const newSharing = payload.new as Sharing;
                const exists = get().sharings.find(s => s.id === newSharing.id);
                if (!exists) {
                  console.log(`[SharingStore] Realtime INSERT: Adding sharing ${newSharing.id}`);
                  get().addSharing(newSharing);
                }
              } else if (payload.eventType === 'UPDATE') {
                // Sharing updated (status change from batch processing or Edge Function)
                const updated = payload.new as Sharing;
                console.log(`[SharingStore] Realtime UPDATE: Updating sharing ${updated.id} status to ${updated.status}`);

                set((state) => ({
                  sharings: state.sharings.map((s) =>
                    s.id === updated.id ? { ...s, ...updated } : s
                  ),
                }));
              } else if (payload.eventType === 'DELETE') {
                // Sharing deleted
                const deleted = payload.old as Sharing;
                console.log(`[SharingStore] Realtime DELETE: Removing sharing ${deleted.id}`);

                set((state) => ({
                  sharings: state.sharings.filter((s) => s.id !== deleted.id),
                }));
              }
            }
          )
          .subscribe((status) => {
            console.log(`[SharingStore] Realtime subscription status:`, status);
          });

        set({ realtimeChannel: channel });

        // Return cleanup function
        return () => {
          console.log(`[SharingStore] Cleaning up realtime subscription`);
          channel.unsubscribe();
          set({ realtimeChannel: null });
        };
      },

      /**
       * Unsubscribe from realtime updates
       */
      unsubscribeFromSharings: () => {
        const { realtimeChannel } = get();
        if (realtimeChannel) {
          console.log(`[SharingStore] Unsubscribing from realtime`);
          realtimeChannel.unsubscribe();
          set({ realtimeChannel: null });
        }
      },

      /**
       * Check reflection status from database (source of truth)
       * Returns status: "queued" | "processing" | "ready" | "error"
       * Used to verify reflection is ready after app reinstall
       */
      checkReflectionStatus: async (reflectionId: string) => {
        try {
          const { data, error } = await supabase
            .from("reflections")
            .select("status")
            .eq("id", reflectionId)
            .single();

          if (error) {
            console.warn(`[SharingStore] Failed to check reflection status:`, error);
            return "queued"; // Default to queued if we can't verify
          }

          return data?.status || "queued";
        } catch (err: any) {
          console.error(`[SharingStore] Error checking reflection status:`, err);
          return "queued";
        }
      },
    }),
    {
      name: "neshama-sharing-store",
      storage: createJSONStorage(() => AsyncStorage),
      // Only persist cache-related state, NOT transient submission state
      partialize: (state): PersistedState => ({
        sharings: state.sharings,
        lastSyncedAt: state.lastSyncedAt,
      }),
    }
  )
);
