/**
 * Sync Service
 *
 * Orchestrates data synchronization between local cache and server.
 * Uses stale-while-revalidate pattern with 5-minute threshold.
 *
 * Key responsibilities:
 * - Coordinate sync across multiple stores
 * - Provide unified stale detection
 * - Handle cache clearing on logout
 * - Provide overall sync status
 */

import { useReflectionStore } from "@/stores/reflectionStore";
import { useSharingStore } from "@/stores/sharingStore";
import { useSubscriptionStore } from "@/stores/subscriptionStore";
import { useUserStore } from "@/stores/userStore";
import { JOURNAL_STORAGE_KEYS } from "@/services/journalService";
import AsyncStorage from "@react-native-async-storage/async-storage";

// 5 minute stale threshold
const STALE_THRESHOLD_MS = 5 * 60 * 1000;

interface SyncResult {
  success: boolean;
  errors?: string[];
}

interface SyncStatus {
  isSyncing: boolean;
  lastSyncedAt: number | null;
  isStale: boolean;
}

export const syncService = {
  /**
   * Sync all cached data from server
   * Runs syncs in parallel for performance
   */
  async syncAll(userId: string): Promise<SyncResult> {
    const errors: string[] = [];

    // Run syncs in parallel
    const results = await Promise.allSettled([
      useReflectionStore.getState().syncFromServer(userId),
      useSharingStore.getState().syncFromServer(userId),
    ]);

    // Collect any errors
    results.forEach((result, index) => {
      if (result.status === "rejected") {
        const storeName = index === 0 ? "reflections" : "sharings";
        errors.push(`Failed to sync ${storeName}: ${result.reason?.message || "Unknown error"}`);
        console.error(`[SyncService] ${storeName} sync failed:`, result.reason);
      }
    });

    return {
      success: errors.length === 0,
      errors: errors.length > 0 ? errors : undefined,
    };
  },

  /**
   * Check if a timestamp is stale (>5 minutes old)
   */
  isStale(lastSyncedAt: number | null): boolean {
    if (lastSyncedAt === null) return true;
    return Date.now() - lastSyncedAt >= STALE_THRESHOLD_MS;
  },

  /**
   * Clear all local caches (used on logout)
   */
  async clearAllCaches(): Promise<void> {
    useReflectionStore.getState().clearCache();
    useSharingStore.getState().clearCache();
    useSubscriptionStore.getState().reset();
    useUserStore.getState().logout();
    // Purge every cached key EXCEPT device-local journal data. Journals are
    // never synced to the server and must persist across logout — a blanket
    // AsyncStorage.clear() here previously deleted the entries and the device
    // decryption key, silently wiping the user's journals on sign-out.
    try {
      const allKeys = await AsyncStorage.getAllKeys();
      const keysToRemove = allKeys.filter(
        (key) => !JOURNAL_STORAGE_KEYS.includes(key)
      );
      if (keysToRemove.length > 0) {
        await AsyncStorage.multiRemove(keysToRemove);
      }
    } catch (error) {
      console.error(error);
    }
  },

  /**
   * Get overall sync status across all stores
   * Returns the "worst case" status (oldest sync time, any syncing, any stale)
   */
  getOverallSyncStatus(): SyncStatus {
    const reflectionState = useReflectionStore.getState();
    const sharingState = useSharingStore.getState();

    // Is any store syncing?
    const isSyncing = reflectionState.isSyncing || sharingState.isSyncing;

    // Get the oldest lastSyncedAt (null if any is null)
    let lastSyncedAt: number | null = null;
    if (reflectionState.lastSyncedAt !== null && sharingState.lastSyncedAt !== null) {
      lastSyncedAt = Math.min(reflectionState.lastSyncedAt, sharingState.lastSyncedAt);
    }

    // Is any data stale?
    const isStale =
      reflectionState.isStale() || sharingState.isStale();

    return {
      isSyncing,
      lastSyncedAt,
      isStale,
    };
  },

  /**
   * Sync only if data is stale
   * Returns true if sync was triggered, false if data was fresh
   */
  async syncIfStale(userId: string): Promise<boolean> {
    const { isStale } = this.getOverallSyncStatus();

    if (isStale) {
      await this.syncAll(userId);
      return true;
    }

    return false;
  },
};
