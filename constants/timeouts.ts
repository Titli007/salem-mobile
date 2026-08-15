/**
 * App-wide timeout constants
 * Centralize timeout values so they can be overridden and tested consistently.
 */

// Global timeout for the AppStateProvider loading barrier (ms)
export const GLOBAL_LOADING_TIMEOUT_MS = 10000;

// Grace period after navigating from paywall to main to allow subscription update (ms)
export const PAYWALL_GRACE_MS = 10000;

// Delay after reflection generation or daily unlock before sending the "Ready" reminder (minutes)
export const PRACTICE_READY_DELAY_MINS = 7;
