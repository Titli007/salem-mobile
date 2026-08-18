/**
 * App State Machine
 *
 * Pure functions for determining app state and route permissions.
 * This is the single source of truth for navigation logic.
 *
 * State Machine:
 * LOADING → checks session, profile, subscription
 *    │
 *    ├─→ UNAUTHENTICATED (no session)
 *    │      Routes: /, /(onboarding)/*, /(auth)/login
 *    │
 *    ├─→ ONBOARDING (session + onboarding incomplete)
 *    │      Routes: /(onboarding)/*, /(auth)/signup
 *    │
 *    ├─→ NEEDS_SUBSCRIPTION (session + onboarded + no sub)
 *    │      Routes: /(paywall)/*
 *    │
 *    └─→ AUTHENTICATED (session + onboarded + subscription)
 *           Routes: /(main)/*, /(screens)/*, /(sharing)/*, /(paywall)/pricing
 */

import type { Session } from '@supabase/supabase-js';
import type { User } from '@/types/database';
import { router } from 'expo-router';

// App States
export type AppState =
  | 'LOADING'
  | 'UNAUTHENTICATED'
  | 'ONBOARDING'
  | 'NEEDS_SUBSCRIPTION'
  | 'AUTHENTICATED';

// Extended User type with onboarding_step (added via migration)
export interface UserProfile extends Omit<User, 'onboarding_step'> {
  onboarding_step?: number;
}

// Context for computing app state
export interface AppStateContext {
  isLoading: boolean;
  session: Session | null;
  profile: UserProfile | null;
  hasActiveSubscription: boolean;
}

// Options for getTargetRoute
export interface TargetRouteOptions {
  onboardingStep?: number;
  subscriptionStatus?: "active" | "cancelled" | "expired" | "in_trial" | "none";
  hasCompletedFirstShare?: boolean;
}

// Total number of onboarding steps
// 1: name, 2: identity, 3: needs, 4: wisdom
// 5: challenges, 6: inspiration, 7: voice, 8: sharing
// 9: notifications, 10: sharing flow (voice/text)
// Step 11 = complete (marks onboarding_completed = true)
export const TOTAL_ONBOARDING_STEPS = 10;

// Map of onboarding step numbers to routes
export const ONBOARDING_STEP_ROUTES: Record<number, string> = {
  1: '/(onboarding)/name',
  2: '/(onboarding)/identity',
  3: '/(onboarding)/needs',
  4: '/(onboarding)/wisdom',
  5: '/(onboarding)/challenges',
  6: '/(onboarding)/inspiration',
  7: '/(onboarding)/voice',
  8: '/(onboarding)/sharing',
  9: '/(onboarding)/notifications',
  10: '/(sharing)',
};

/**
 * Compute the current app state based on context.
 * This is a pure function with no side effects.
 */
export function computeAppState(context: AppStateContext): AppState {
  const { isLoading, session, profile, hasActiveSubscription } = context;

  // Still loading - don't make any decisions yet
  if (isLoading) {
    return 'LOADING';
  }

  // No session = unauthenticated
  if (!session) {
    return 'UNAUTHENTICATED';
  }

  // Has session but onboarding not complete
  // FIX: Also check if step > TOTAL_ONBOARDING_STEPS (10) to handle transient states where step=11 but flag not yet true
  const isStepComplete = profile?.onboarding_step && profile.onboarding_step > TOTAL_ONBOARDING_STEPS;

  if ((!profile || !profile.onboarding_completed) && !isStepComplete) {
    return 'ONBOARDING';
  }

  // Onboarding complete but no subscription
  if (!hasActiveSubscription) {
    return 'NEEDS_SUBSCRIPTION';
  }

  // Fully authenticated with subscription
  return 'AUTHENTICATED';
}

/**
 * Get the target route for a given app state.
 * Returns null for LOADING (no redirect should happen).
 */
export function getTargetRoute(
  state: AppState,
  options?: TargetRouteOptions
): string | null {
  switch (state) {
    case 'LOADING':
      // No redirect during loading
      return null;

    case 'UNAUTHENTICATED':
      // console.log(router);

      // Go to welcome/journey screen
      return '/(onboarding)/journey';

    case 'ONBOARDING': {
      // Get the current onboarding step (default to 1 if not set)
      const step = options?.onboardingStep || 1;
      // Clamp to valid range
      const validStep = Math.max(1, Math.min(step, TOTAL_ONBOARDING_STEPS));
      return ONBOARDING_STEP_ROUTES[validStep] || ONBOARDING_STEP_ROUTES[1];
    }

    case 'NEEDS_SUBSCRIPTION':
      // Established users who have completed their first share/journey should land on Home.
      // New users who haven't finished their first journey should go to the paywall.
      if (options?.hasCompletedFirstShare) {
        return '/(main)';
      }
      return '/(paywall)';

    case 'AUTHENTICATED':
      if (!options?.hasCompletedFirstShare) {
        return '/(paywall)/welcome';
      }
      return '/(main)';

    default:
      return '/';
  }
}

