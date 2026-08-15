/**
 * Reflection Store
 *
 * Manages reflections and practices with local caching and sync.
 * Uses stale-while-revalidate pattern:
 * - Returns cached data immediately
 * - Background syncs from server when stale (>5 minutes)
 * - Persists to AsyncStorage for offline support
 */

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/lib/supabase";
import type { Reflection } from "@/types";

// 5 minute stale threshold
const STALE_THRESHOLD_MS = 5 * 60 * 1000;

// Server-side pagination page size. Kept small so the first paint is cheap;
// older reflections are fetched on demand via loadMore (keyset on created_at).
const PAGE_SIZE = 15;

/**
 * Merge a freshly-fetched newest-first page into the already-loaded list
 * without losing pages the user has already scrolled into. Existing rows are
 * updated in place, genuinely-new rows are added, and the result is re-sorted
 * newest-first. De-duplicates by id.
 */
function mergeNewestFirst(
  existing: Reflection[],
  incoming: Reflection[],
): Reflection[] {
  const incomingById = new Map(incoming.map((r) => [r.id, r]));
  const existingIds = new Set(existing.map((r) => r.id));
  // Update any existing rows that the page refreshed.
  const updatedExisting = existing.map((r) => incomingById.get(r.id) ?? r);
  // Add rows we hadn't loaded yet (typically newer than everything we have).
  const newOnes = incoming.filter((r) => !existingIds.has(r.id));
  return [...newOnes, ...updatedExisting].sort((a, b) => {
    const at = a.created_at ? new Date(a.created_at).getTime() : 0;
    const bt = b.created_at ? new Date(b.created_at).getTime() : 0;
    return bt - at;
  });
}

// Non-persisted realtime subscription handle
let _reflectionRealtimeSub: any = null;

interface Practice {
  day: number;
  text: string;
}

interface ReflectionState {
  // Data
  reflections: Reflection[];
  currentReflection: Reflection | null;

  // Sync metadata
  lastSyncedAt: number | null;
  isSyncing: boolean;
  syncError: string | null;
  progressUpdatedAt: number | null; // Timestamp when practice progress changes

  // Pagination metadata (keyset on created_at, newest-first)
  hasMore: boolean; // Whether older pages remain on the server
  isLoadingMore: boolean; // A loadMore() request is in flight
  loadMoreError: string | null; // Last loadMore() failure, for bottom retry UI

  // Actions
  setReflections: (reflections: Reflection[]) => void;
  setCurrentReflection: (reflection: Reflection | null) => void;
  addReflection: (reflection: Reflection) => void;
  syncFromServer: (userId: string) => Promise<void>;
  loadMore: (userId: string) => Promise<void>;
  fetchCurrentReflection: (userId: string) => Promise<Reflection | null>;
  getCurrentPractices: () => Practice[];
  isStale: () => boolean;
  clearCache: () => void;
  clearError: () => void;
  markAsViewed: (reflectionId: string) => void;
  invalidateProgress: () => void; // Trigger progress refetch across all consumers
  reset: () => void; // Alias for clearCache (standard cleanup interface)
  startRealtime: (userId: string) => void;
  stopRealtime: () => void;
}

// Define what we persist
type PersistedState = Pick<
  ReflectionState,
  "reflections" | "currentReflection" | "lastSyncedAt"
>;

