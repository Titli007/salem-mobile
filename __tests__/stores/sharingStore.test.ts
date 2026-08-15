/**
 * Sharing Store Tests
 *
 * Tests for the sharing store with persistence and caching.
 * Following TDD: these tests are written FIRST, before implementation.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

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

// Mock services
jest.mock('@/services', () => ({
  checkInService: {
    canUserShare: jest.fn(() =>
      Promise.resolve({
        canShare: true,
        daysRemaining: 0,
        lastReflectionAt: null,
        queuedCount: 0,
      })
    ),
    createEncryptedSharing: jest.fn(() =>
      Promise.resolve({
        id: 'sharing-123',
        user_id: 'user-123',
        text: null,
        encrypted_text: 'encrypted...',
        encryption_nonce: 'nonce...',
        themes: [],
        created_at: new Date().toISOString(),
      })
    ),
    getSharings: jest.fn(() => Promise.resolve([])),
  },
  reflectionService: {
    generateReflection: jest.fn(() =>
      Promise.resolve({
        bridge_text: 'Bridge text',
        practice_day_0: 'Practice 0',
        practice_day_1: 'Practice 1',
        practice_day_2: 'Practice 2',
        spark_blessings: ['Blessing 1'],
        story_id: 'story-1',
        story_title: 'Story Title',
        story_content: 'Story content',
        canonical_ref: 'ref-123',
        similarity: 0.85,
      })
    ),
    saveReflection: jest.fn(() =>
      Promise.resolve({
        id: 'reflection-123',
        user_id: 'user-123',
        sharing_id: 'sharing-123',
      })
    ),
  },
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

// Import after mocks
import { useSharingStore } from '@/stores/sharingStore';
import type { Sharing } from '@/types';

const mockSharing: Sharing = {
  id: 'sharing-1',
  user_id: 'user-123',
  text: null,
  encrypted_text: 'encrypted...',
  encryption_nonce: 'nonce...',
  themes: ['gratitude', 'hope'],
  created_at: '2024-01-15T10:00:00Z',
};

const mockSharing2: Sharing = {
  ...mockSharing,
  id: 'sharing-2',
  created_at: '2024-01-14T10:00:00Z',
};

describe('sharingStore', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Reset the store state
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

  describe('persistence', () => {
    it('persists sharings to AsyncStorage', async () => {
      useSharingStore.getState().setSharings([mockSharing]);

      // Wait for persistence to complete
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(AsyncStorage.setItem).toHaveBeenCalled();
      const calls = (AsyncStorage.setItem as jest.Mock).mock.calls;
      const lastCall = calls[calls.length - 1];
      expect(lastCall[0]).toBe('neshama-sharing-store');

      const savedData = JSON.parse(lastCall[1]);
      expect(savedData.state.sharings).toHaveLength(1);
      expect(savedData.state.sharings[0].id).toBe('sharing-1');
    });

    it('persists lastSyncedAt to AsyncStorage', async () => {
      const timestamp = Date.now();
      useSharingStore.setState({ lastSyncedAt: timestamp });

      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(AsyncStorage.setItem).toHaveBeenCalled();
      const calls = (AsyncStorage.setItem as jest.Mock).mock.calls;
      const lastCall = calls[calls.length - 1];

      const savedData = JSON.parse(lastCall[1]);
      expect(savedData.state.lastSyncedAt).toBe(timestamp);
    });

    it('does not persist transient state (text, isProcessing, error)', async () => {
      useSharingStore.setState({
        text: 'Some text',
        isProcessing: true,
        error: 'Some error',
        sharings: [mockSharing],
      });

      await new Promise((resolve) => setTimeout(resolve, 100));

      const calls = (AsyncStorage.setItem as jest.Mock).mock.calls;
      if (calls.length > 0) {
        const lastCall = calls[calls.length - 1];
        const savedData = JSON.parse(lastCall[1]);

        // These should NOT be persisted
        expect(savedData.state.text).toBeUndefined();
        expect(savedData.state.isProcessing).toBeUndefined();
        expect(savedData.state.error).toBeUndefined();

        // This should be persisted
        expect(savedData.state.sharings).toBeDefined();
      }
    });
  });

  describe('actions', () => {
    it('setSharings updates sharings array', () => {
      useSharingStore.getState().setSharings([mockSharing, mockSharing2]);

      const state = useSharingStore.getState();
      expect(state.sharings).toHaveLength(2);
    });

    it('addSharing prepends to sharings array', () => {
      useSharingStore.getState().setSharings([mockSharing2]);
      useSharingStore.getState().addSharing(mockSharing);

      const state = useSharingStore.getState();
      expect(state.sharings).toHaveLength(2);
      expect(state.sharings[0].id).toBe('sharing-1'); // Most recent first
    });
  });

  describe('sync', () => {
    it('sets isSyncing true during sync', async () => {
      const promise = useSharingStore.getState().syncFromServer('user-123');

      expect(useSharingStore.getState().isSyncing).toBe(true);

      await promise;
    });

    it('sets isSyncing false after sync completes', async () => {
      await useSharingStore.getState().syncFromServer('user-123');

      expect(useSharingStore.getState().isSyncing).toBe(false);
    });

    it('updates lastSyncedAt after successful sync', async () => {
      const beforeSync = Date.now();
      await useSharingStore.getState().syncFromServer('user-123');
      const afterSync = Date.now();

      const { lastSyncedAt } = useSharingStore.getState();
      expect(lastSyncedAt).toBeGreaterThanOrEqual(beforeSync);
      expect(lastSyncedAt).toBeLessThanOrEqual(afterSync);
    });
  });

  describe('isStale', () => {
    it('returns true when lastSyncedAt is null', () => {
      useSharingStore.setState({ lastSyncedAt: null });

      expect(useSharingStore.getState().isStale()).toBe(true);
    });

    it('returns true when lastSyncedAt is more than 5 minutes ago', () => {
      const sixMinutesAgo = Date.now() - 6 * 60 * 1000;
      useSharingStore.setState({ lastSyncedAt: sixMinutesAgo });

      expect(useSharingStore.getState().isStale()).toBe(true);
    });

    it('returns false when lastSyncedAt is less than 5 minutes ago', () => {
      const fourMinutesAgo = Date.now() - 4 * 60 * 1000;
      useSharingStore.setState({ lastSyncedAt: fourMinutesAgo });

      expect(useSharingStore.getState().isStale()).toBe(false);
    });
  });

  describe('clearCache', () => {
    it('clears sharings and sync state', () => {
      useSharingStore.setState({
        sharings: [mockSharing],
        lastSyncedAt: Date.now(),
        isSyncing: true,
      });

      useSharingStore.getState().clearCache();

      const state = useSharingStore.getState();
      expect(state.sharings).toEqual([]);
      expect(state.lastSyncedAt).toBeNull();
      expect(state.isSyncing).toBe(false);
    });

    it('preserves current submission state during clearCache', () => {
      useSharingStore.setState({
        text: 'Current text',
        isProcessing: true,
        sharings: [mockSharing],
      });

      useSharingStore.getState().clearCache();

      const state = useSharingStore.getState();
      // Cache-related should be cleared
      expect(state.sharings).toEqual([]);
      // Current submission state should NOT be affected
      expect(state.text).toBe('Current text');
      expect(state.isProcessing).toBe(true);
    });
  });
});
