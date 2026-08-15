/**
 * Sync Service Tests
 *
 * Tests for the sync service that orchestrates data synchronization.
 * Following TDD: these tests are written FIRST, before implementation.
 */

// Mock AsyncStorage
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
  removeItem: jest.fn(() => Promise.resolve()),
  clear: jest.fn(() => Promise.resolve()),
  getAllKeys: jest.fn(() => Promise.resolve([])),
  multiGet: jest.fn(() => Promise.resolve([])),
  multiSet: jest.fn(() => Promise.resolve()),
  multiRemove: jest.fn(() => Promise.resolve()),
}));

// Mock Supabase
jest.mock('@/lib/supabase', () => ({
  supabase: {
    from: jest.fn(() => ({
      select: jest.fn(() => ({
        eq: jest.fn(() => ({
          order: jest.fn(() => ({
            limit: jest.fn(() => Promise.resolve({ data: [], error: null })),
          })),
        })),
      })),
    })),
  },
}));

// Mock services
jest.mock('@/services', () => ({
  checkInService: {
    canUserShare: jest.fn(),
    createEncryptedSharing: jest.fn(),
  },
  reflectionService: {
    generateReflection: jest.fn(),
    saveReflection: jest.fn(),
  },
}));

// Import after mocks
import { syncService } from '@/services/syncService';
import { useReflectionStore } from '@/stores/reflectionStore';
import { useSharingStore } from '@/stores/sharingStore';

describe('syncService', () => {
  beforeEach(() => {
    jest.clearAllMocks();

    // Reset stores
    useReflectionStore.setState({
      reflections: [],
      currentReflection: null,
      lastSyncedAt: null,
      isSyncing: false,
      syncError: null,
    });

    useSharingStore.setState({
      text: '',
      isProcessing: false,
      reflectionId: null,
      error: null,
      wasQueued: false,
      sharings: [],
      lastSyncedAt: null,
      isSyncing: false,
    });
  });

  describe('syncAll', () => {
    it('syncs both reflections and sharings', async () => {
      const reflectionSyncSpy = jest.spyOn(
        useReflectionStore.getState(),
        'syncFromServer'
      );
      const sharingSyncSpy = jest.spyOn(
        useSharingStore.getState(),
        'syncFromServer'
      );

      await syncService.syncAll('user-123');

      // Both stores should have had their sync method called
      expect(reflectionSyncSpy).toHaveBeenCalledWith('user-123');
      expect(sharingSyncSpy).toHaveBeenCalledWith('user-123');
    });

    it('returns success true when all syncs succeed', async () => {
      const result = await syncService.syncAll('user-123');

      expect(result.success).toBe(true);
    });

    it('handles partial failures gracefully', async () => {
      // Make reflections sync throw
      jest.spyOn(useReflectionStore.getState(), 'syncFromServer')
        .mockRejectedValueOnce(new Error('Network error'));

      const result = await syncService.syncAll('user-123');

      // Should return failure but not throw
      expect(result.success).toBe(false);
    });

    it('continues syncing sharings even if reflections sync fails', async () => {
      const sharingSyncSpy = jest.spyOn(
        useSharingStore.getState(),
        'syncFromServer'
      );

      // Make reflections sync throw
      jest.spyOn(useReflectionStore.getState(), 'syncFromServer')
        .mockRejectedValueOnce(new Error('Network error'));

      await syncService.syncAll('user-123');

      // Sharings sync should still be called
      expect(sharingSyncSpy).toHaveBeenCalled();
    });
  });

  describe('isStale', () => {
    it('returns true when lastSyncedAt is null', () => {
      expect(syncService.isStale(null)).toBe(true);
    });

    it('returns true when lastSyncedAt is more than 5 minutes ago', () => {
      const sixMinutesAgo = Date.now() - 6 * 60 * 1000;
      expect(syncService.isStale(sixMinutesAgo)).toBe(true);
    });

    it('returns false when lastSyncedAt is less than 5 minutes ago', () => {
      const fourMinutesAgo = Date.now() - 4 * 60 * 1000;
      expect(syncService.isStale(fourMinutesAgo)).toBe(false);
    });

    it('returns true when lastSyncedAt is exactly 5 minutes ago', () => {
      const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;
      expect(syncService.isStale(fiveMinutesAgo)).toBe(true);
    });
  });

  describe('clearAllCaches', () => {
    it('clears reflection store cache', async () => {
      useReflectionStore.setState({
        reflections: [{ id: 'ref-1' } as any],
        currentReflection: { id: 'ref-1' } as any,
        lastSyncedAt: Date.now(),
      });

      await syncService.clearAllCaches();

      const state = useReflectionStore.getState();
      expect(state.reflections).toEqual([]);
      expect(state.currentReflection).toBeNull();
      expect(state.lastSyncedAt).toBeNull();
    });

    it('clears sharing store cache', async () => {
      useSharingStore.setState({
        sharings: [{ id: 'sharing-1' } as any],
        lastSyncedAt: Date.now(),
      });

      await syncService.clearAllCaches();

      const state = useSharingStore.getState();
      expect(state.sharings).toEqual([]);
      expect(state.lastSyncedAt).toBeNull();
    });

    it('preserves sharing submission state during cache clear', async () => {
      useSharingStore.setState({
        text: 'Current text',
        isProcessing: true,
        sharings: [{ id: 'sharing-1' } as any],
      });

      await syncService.clearAllCaches();

      const state = useSharingStore.getState();
      // Cache cleared
      expect(state.sharings).toEqual([]);
      // Submission state preserved
      expect(state.text).toBe('Current text');
      expect(state.isProcessing).toBe(true);
    });
  });

  describe('getOverallSyncStatus', () => {
    it('returns isSyncing true if any store is syncing', () => {
      useReflectionStore.setState({ isSyncing: true });
      useSharingStore.setState({ isSyncing: false });

      const status = syncService.getOverallSyncStatus();
      expect(status.isSyncing).toBe(true);
    });

    it('returns isSyncing false if no stores are syncing', () => {
      useReflectionStore.setState({ isSyncing: false });
      useSharingStore.setState({ isSyncing: false });

      const status = syncService.getOverallSyncStatus();
      expect(status.isSyncing).toBe(false);
    });

    it('returns oldest lastSyncedAt', () => {
      const older = Date.now() - 10 * 60 * 1000;
      const newer = Date.now() - 2 * 60 * 1000;

      useReflectionStore.setState({ lastSyncedAt: newer });
      useSharingStore.setState({ lastSyncedAt: older });

      const status = syncService.getOverallSyncStatus();
      expect(status.lastSyncedAt).toBe(older);
    });

    it('returns null lastSyncedAt if any store has null', () => {
      useReflectionStore.setState({ lastSyncedAt: Date.now() });
      useSharingStore.setState({ lastSyncedAt: null });

      const status = syncService.getOverallSyncStatus();
      expect(status.lastSyncedAt).toBeNull();
    });

    it('returns isStale true if any data is stale', () => {
      const staleTime = Date.now() - 10 * 60 * 1000;
      useReflectionStore.setState({ lastSyncedAt: staleTime });
      useSharingStore.setState({ lastSyncedAt: Date.now() });

      const status = syncService.getOverallSyncStatus();
      expect(status.isStale).toBe(true);
    });
  });
});