/**
 * Check if a route is allowed for a given app state.
 * Used to prevent unauthorized navigation.
 */
export function isRouteAllowed(state: AppState, route: string): boolean {
  // During loading, allow all routes (no redirects yet)
  if (state === 'LOADING') {
    return true;
  }

  // Normalize route for comparison
  const normalizedRoute = route.startsWith('/') ? route : `/${route}`;
  const isPublicSparkView =
    normalizedRoute.startsWith('/(screens)/spark/view') ||
    normalizedRoute.startsWith('/spark/view');

  switch (state) {
    case 'UNAUTHENTICATED':
      // Allowed: /(onboarding)/*, /(auth)/login, /(auth)/signup, /(paywall)/*
      // Signup is allowed because user completes onboarding locally before creating account
      // NOT allowed: /, /(main)/*
      if (normalizedRoute.startsWith('/(onboarding)')) return true;
      if (normalizedRoute.startsWith('/(sharing)')) return true;
      if (normalizedRoute.startsWith('/(auth)')) return true;
      if (normalizedRoute.startsWith('/(paywall)')) return true;
      if (isPublicSparkView) return true;
      return false;

    case 'ONBOARDING':
      // Allowed: /(onboarding)/*, /(sharing)/*, /(auth)/*, /(paywall)/*
      // NOT allowed: /(auth)/login, /(main)/*, /, /(sharing)/*
      if (normalizedRoute.startsWith('/(onboarding)')) return true;
      if (normalizedRoute.startsWith('/(sharing)')) return true;
      if (normalizedRoute.startsWith('/(auth)')) return true;
      if (normalizedRoute.startsWith('/(paywall)')) return true;
      if (isPublicSparkView) return true;
      return false;

    case 'NEEDS_SUBSCRIPTION':
      // Allowed: /(main)/*, /(paywall)/*, /(sharing)/*, /(screens)/*
      // We now allow /(main) for users without a subscription.
      // Also allow normalized paths (without group segments) to support notification navigation
      if (
        normalizedRoute.startsWith('/(main)') ||
        normalizedRoute.startsWith('/(paywall)') ||
        normalizedRoute.startsWith('/(sharing)') ||
        normalizedRoute.startsWith('/(screens)') ||
        normalizedRoute.startsWith('/practices') ||
        normalizedRoute.startsWith('/practice') ||
        normalizedRoute.startsWith('/reflection') ||
        normalizedRoute.startsWith('/journal') ||
        normalizedRoute.startsWith('/profile') ||
        normalizedRoute.startsWith('/home') ||
        normalizedRoute.startsWith('/settings') ||
        normalizedRoute.startsWith('/spark') ||
        normalizedRoute.startsWith('/checkin') ||
        normalizedRoute.startsWith('/review')
      ) return true;
      return false;

    case 'AUTHENTICATED':
      // Allowed: /(main)/*, /(screens)/*, /(sharing)/*, full paywall funnel (index + voice + pricing + prep + verifying + welcome)
      // Also allow normalized paths (without group segments) to support notification navigation
      if (
        normalizedRoute.startsWith('/(main)') ||
        normalizedRoute.startsWith('/(screens)') ||
        normalizedRoute.startsWith('/(sharing)') ||
        normalizedRoute.startsWith('/practices') ||
        normalizedRoute.startsWith('/practice') ||
        normalizedRoute.startsWith('/reflection') ||
        normalizedRoute.startsWith('/journal') ||
        normalizedRoute.startsWith('/profile') ||
        normalizedRoute.startsWith('/home') ||
        normalizedRoute.startsWith('/settings') ||
        normalizedRoute.startsWith('/spark') ||
        normalizedRoute.startsWith('/checkin') ||
        normalizedRoute.startsWith('/review')
      ) return true;
      if (normalizedRoute === '/(paywall)') return true;
      if (normalizedRoute === '/(paywall)/voice') return true;
      if (normalizedRoute === '/(paywall)/pricing') return true;
      if (normalizedRoute === '/(paywall)/renew') return true;
      if (normalizedRoute === '/(paywall)/preparation') return true;
      if (normalizedRoute === '/(paywall)/verifying') return true;
      if (normalizedRoute === '/(paywall)/welcome') return true;
      if (normalizedRoute === '/onboarding/notifications') return true;
      return false;

    default:
      return false;
  }
}

/**
 * Get the step number from an onboarding route.
 * Returns 0 if the route is not an onboarding route.
 */
export function getStepFromRoute(route: string): number {
  const normalizedRoute = route.startsWith('/') ? route : `/${route}`;

  for (const [step, stepRoute] of Object.entries(ONBOARDING_STEP_ROUTES)) {
    if (normalizedRoute === stepRoute) {
      return parseInt(step, 10);
    }
  }

  return 0;
}

/**
 * Check if onboarding is complete based on step number.
 */
export function isOnboardingComplete(step: number): boolean {
  return step > TOTAL_ONBOARDING_STEPS;
}