export const useReflectionStore = create<ReflectionState>()(
  persist(
    (set, get) => ({
      // Initial state
      reflections: [],
      currentReflection: null,
      lastSyncedAt: null,
      isSyncing: false,
      syncError: null,
      progressUpdatedAt: null,
      hasMore: true,
      isLoadingMore: false,
      loadMoreError: null,

      // Actions
      setReflections: (reflections) => set({ reflections }),

      setCurrentReflection: (reflection) => set({ currentReflection: reflection }),

      addReflection: (reflection) =>
        set((state) => ({
          reflections: [reflection, ...state.reflections],
        })),

      /**
       * Sync reflections from Supabase server
       * Only syncs reflections with status="ready" (source of truth from DB)
       * Updates both reflections list and currentReflection
       */
      syncFromServer: async (userId: string) => {
        set({ isSyncing: true, syncError: null });

        try {
          // Fetch the freshest page only (most recent first). Older pages are
          // pulled on demand via loadMore — we never load everything up front.
          const { data, error: listError } = await supabase
            .from("reflections")
            .select("*")
            .eq("user_id", userId)
            .eq("status", "ready")
            .order("created_at", { ascending: false })
            .limit(PAGE_SIZE);

          if (listError) {
            throw listError;
          }

          const page = data || [];
          const existing = get().reflections;

          // On a refresh of an already-populated list, merge the fresh page so
          // we don't discard older pages the user has scrolled into. On a cold
          // load, the page IS the list and hasMore reflects whether a full page
          // came back.
          const reflections =
            existing.length === 0
              ? page
              : mergeNewestFirst(existing, page);

          set({
            reflections,
            currentReflection: reflections[0] ?? null,
            lastSyncedAt: Date.now(),
            isSyncing: false,
            syncError: null,
            // Only (re)derive hasMore from the page on a cold load; on a merge
            // we keep whatever depth the user already paged to.
            ...(existing.length === 0
              ? { hasMore: page.length === PAGE_SIZE }
              : {}),
          });
        } catch (error: any) {
          console.error("[ReflectionStore] Sync error:", error);
          set({
            isSyncing: false,
            syncError: error?.message || "Failed to sync reflections",
          });
        }
      },

      /**
       * Load the next page of older reflections (keyset on created_at). Appends
       * to the existing list, de-duplicates by id, and updates hasMore. Safe to
       * call repeatedly — concurrent / exhausted / mid-sync calls are no-ops.
       */
      loadMore: async (userId: string) => {
        const { isLoadingMore, hasMore, isSyncing, reflections } = get();
        if (isLoadingMore || isSyncing || !hasMore) return;

        // Keyset cursor = created_at of the oldest row we currently hold.
        const cursor = reflections[reflections.length - 1]?.created_at;
        if (!cursor) {
          set({ hasMore: false });
          return;
        }

        set({ isLoadingMore: true, loadMoreError: null });

        try {
          const { data, error } = await supabase
            .from("reflections")
            .select("*")
            .eq("user_id", userId)
            .eq("status", "ready")
            .lt("created_at", cursor)
            .order("created_at", { ascending: false })
            .limit(PAGE_SIZE);

          if (error) throw error;

          const page = data || [];

          set((state) => {
            const seen = new Set(state.reflections.map((r) => r.id));
            const appended = page.filter((r) => !seen.has(r.id));
            return {
              reflections: [...state.reflections, ...appended],
              hasMore: page.length === PAGE_SIZE,
              isLoadingMore: false,
              loadMoreError: null,
            };
          });
        } catch (error: any) {
          console.error("[ReflectionStore] loadMore error:", error);
          set({
            isLoadingMore: false,
            loadMoreError: error?.message || "Failed to load more reflections",
          });
        }
      },

      /**
       * Fetch just the current (most recent) reflection
       * Used when we only need the latest ready reflection quickly
       * Filters for status="ready" (source of truth from DB)
       */
      fetchCurrentReflection: async (userId: string) => {
        try {
          const { data, error } = await supabase
            .from("reflections")
            .select("*")
            .eq("user_id", userId)
            .eq("status", "ready")
            .order("created_at", { ascending: false })
            .limit(1)
            .single();

          if (error && error.code !== "PGRST116") {
            // PGRST116 = no rows found, which is fine
            throw error;
          }

          if (data) {
            set({ currentReflection: data });
          }

          return data || null;
        } catch (error: any) {
          console.error("[ReflectionStore] Fetch current error:", error);
          return null;
        }
      },

      /**
       * Get practices from current reflection as structured array
       */
      getCurrentPractices: () => {
        const { currentReflection } = get();
        if (!currentReflection) return [];

        return [
          { day: 0, text: currentReflection.practice_day_0 || "" },
          { day: 1, text: currentReflection.practice_day_1 || "" },
          { day: 2, text: currentReflection.practice_day_2 || "" },
        ];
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
       * Clear all cached data (used on logout)
       */
      clearCache: () =>
        set({
          reflections: [],
          currentReflection: null,
          lastSyncedAt: null,
          isSyncing: false,
          syncError: null,
          hasMore: true,
          isLoadingMore: false,
          loadMoreError: null,
        }),

      /**
       * Mark a reflection as viewed locally
       */
      markAsViewed: (reflectionId) => {
        set((state) => {
          const updatedReflections = state.reflections.map((r) =>
            r.id === reflectionId ? { ...r, is_viewed: true } : r
          );
          const updatedCurrent =
            state.currentReflection?.id === reflectionId
              ? { ...state.currentReflection, is_viewed: true }
              : state.currentReflection;

          return {
            reflections: updatedReflections,
            currentReflection: updatedCurrent,
          };
        });
      },

      /**
       * Clear error state
       */
      clearError: () => set({ syncError: null }),

      /**
       * Invalidate practice progress - triggers refetch in all usePractices consumers
       */
      invalidateProgress: () => set({ progressUpdatedAt: Date.now() }),

      /**
       * Alias for clearCache (standard cleanup interface)
       */
      reset: () =>
        set({
          reflections: [],
          currentReflection: null,
          lastSyncedAt: null,
          isSyncing: false,
          syncError: null,
          progressUpdatedAt: null,
          hasMore: true,
          isLoadingMore: false,
          loadMoreError: null,
        }),

      /**
       * Start realtime subscription for reflections in `ready` state for a user
       */
      startRealtime: (userId: string) => {
        try {
          // Avoid duplicate subscriptions
          if (_reflectionRealtimeSub) return;

          // Use Supabase v2 channel API to listen for postgres changes on reflections
          const channel = supabase
            .channel(`realtime:reflections:user:${userId}`)
            .on(
              "postgres_changes",
              { event: "*", schema: "public", table: "reflections", filter: `user_id=eq.${userId}` },
              (payload: any) => {
                try {
                  // Normalize event type and record across client versions
                  const ev = payload?.eventType ?? payload?.type ?? payload?.event ?? payload?.event_type ?? null;
                  const rec: Reflection | null = payload?.record ?? payload?.new ?? payload?.old ?? payload?.old_record ?? null;
                  console.debug("[ReflectionStore][Realtime] event:", ev, "id:", rec?.id);
                  // Debugging: log unexpected payload shapes when delete isn't firing
                  if (!rec) {
                    console.debug("[ReflectionStore][Realtime] No record in payload:", payload);
                    return;
                  }

                  // Handle events
                  if (ev === "INSERT") {
                    if (rec.status !== "ready") return;
                    set((state) => {
                      if (state.reflections.find((r) => r.id === rec.id)) return state;
                      return {
                        reflections: [rec, ...state.reflections],
                        currentReflection: rec,
                        lastSyncedAt: Date.now(),
                      };
                    });
                    return;
                  }
                  if (ev === "UPDATE") {
                    if (rec.status !== "ready") return;
                    set((state) => {
                      const exists = state.reflections.find((r) => r.id === rec.id);
                      if (exists) {
                        const updatedList = state.reflections.map((r) =>
                          r.id === rec.id ? { ...r, ...rec } : r
                        );
                        return {
                          reflections: updatedList,
                          currentReflection: updatedList[0] || state.currentReflection,
                          lastSyncedAt: Date.now(),
                        };
                      }
                      return {
                        reflections: [rec, ...state.reflections],
                        currentReflection: rec,
                        lastSyncedAt: Date.now(),
                      };
                    });
                    return;
                  }

                  if (ev === "DELETE") {
                    set((state) => {
                      const updatedList = state.reflections.filter((r) => r.id !== rec.id);
                      const currentIsDeleted = state.currentReflection?.id === rec.id;
                      return {
                        reflections: updatedList,
                        currentReflection: currentIsDeleted ? (updatedList[0] || null) : state.currentReflection,
                        lastSyncedAt: Date.now(),
                      };
                    });
                    return;
                  }

                  // Fallback: handle if event name is missing but record indicates deletion
                  // Some setups may deliver deletes with an 'old' record and no explicit DELETE event
                  if (payload?.old && !payload?.record) {
                    set((state) => {
                      const updatedList = state.reflections.filter((r) => r.id !== payload.old.id);
                      const currentIsDeleted = state.currentReflection?.id === payload.old.id;
                      return {
                        reflections: updatedList,
                        currentReflection: currentIsDeleted ? (updatedList[0] || null) : state.currentReflection,
                        lastSyncedAt: Date.now(),
                      };
                    });
                    return;
                  }
                } catch (err) {
                  console.warn("[ReflectionStore][Realtime] Error processing payload:", err, payload);
                }
              }
            )
            .subscribe();

          _reflectionRealtimeSub = channel;
        } catch (err) {
          console.warn("[ReflectionStore] Failed to start realtime subscription:", err);
        }
      },

      /**
       * Stop realtime subscription
       */
      stopRealtime: () => {
        try {
          if (!_reflectionRealtimeSub) return;
          const sub = _reflectionRealtimeSub;
          if (typeof supabase.removeChannel === "function") {
            supabase.removeChannel(sub);
          } else if (typeof supabase.removeSubscription === "function") {
            supabase.removeSubscription(sub);
          } else if (sub.unsubscribe) {
            sub.unsubscribe();
          }
        } catch (err) {
          console.warn("[ReflectionStore] Failed to stop realtime subscription:", err);
        } finally {
          _reflectionRealtimeSub = null;
        }
      },
    }),
    {
      name: "neshama-reflection-store",
      storage: createJSONStorage(() => AsyncStorage),
      // Only persist data and sync timestamp, not sync state
      partialize: (state): PersistedState => ({
        reflections: state.reflections,
        currentReflection: state.currentReflection,
        lastSyncedAt: state.lastSyncedAt,
      }),
    }
  )
);
