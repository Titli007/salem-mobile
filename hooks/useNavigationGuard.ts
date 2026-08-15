import { useRef, useCallback } from 'react';
import { useFocusEffect } from 'expo-router';

/**
 * Hook to prevent duplicate navigation calls in onboarding screens
 * Returns a function that can be used to wrap navigation handlers
 */
export function useNavigationGuard() {
  const hasNavigatedRef = useRef(false);

  // Reset the navigation guard when screen comes into focus
  useFocusEffect(
    useCallback(() => {
      hasNavigatedRef.current = false;
    }, [])
  );

  /**
   * Wraps a navigation function to prevent duplicate calls
   * @param navigationFn - The navigation function to protect
   * @returns A protected function that will only execute once until screen refocuses
   */
  const protectNavigation = useCallback(<T extends any[]>(
    navigationFn: (...args: T) => void
  ) => {
    return (...args: T) => {
      if (hasNavigatedRef.current) return;
      hasNavigatedRef.current = true;
      navigationFn(...args);
    };
  }, []);

  /**
   * Manual reset function if needed
   */
  const resetGuard = useCallback(() => {
    hasNavigatedRef.current = false;
  }, []);

  return {
    protectNavigation,
    resetGuard,
    hasNavigated: hasNavigatedRef.current
  };
}
