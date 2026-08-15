/**
 * App State Machine Tests
 *
 * Tests for the core state machine that manages app navigation.
 * Following TDD: these tests are written FIRST, before implementation.
 */

import {
  AppState,
  AppStateContext,
  computeAppState,
  getTargetRoute,
  isRouteAllowed,
  ONBOARDING_STEP_ROUTES,
  TOTAL_ONBOARDING_STEPS,
} from '@/lib/appState';

describe('computeAppState', () => {
  it('returns LOADING when isLoading is true', () => {
    const context: AppStateContext = {
      isLoading: true,
      session: null,
      profile: null,
      hasActiveSubscription: false,
    };
    expect(computeAppState(context)).toBe('LOADING');
  });

  it('returns UNAUTHENTICATED when no session', () => {
    const context: AppStateContext = {
      isLoading: false,
      session: null,
      profile: null,
      hasActiveSubscription: false,
    };
    expect(computeAppState(context)).toBe('UNAUTHENTICATED');
  });

  it('returns ONBOARDING when session exists but onboarding not completed', () => {
    const context: AppStateContext = {
      isLoading: false,
      session: { user: { id: 'user-123', email: 'test@example.com' } } as any,
      profile: { onboarding_completed: false, onboarding_step: 3 } as any,
      hasActiveSubscription: false,
    };
    expect(computeAppState(context)).toBe('ONBOARDING');
  });

  it('returns ONBOARDING when session exists but no profile', () => {
    const context: AppStateContext = {
      isLoading: false,
      session: { user: { id: 'user-123', email: 'test@example.com' } } as any,
      profile: null,
      hasActiveSubscription: false,
    };
    expect(computeAppState(context)).toBe('ONBOARDING');
  });

  it('returns NEEDS_SUBSCRIPTION when onboarded but no subscription', () => {
    const context: AppStateContext = {
      isLoading: false,
      session: { user: { id: 'user-123', email: 'test@example.com' } } as any,
      profile: { onboarding_completed: true, onboarding_step: 11 } as any,
      hasActiveSubscription: false,
    };
    expect(computeAppState(context)).toBe('NEEDS_SUBSCRIPTION');
  });

  it('returns NEEDS_SUBSCRIPTION when onboarding_completed is false but step > 10', () => {
    const context: AppStateContext = {
      isLoading: false,
      session: { user: { id: 'user-123', email: 'test@example.com' } } as any,
      profile: { onboarding_completed: false, onboarding_step: 11 } as any,
      hasActiveSubscription: false,
    };
    expect(computeAppState(context)).toBe('NEEDS_SUBSCRIPTION');
  });

  it('returns AUTHENTICATED when fully set up', () => {
    const context: AppStateContext = {
      isLoading: false,
      session: { user: { id: 'user-123', email: 'test@example.com' } } as any,
      profile: { onboarding_completed: true, onboarding_step: 11 } as any,
      hasActiveSubscription: true,
    };
    expect(computeAppState(context)).toBe('AUTHENTICATED');
  });
});

describe('getTargetRoute', () => {
  it('returns null for LOADING state', () => {
    expect(getTargetRoute('LOADING')).toBeNull();
  });

  it('returns / for UNAUTHENTICATED', () => {
    expect(getTargetRoute('UNAUTHENTICATED')).toBe('/');
  });

  it('returns correct onboarding step route based on onboardingStep', () => {
    // Step 1 = name
    expect(getTargetRoute('ONBOARDING', { onboardingStep: 1 })).toBe('/(onboarding)/name');
    // Step 2 = identity
    expect(getTargetRoute('ONBOARDING', { onboardingStep: 2 })).toBe('/(onboarding)/identity');
    // Step 5 = challenges
    expect(getTargetRoute('ONBOARDING', { onboardingStep: 5 })).toBe('/(onboarding)/challenges');
  });

  it('returns first onboarding step when onboardingStep is 0 or undefined', () => {
    expect(getTargetRoute('ONBOARDING', { onboardingStep: 0 })).toBe('/(onboarding)/name');
    expect(getTargetRoute('ONBOARDING', {})).toBe('/(onboarding)/name');
    expect(getTargetRoute('ONBOARDING')).toBe('/(onboarding)/name');
  });

  it('returns /(paywall) for NEEDS_SUBSCRIPTION', () => {
    expect(getTargetRoute('NEEDS_SUBSCRIPTION')).toBe('/(paywall)');
  });

  it('returns /(main) for AUTHENTICATED', () => {
    expect(getTargetRoute('AUTHENTICATED')).toBe('/(main)');
  });
});

