/**
 * AppStateProvider Tests
 *
 * Tests for the unified app state provider that manages routing.
 * Following TDD: these tests are written FIRST, before implementation.
 */

import React from 'react';
import { render, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';

// Mock expo-router
const mockReplace = jest.fn();
const mockSegments: string[] = [];
jest.mock('expo-router', () => ({
  useRouter: () => ({
    replace: mockReplace,
    push: jest.fn(),
  }),
  useSegments: () => mockSegments,
  useRootNavigationState: () => ({ key: 'test-key' }),
  usePathname: () => '/',
}));

// Mock supabase

// Mock BootSplash native module
jest.mock('react-native-bootsplash', () => ({
  hide: jest.fn().mockResolvedValue(null),
}));

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: jest.fn().mockResolvedValue({ data: { session: null }, error: null }),
      onAuthStateChange: jest.fn(() => ({
        data: { subscription: { unsubscribe: jest.fn() } },
      })),
    },
    from: jest.fn(() => ({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({ data: null, error: null }),
    })),
  },
}));

// Mock hooks
const mockUseAuth = {
  isAuthenticated: false,
  isLoading: false,
  user: null,
  session: null,
};

// Mock AuthProvider context (used directly by AppStateProvider)
// Returns dynamic values from the test-local `mockUseAuth` object so individual tests
// can manipulate authentication state.
jest.mock('@/components/providers/AuthProvider', () => ({
  useAuthContext: () => ({
    isLoading: mockUseAuth.isLoading,
    session: mockUseAuth.session,
    user: mockUseAuth.user,
  }),
}));

const mockUseSubscription = {
  hasActiveSubscription: false,
  isLoading: false,
};

const mockUserStore = {
  hasCompletedOnboarding: false,
  onboardingStep: 0,
};

jest.mock('@/hooks/useAuth', () => ({
  useAuth: () => mockUseAuth,
}));

jest.mock('@/hooks/useSubscription', () => ({
  useSubscription: () => mockUseSubscription,
}));

jest.mock('@/stores/userStore', () => ({
  useUserStore: () => mockUserStore,
  useHasHydrated: () => true, // Always hydrated in tests
}));

import { AppStateProvider } from '@/components/providers/AppStateProvider';

