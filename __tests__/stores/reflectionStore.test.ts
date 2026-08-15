/**
 * Reflection Store Tests
 *
 * Tests for the reflection store with persistence and caching.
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

// Mock Supabase
jest.mock('@/lib/supabase', () => ({
  supabase: {
    from: jest.fn(() => ({
      select: jest.fn(() => ({
        eq: jest.fn(() => ({
          order: jest.fn(() => ({
            limit: jest.fn(() => Promise.resolve({ data: [], error: null })),
          })),
          single: jest.fn(() => Promise.resolve({ data: null, error: null })),
        })),
      })),
    })),
  },
}));

// Import after mocks
import { useReflectionStore } from '@/stores/reflectionStore';
import type { Reflection } from '@/types';

const mockReflection: Reflection = {
  id: 'ref-1',
  user_id: 'user-123',
  sharing_id: 'sharing-1',
  story_id: 'story-1',
  bridge_text: 'This is a bridge text connecting your experience...',
  practice_day_0: 'Take a moment to breathe and reflect',
  practice_day_1: 'Notice the small blessings around you',
  practice_day_2: 'Share kindness with someone today',
  spark_blessings: ['May you find peace', 'May you be surrounded by love'],
  bridge_audio_url: null,
  story_title: 'The Water Carrier',
  story_content: 'A story about carrying water...',
  canonical_ref: 'ref-123',
  similarity: 0.85,
  practices_theme: 'mindfulness',
  created_at: '2024-01-15T10:00:00Z',
};

const mockReflection2: Reflection = {
  ...mockReflection,
  id: 'ref-2',
  bridge_text: 'Another reflection text...',
  created_at: '2024-01-14T10:00:00Z',
};

describe('reflectionStore', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Reset the store state
    useReflectionStore.setState({
      reflections: [],
      currentReflection: null,
      lastSyncedAt: null,
      isSyncing: false,
      syncError: null,
    });
  });

  describe('initial state', () => {
    it('has empty reflections array', () => {
      const state = useReflectionStore.getState();
      expect(state.reflections).toEqual([]);
    });

    it('has null currentReflection', () => {
      const state = useReflectionStore.getState();
      expect(state.currentReflection).toBeNull();
    });

    it('has null lastSyncedAt', () => {
      const state = useReflectionStore.getState();
      expect(state.lastSyncedAt).toBeNull();
    });

    it('has isSyncing as false', () => {
      const state = useReflectionStore.getState();
      expect(state.isSyncing).toBe(false);
    });
  });

  describe('caching', () => {
    it('persists reflections to AsyncStorage', async () => {
      useReflectionStore.getState().setReflections([mockReflection]);

      // Wait for persistence to complete
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(AsyncStorage.setItem).toHaveBeenCalled();
      const calls = (AsyncStorage.setItem as jest.Mock).mock.calls;
      const lastCall = calls[calls.length - 1];
      expect(lastCall[0]).toBe('neshama-reflection-store');

      const savedData = JSON.parse(lastCall[1]);
      expect(savedData.state.reflections).toHaveLength(1);
      expect(savedData.state.reflections[0].id).toBe('ref-1');
    });

    it('persists currentReflection to AsyncStorage', async () => {
      useReflectionStore.getState().setCurrentReflection(mockReflection);

      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(AsyncStorage.setItem).toHaveBeenCalled();
      const calls = (AsyncStorage.setItem as jest.Mock).mock.calls;
      const lastCall = calls[calls.length - 1];

      const savedData = JSON.parse(lastCall[1]);
      expect(savedData.state.currentReflection?.id).toBe('ref-1');
    });

    it('persists lastSyncedAt timestamp', async () => {
      const timestamp = Date.now();
      useReflectionStore.setState({ lastSyncedAt: timestamp });

      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(AsyncStorage.setItem).toHaveBeenCalled();
      const calls = (AsyncStorage.setItem as jest.Mock).mock.calls;
      const lastCall = calls[calls.length - 1];

      const savedData = JSON.parse(lastCall[1]);
      expect(savedData.state.lastSyncedAt).toBe(timestamp);
    });
  });

  describe('actions', () => {
    it('setReflections updates reflections array', () => {
      useReflectionStore.getState().setReflections([mockReflection, mockReflection2]);

      const state = useReflectionStore.getState();
      expect(state.reflections).toHaveLength(2);
      expect(state.reflections[0].id).toBe('ref-1');
      expect(state.reflections[1].id).toBe('ref-2');
    });

    it('setCurrentReflection updates currentReflection', () => {
      useReflectionStore.getState().setCurrentReflection(mockReflection);

      const state = useReflectionStore.getState();
      expect(state.currentReflection?.id).toBe('ref-1');
      expect(state.currentReflection?.bridge_text).toBe(mockReflection.bridge_text);
    });

    it('addReflection prepends to reflections array', () => {
      useReflectionStore.getState().setReflections([mockReflection2]);
      useReflectionStore.getState().addReflection(mockReflection);

      const state = useReflectionStore.getState();
      expect(state.reflections).toHaveLength(2);
      expect(state.reflections[0].id).toBe('ref-1'); // Most recent first
      expect(state.reflections[1].id).toBe('ref-2');
    });

    it('clearCache resets all state', () => {
      useReflectionStore.setState({
        reflections: [mockReflection],
        currentReflection: mockReflection,
        lastSyncedAt: Date.now(),
        isSyncing: true,
        syncError: 'Some error',
      });

      useReflectionStore.getState().clearCache();

      const state = useReflectionStore.getState();
      expect(state.reflections).toEqual([]);
      expect(state.currentReflection).toBeNull();
      expect(state.lastSyncedAt).toBeNull();
      expect(state.isSyncing).toBe(false);
      expect(state.syncError).toBeNull();
    });
  });

  describe('sync', () => {
    it('sets isSyncing true during sync', async () => {
      const promise = useReflectionStore.getState().syncFromServer('user-123');

      expect(useReflectionStore.getState().isSyncing).toBe(true);

      await promise;
    });

    it('sets isSyncing false after sync completes', async () => {
      await useReflectionStore.getState().syncFromServer('user-123');

      expect(useReflectionStore.getState().isSyncing).toBe(false);
    });

    it('updates lastSyncedAt after successful sync', async () => {
      const beforeSync = Date.now();
      await useReflectionStore.getState().syncFromServer('user-123');
      const afterSync = Date.now();

      const { lastSyncedAt } = useReflectionStore.getState();
      expect(lastSyncedAt).toBeGreaterThanOrEqual(beforeSync);
      expect(lastSyncedAt).toBeLessThanOrEqual(afterSync);
    });

    it('stores syncError on failure', async () => {
      // Mock a failure
      const supabase = require('@/lib/supabase').supabase;
      supabase.from.mockReturnValueOnce({
        select: jest.fn(() => ({
          eq: jest.fn(() => ({
            order: jest.fn(() => ({
              limit: jest.fn(() =>
                Promise.resolve({ data: null, error: { message: 'Network error' } })
              ),
            })),
          })),
        })),
      });

      await useReflectionStore.getState().syncFromServer('user-123');

      const state = useReflectionStore.getState();
      expect(state.syncError).toBe('Network error');
      expect(state.isSyncing).toBe(false);
    });

    it('clears syncError on successful sync', async () => {
      useReflectionStore.setState({ syncError: 'Previous error' });

      await useReflectionStore.getState().syncFromServer('user-123');

      expect(useReflectionStore.getState().syncError).toBeNull();
    });
  });

  describe('getCurrentPractices', () => {
    it('returns practices from currentReflection', () => {
      useReflectionStore.setState({ currentReflection: mockReflection });

      const practices = useReflectionStore.getState().getCurrentPractices();

      expect(practices).toEqual([
        { day: 0, text: mockReflection.practice_day_0 },
        { day: 1, text: mockReflection.practice_day_1 },
        { day: 2, text: mockReflection.practice_day_2 },
      ]);
    });

    it('returns empty array when no currentReflection', () => {
      useReflectionStore.setState({ currentReflection: null });

      const practices = useReflectionStore.getState().getCurrentPractices();

      expect(practices).toEqual([]);
    });
  });

  describe('isStale', () => {
    it('returns true when lastSyncedAt is null', () => {
      useReflectionStore.setState({ lastSyncedAt: null });

      expect(useReflectionStore.getState().isStale()).toBe(true);
    });

    it('returns true when lastSyncedAt is more than 5 minutes ago', () => {
      const sixMinutesAgo = Date.now() - 6 * 60 * 1000;
      useReflectionStore.setState({ lastSyncedAt: sixMinutesAgo });

      expect(useReflectionStore.getState().isStale()).toBe(true);
    });

    it('returns false when lastSyncedAt is less than 5 minutes ago', () => {
      const fourMinutesAgo = Date.now() - 4 * 60 * 1000;
      useReflectionStore.setState({ lastSyncedAt: fourMinutesAgo });

      expect(useReflectionStore.getState().isStale()).toBe(false);
    });
  });
});