describe('isRouteAllowed', () => {
  describe('UNAUTHENTICATED state', () => {
    it('allows welcome screen', () => {
      expect(isRouteAllowed('UNAUTHENTICATED', '/')).toBe(true);
    });

    it('allows onboarding routes', () => {
      expect(isRouteAllowed('UNAUTHENTICATED', '/(onboarding)/name')).toBe(true);
      expect(isRouteAllowed('UNAUTHENTICATED', '/(onboarding)/identity')).toBe(true);
    });

    it('allows login', () => {
      expect(isRouteAllowed('UNAUTHENTICATED', '/(auth)/login')).toBe(true);
    });

    it('allows signup (user completes onboarding locally before creating account)', () => {
      expect(isRouteAllowed('UNAUTHENTICATED', '/(auth)/signup')).toBe(true);
    });

    it('does NOT allow main app routes', () => {
      expect(isRouteAllowed('UNAUTHENTICATED', '/(main)')).toBe(false);
      expect(isRouteAllowed('UNAUTHENTICATED', '/(main)/home')).toBe(false);
    });

    it('does NOT allow paywall', () => {
      expect(isRouteAllowed('UNAUTHENTICATED', '/(paywall)')).toBe(false);
    });
  });

  describe('ONBOARDING state', () => {
    it('allows onboarding routes', () => {
      expect(isRouteAllowed('ONBOARDING', '/(onboarding)/name')).toBe(true);
      expect(isRouteAllowed('ONBOARDING', '/(onboarding)/voice')).toBe(true);
    });

    it('does NOT allow sharing routes (sharing is post-auth only)', () => {
      expect(isRouteAllowed('ONBOARDING', '/(sharing)')).toBe(false);
    });

    it('allows signup (after completing onboarding steps)', () => {
      expect(isRouteAllowed('ONBOARDING', '/(auth)/signup')).toBe(true);
    });

    it('does NOT allow login (already has session)', () => {
      expect(isRouteAllowed('ONBOARDING', '/(auth)/login')).toBe(false);
    });

    it('does NOT allow main app routes', () => {
      expect(isRouteAllowed('ONBOARDING', '/(main)')).toBe(false);
      expect(isRouteAllowed('ONBOARDING', '/(main)/home')).toBe(false);
    });

    it('does NOT allow welcome screen (has session)', () => {
      expect(isRouteAllowed('ONBOARDING', '/')).toBe(false);
    });
  });

  describe('NEEDS_SUBSCRIPTION state', () => {
    it('allows paywall', () => {
      expect(isRouteAllowed('NEEDS_SUBSCRIPTION', '/(paywall)')).toBe(true);
    });

    it('does NOT allow main app routes', () => {
      expect(isRouteAllowed('NEEDS_SUBSCRIPTION', '/(main)')).toBe(false);
      expect(isRouteAllowed('NEEDS_SUBSCRIPTION', '/(main)/home')).toBe(false);
    });

    it('does NOT allow auth routes (already authenticated)', () => {
      expect(isRouteAllowed('NEEDS_SUBSCRIPTION', '/(auth)/login')).toBe(false);
      expect(isRouteAllowed('NEEDS_SUBSCRIPTION', '/(auth)/signup')).toBe(false);
    });

    it('does NOT allow onboarding (already completed)', () => {
      expect(isRouteAllowed('NEEDS_SUBSCRIPTION', '/(onboarding)/name')).toBe(false);
    });

    it('does NOT allow welcome screen', () => {
      expect(isRouteAllowed('NEEDS_SUBSCRIPTION', '/')).toBe(false);
    });
  });

  describe('AUTHENTICATED state', () => {
    it('allows main app routes', () => {
      expect(isRouteAllowed('AUTHENTICATED', '/(main)')).toBe(true);
      expect(isRouteAllowed('AUTHENTICATED', '/(main)/home')).toBe(true);
    });

    it('allows screen routes', () => {
      expect(isRouteAllowed('AUTHENTICATED', '/(screens)/settings')).toBe(true);
      expect(isRouteAllowed('AUTHENTICATED', '/(screens)/help')).toBe(true);
    });

    it('allows sharing routes', () => {
      expect(isRouteAllowed('AUTHENTICATED', '/(sharing)')).toBe(true);
    });

    it('does NOT allow auth routes', () => {
      expect(isRouteAllowed('AUTHENTICATED', '/(auth)/login')).toBe(false);
      expect(isRouteAllowed('AUTHENTICATED', '/(auth)/signup')).toBe(false);
    });

    it('does NOT allow onboarding routes', () => {
      expect(isRouteAllowed('AUTHENTICATED', '/(onboarding)/name')).toBe(false);
      expect(isRouteAllowed('AUTHENTICATED', '/(onboarding)/identity')).toBe(false);
    });

    it('does NOT allow welcome screen', () => {
      expect(isRouteAllowed('AUTHENTICATED', '/')).toBe(false);
    });

    it('does NOT allow paywall (has subscription)', () => {
      expect(isRouteAllowed('AUTHENTICATED', '/(paywall)')).toBe(false);
    });
  });

  describe('LOADING state', () => {
    it('allows all routes (no redirection during loading)', () => {
      expect(isRouteAllowed('LOADING', '/')).toBe(true);
      expect(isRouteAllowed('LOADING', '/(main)')).toBe(true);
      expect(isRouteAllowed('LOADING', '/(auth)/login')).toBe(true);
    });
  });
});

describe('ONBOARDING_STEP_ROUTES', () => {
  it('has route for each step from 1 to TOTAL_ONBOARDING_STEPS', () => {
    for (let step = 1; step <= TOTAL_ONBOARDING_STEPS; step++) {
      expect(ONBOARDING_STEP_ROUTES[step]).toBeDefined();
      expect(typeof ONBOARDING_STEP_ROUTES[step]).toBe('string');
    }
  });

  it('has correct route for step 1 (name)', () => {
    expect(ONBOARDING_STEP_ROUTES[1]).toBe('/(onboarding)/name');
  });

  it('has correct route for final step (sharing)', () => {
    expect(ONBOARDING_STEP_ROUTES[9]).toBe('/(sharing)');
  });
});

describe('TOTAL_ONBOARDING_STEPS', () => {
  it('equals 9', () => {
    expect(TOTAL_ONBOARDING_STEPS).toBe(9);
  });
});
