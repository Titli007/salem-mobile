import { useCallback, useRef } from 'react';

/**
 * Creates a debounced version of a function that can only be called once within a delay period
 * @param func - The function to debounce
 * @param delay - The delay in milliseconds (default: 300ms)
 * @returns A debounced function
 */
export function useDebounce<T extends (...args: any[]) => any>(
  func: T,
  delay: number = 300
): T {
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  return useCallback((...args: Parameters<T>) => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    timeoutRef.current = setTimeout(() => {
      func(...args);
    }, delay);
  }, [func, delay]) as T;
}

/**
 * Creates a throttled version of a function that can only be called once within a delay period
 * @param func - The function to throttle
 * @param delay - The delay in milliseconds (default: 500ms)
 * @returns A throttled function
 */
export function useThrottle<T extends (...args: any[]) => any>(
  func: T,
  delay: number = 500
): T {
  const lastCallRef = useRef<number>(0);

  return useCallback((...args: Parameters<T>) => {
    const now = Date.now();
    if (now - lastCallRef.current >= delay) {
      lastCallRef.current = now;
      func(...args);
    }
  }, [func, delay]) as T;
}
