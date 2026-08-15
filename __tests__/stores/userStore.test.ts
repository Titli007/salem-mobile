/**
 * User Store Tests
 *
 * Tests for the user store with persistence.
 * Following TDD: these tests are written FIRST, before implementation.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useUserStore } from '@/stores/userStore';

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

describe('userStore with persistence', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Reset the store state
    useUserStore.setState({
      user: null,
      isAuthenticated: false,
      onboardingData: {},
      onboardingStep: 0,
      hasCompletedOnboarding: false,
    });
  });

  it('persists onboardingData to AsyncStorage', async () => {
    useUserStore.getState().setOnboardingData({ name: 'John' });

    // Wait for persistence to complete
    await new Promise((resolve) => setTimeout(resolve, 100));

    // Verify setItem was called with the correct key and data
    expect(AsyncStorage.setItem).toHaveBeenCalled();
    const calls = (AsyncStorage.setItem as jest.Mock).mock.calls;
    const lastCall = calls[calls.length - 1];
    expect(lastCall[0]).toBe('neshama-user-store');

    const savedData = JSON.parse(lastCall[1]);
    expect(savedData.state.onboardingData).toEqual({ name: 'John' });
  });

  it('persists onboardingStep to AsyncStorage', async () => {
    useUserStore.getState().setOnboardingStep(3);

    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(AsyncStorage.setItem).toHaveBeenCalled();
    const calls = (AsyncStorage.setItem as jest.Mock).mock.calls;
    const lastCall = calls[calls.length - 1];

    const savedData = JSON.parse(lastCall[1]);
    expect(savedData.state.onboardingStep).toBe(3);
  });

  it('persists hasCompletedOnboarding to AsyncStorage', async () => {
    useUserStore.getState().completeOnboarding();

    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(AsyncStorage.setItem).toHaveBeenCalled();
    const calls = (AsyncStorage.setItem as jest.Mock).mock.calls;
    const lastCall = calls[calls.length - 1];

    const savedData = JSON.parse(lastCall[1]);
    expect(savedData.state.hasCompletedOnboarding).toBe(true);
  });

  it('clears persisted state on logout', async () => {
    // Set some state first
    useUserStore.getState().setOnboardingData({ name: 'John' });
    useUserStore.getState().setOnboardingStep(3);
    useUserStore.getState().setUser({
      id: 'user-123',
      email: 'test@example.com',
      name: 'Test',
      createdAt: new Date(),
    });

    // Logout
    useUserStore.getState().logout();

    await new Promise((resolve) => setTimeout(resolve, 100));

    // Verify state is cleared
    const state = useUserStore.getState();
    expect(state.onboardingData).toEqual({});
    expect(state.onboardingStep).toBe(0);
    expect(state.hasCompletedOnboarding).toBe(false);
    expect(state.user).toBeNull();
    expect(state.isAuthenticated).toBe(false);
  });

  it('merges onboarding data correctly', () => {
    useUserStore.getState().setOnboardingData({ name: 'John' });
    useUserStore.getState().setOnboardingData({ identity: 'observant' });

    const state = useUserStore.getState();
    expect(state.onboardingData).toEqual({
      name: 'John',
      identity: 'observant',
    });
  });

  it('does not persist sensitive user data', async () => {
    useUserStore.getState().setUser({
      id: 'user-123',
      email: 'test@example.com',
      name: 'Test User',
      createdAt: new Date(),
    });

    await new Promise((resolve) => setTimeout(resolve, 100));

    // Check what was persisted
    const calls = (AsyncStorage.setItem as jest.Mock).mock.calls;
    if (calls.length > 0) {
      const lastCall = calls[calls.length - 1];
      const savedData = JSON.parse(lastCall[1]);
      // User and isAuthenticated should NOT be persisted
      expect(savedData.state.user).toBeUndefined();
      expect(savedData.state.isAuthenticated).toBeUndefined();
    }
  });
});

describe('userStore actions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useUserStore.setState({
      user: null,
      isAuthenticated: false,
      onboardingData: {},
      onboardingStep: 0,
      hasCompletedOnboarding: false,
    });
  });

  it('setUser updates user and isAuthenticated', () => {
    const user = {
      id: 'user-123',
      email: 'test@example.com',
      name: 'Test User',
      createdAt: new Date(),
    };

    useUserStore.getState().setUser(user);

    const state = useUserStore.getState();
    expect(state.user).toEqual(user);
    expect(state.isAuthenticated).toBe(true);
  });

  it('setUser with null clears authentication', () => {
    useUserStore.getState().setUser({
      id: 'user-123',
      email: 'test@example.com',
      name: 'Test',
      createdAt: new Date(),
    });
    useUserStore.getState().setUser(null);

    const state = useUserStore.getState();
    expect(state.user).toBeNull();
    expect(state.isAuthenticated).toBe(false);
  });

  it('setOnboardingStep updates step number', () => {
    useUserStore.getState().setOnboardingStep(5);

    expect(useUserStore.getState().onboardingStep).toBe(5);
  });

  it('completeOnboarding sets hasCompletedOnboarding and step to 11', () => {
    useUserStore.getState().completeOnboarding();

    const state = useUserStore.getState();
    expect(state.hasCompletedOnboarding).toBe(true);
    expect(state.onboardingStep).toBe(11);
  });
});
