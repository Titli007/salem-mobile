/**
 * Subscription Store Tests
 *
 * Tests for subscription store with persistence.
 * TDD: These tests verify that customerInfo is persisted to AsyncStorage.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSubscriptionStore } from "@/stores/subscriptionStore";
import type { CustomerInfo } from "@/types";

// Mock AsyncStorage
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
  removeItem: jest.fn(() => Promise.resolve()),
  clear: jest.fn(() => Promise.resolve()),
  getAllKeys: jest.fn(() => Promise.resolve([])),
  multiGet: jest.fn(() => Promise.resolve([])),
  multiSet: jest.fn(() => Promise.resolve()),
  multiRemove: jest.fn(() => Promise.resolve()),
}));

// Mock subscriptionService
jest.mock("@/services/subscriptionService", () => ({
  subscriptionService: {
    getCustomerInfo: jest.fn(),
    getOfferings: jest.fn(),
    purchasePackage: jest.fn(),
    restorePurchases: jest.fn(),
    syncWithSupabase: jest.fn(),
  },
}));

// Mock customer info for testing
const mockCustomerInfo: CustomerInfo = {
  originalAppUserId: "user-123",
  entitlements: {
    active: {
      pro: {
        productIdentifier: "neshama_monthly",
        expirationDate: "2025-03-01T00:00:00Z",
        willRenew: true,
        isActive: true,
        isSandbox: true,
        latestPurchaseDate: "2025-01-01T00:00:00Z",
        originalPurchaseDate: "2025-01-01T00:00:00Z",
        periodType: "normal",
        identifier: "pro",
        store: "APP_STORE",
        billingIssueDetectedAt: null,
        unsubscribeDetectedAt: null,
        ownershipType: "PURCHASED",
      },
    },
    all: {
      pro: {
        productIdentifier: "neshama_monthly",
        expirationDate: "2025-03-01T00:00:00Z",
        willRenew: true,
        isActive: true,
        isSandbox: true,
        latestPurchaseDate: "2025-01-01T00:00:00Z",
        originalPurchaseDate: "2025-01-01T00:00:00Z",
        periodType: "normal",
        identifier: "pro",
        store: "APP_STORE",
        billingIssueDetectedAt: null,
        unsubscribeDetectedAt: null,
        ownershipType: "PURCHASED",
      },
    },
  },
  activeSubscriptions: ["neshama_monthly"],
  allPurchasedProductIdentifiers: ["neshama_monthly"],
  latestExpirationDate: "2025-03-01T00:00:00Z",
  firstSeen: "2025-01-01T00:00:00Z",
  managementURL: null,
  nonSubscriptionTransactions: [],
  originalApplicationVersion: null,
  originalPurchaseDate: null,
  requestDate: "2025-01-20T00:00:00Z",
};

describe("subscriptionStore with persistence", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Reset the store state
    useSubscriptionStore.setState({
      offerings: null,
      customerInfo: null,
      isLoading: false,
      error: null,
    });
  });

  it("persists customerInfo to AsyncStorage", async () => {
    // Set customer info
    useSubscriptionStore.getState().setCustomerInfo(mockCustomerInfo);

    // Wait for persistence to complete
    await new Promise((resolve) => setTimeout(resolve, 100));

    // Verify setItem was called with the correct key
    expect(AsyncStorage.setItem).toHaveBeenCalled();
    const calls = (AsyncStorage.setItem as jest.Mock).mock.calls;
    const lastCall = calls[calls.length - 1];
    expect(lastCall[0]).toBe("neshama-subscription-store");

    // Verify customerInfo was persisted
    const savedData = JSON.parse(lastCall[1]);
    expect(savedData.state.customerInfo).toBeTruthy();
    expect(savedData.state.customerInfo.originalAppUserId).toBe("user-123");
  });

  it("does NOT persist isLoading state", async () => {
    // Set loading state
    useSubscriptionStore.setState({ isLoading: true });

    // Wait for persistence
    await new Promise((resolve) => setTimeout(resolve, 100));

    // Check if setItem was called
    if ((AsyncStorage.setItem as jest.Mock).mock.calls.length > 0) {
      const calls = (AsyncStorage.setItem as jest.Mock).mock.calls;
      const lastCall = calls[calls.length - 1];
      const savedData = JSON.parse(lastCall[1]);

      // isLoading should NOT be in persisted state
      expect(savedData.state.isLoading).toBeUndefined();
    }
  });

  it("does NOT persist error state", async () => {
    // Set error state
    useSubscriptionStore.setState({ error: "Test error" });

    // Wait for persistence
    await new Promise((resolve) => setTimeout(resolve, 100));

    // Check if setItem was called
    if ((AsyncStorage.setItem as jest.Mock).mock.calls.length > 0) {
      const calls = (AsyncStorage.setItem as jest.Mock).mock.calls;
      const lastCall = calls[calls.length - 1];
      const savedData = JSON.parse(lastCall[1]);

      // error should NOT be in persisted state
      expect(savedData.state.error).toBeUndefined();
    }
  });

  it("clears customerInfo on reset()", () => {
    // Set customer info first
    useSubscriptionStore.getState().setCustomerInfo(mockCustomerInfo);
    expect(useSubscriptionStore.getState().customerInfo).toBeTruthy();

    // Reset
    useSubscriptionStore.getState().reset();

    // Verify cleared
    expect(useSubscriptionStore.getState().customerInfo).toBeNull();
  });
});

describe("subscriptionStore selectors", () => {
  beforeEach(() => {
    useSubscriptionStore.setState({
      offerings: null,
      customerInfo: null,
      isLoading: false,
      error: null,
    });
  });

  it("hasActiveSubscription returns false when customerInfo is null", () => {
    const state = useSubscriptionStore.getState();
    const { selectHasActiveSubscription } = require("@/stores/subscriptionStore");
    expect(selectHasActiveSubscription(state)).toBe(false);
  });

  it("hasActiveSubscription returns true when active entitlements exist", () => {
    useSubscriptionStore.getState().setCustomerInfo(mockCustomerInfo);
    const state = useSubscriptionStore.getState();
    const { selectHasActiveSubscription } = require("@/stores/subscriptionStore");
    expect(selectHasActiveSubscription(state)).toBe(true);
  });
});