describe('AppStateProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockReplace.mockClear();
    mockSegments.length = 0;
    // Reset mock values
    mockUseAuth.isAuthenticated = false;
    mockUseAuth.isLoading = false;
    mockUseAuth.user = null;
    mockUseAuth.session = null;
    mockUseSubscription.hasActiveSubscription = false;
    mockUseSubscription.isLoading = false;
    mockUserStore.hasCompletedOnboarding = false;
    mockUserStore.onboardingStep = 0;
  });

  it('renders children', () => {
    const { getByText } = render(
      <AppStateProvider>
        <Text>Child Content</Text>
      </AppStateProvider>
    );

    expect(getByText('Child Content')).toBeTruthy();
  });

  describe('UNAUTHENTICATED state', () => {
    it('does not redirect when on welcome screen', async () => {
      // User is on welcome screen (/)
      mockSegments.push('index');

      render(
        <AppStateProvider>
          <Text>Welcome</Text>
        </AppStateProvider>
      );

      await waitFor(() => {
        expect(mockReplace).not.toHaveBeenCalled();
      });
    });

    it('redirects to welcome when unauthenticated user accesses /(main)', async () => {
      mockSegments.push('(main)');

      render(
        <AppStateProvider>
          <Text>Main</Text>
        </AppStateProvider>
      );

      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledWith('/');
      });
    });
  });

  describe('ONBOARDING state', () => {
    beforeEach(() => {
      // User is authenticated but hasn't completed onboarding
      mockUseAuth.isAuthenticated = true;
      mockUseAuth.session = { user: { id: 'user-123' } } as any;
      mockUserStore.hasCompletedOnboarding = false;
      mockUserStore.onboardingStep = 3;
    });

    it('redirects to correct onboarding step when on wrong step', async () => {
      // User is on step 1 but should be on step 3
      mockSegments.push('(onboarding)', 'name');

      render(
        <AppStateProvider>
          <Text>Onboarding</Text>
        </AppStateProvider>
      );

      await waitFor(() => {
        // Should redirect to step 3 (needs)
        expect(mockReplace).toHaveBeenCalledWith('/(onboarding)/needs');
      });
    });

    it('does not redirect when on correct onboarding step', async () => {
      mockUserStore.onboardingStep = 1;
      mockSegments.push('(onboarding)', 'name');

      render(
        <AppStateProvider>
          <Text>Onboarding</Text>
        </AppStateProvider>
      );

      await waitFor(() => {
        expect(mockReplace).not.toHaveBeenCalled();
      });
    });

    it('blocks access to /(main)', async () => {
      mockSegments.push('(main)');

      render(
        <AppStateProvider>
          <Text>Main</Text>
        </AppStateProvider>
      );

      await waitFor(() => {
        // Should redirect to onboarding step
        expect(mockReplace).toHaveBeenCalledWith('/(onboarding)/needs');
      });
    });
  });

  describe('NEEDS_SUBSCRIPTION state', () => {
    beforeEach(() => {
      // User is authenticated and onboarded, but no subscription
      mockUseAuth.isAuthenticated = true;
      mockUseAuth.session = { user: { id: 'user-123' } } as any;
      mockUserStore.hasCompletedOnboarding = true;
      mockUserStore.onboardingStep = 11;
      mockUseSubscription.hasActiveSubscription = false;
    });

    it('redirects to paywall when trying to access /(main)', async () => {
      mockSegments.push('(main)');

      render(
        <AppStateProvider>
          <Text>Main</Text>
        </AppStateProvider>
      );

      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledWith('/(paywall)');
      });
    });

    it('does not redirect when on paywall', async () => {
      mockSegments.push('(paywall)');

      render(
        <AppStateProvider>
          <Text>Paywall</Text>
        </AppStateProvider>
      );

      await waitFor(() => {
        expect(mockReplace).not.toHaveBeenCalled();
      });
    });

    it('skips redirect when post-auth finalDestination is set (auth callback case)', async () => {
      // Simulate landing at auth callback route (e.g. OAuth redirect)
      mockSegments.length = 0;
      mockSegments.push('(auth)', 'callback');

      // Post-auth flow has set final destination (about to navigate)
      (mockUserStore as any).finalDestination = '/(paywall)';

      render(
        <AppStateProvider>
          <Text>Auth Callback</Text>
        </AppStateProvider>
      );

      await waitFor(() => {
        // Should NOT call replace because post-auth finalDestination exists
        expect(mockReplace).not.toHaveBeenCalled();
      });

      // Cleanup
      (mockUserStore as any).finalDestination = null;
    });

    it('skips early redirect when post-auth finalDestination is set', async () => {
      // Simulate landing at welcome ("/") when subscription is missing
      mockSegments.length = 0; // welcome
      // Post-auth flow has already set a final destination (navigation in progress)
      (mockUserStore as any).finalDestination = '/(paywall)/welcome';

      render(
        <AppStateProvider>
          <Text>Welcome</Text>
        </AppStateProvider>
      );

      await waitFor(() => {
        // Should NOT call replace because post-auth finalDestination exists
        expect(mockReplace).not.toHaveBeenCalled();
      });

      // Clean up
      (mockUserStore as any).finalDestination = null;
    });

    it('blocks access to auth screens', async () => {
      mockSegments.push('(auth)', 'login');

      render(
        <AppStateProvider>
          <Text>Login</Text>
        </AppStateProvider>
      );

      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledWith('/(paywall)');
      });
    });
  });

  describe('AUTHENTICATED state', () => {
    beforeEach(() => {
      // User is fully authenticated with subscription
      mockUseAuth.isAuthenticated = true;
      mockUseAuth.session = { user: { id: 'user-123' } } as any;
      mockUserStore.hasCompletedOnboarding = true;
      mockUserStore.onboardingStep = 11;
      mockUseSubscription.hasActiveSubscription = true;
    });

    it('does not redirect when on /(main)', async () => {
      mockSegments.push('(main)');

      render(
        <AppStateProvider>
          <Text>Main</Text>
        </AppStateProvider>
      );

      await waitFor(() => {
        expect(mockReplace).not.toHaveBeenCalled();
      });
    });

    it('redirects away from /(auth)/login to /(main)', async () => {
      mockSegments.push('(auth)', 'login');

      render(
        <AppStateProvider>
          <Text>Login</Text>
        </AppStateProvider>
      );

      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledWith('/(main)');
      });
    });

    it('redirects away from /(onboarding) to /(main)', async () => {
      mockSegments.push('(onboarding)', 'name');

      render(
        <AppStateProvider>
          <Text>Onboarding</Text>
        </AppStateProvider>
      );

      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledWith('/(main)');
      });
    });

    it('redirects away from welcome screen to /(main)', async () => {
      mockSegments.length = 0; // Empty segments = welcome

      render(
        <AppStateProvider>
          <Text>Welcome</Text>
        </AppStateProvider>
      );

      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledWith('/(main)');
      });
    });

    it('redirects away from /(paywall) to /(main)', async () => {
      mockSegments.push('(paywall)');

      render(
        <AppStateProvider>
          <Text>Paywall</Text>
        </AppStateProvider>
      );

      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledWith('/(main)');
      });
    });
  });

  describe('LOADING state', () => {
    it('does not redirect during loading', async () => {
      mockUseAuth.isLoading = true;
      mockSegments.push('(main)');

      render(
        <AppStateProvider>
          <Text>Main</Text>
        </AppStateProvider>
      );

      await waitFor(() => {
        expect(mockReplace).not.toHaveBeenCalled();
      });
    });
  });
});
