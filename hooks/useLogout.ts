import { useCallback, useState } from "react";
import { router, type Href } from "expo-router";
import { useAuthContext } from "@/components/providers/AuthProvider";

export interface LogoutOptions {
  /**
   * Override the post-logout destination. By default no explicit
   * navigation happens — `AppStateProvider` reacts to the auth-state
   * flip and redirects to the right screen (typically `/(onboarding)/journey`).
   * Pass this only when you need a different target than the reactive
   * default (rare).
   */
  redirectTo?: Href;
  /**
   * Kept for call-site compatibility. Logout should not call dismissAll()
   * because Expo Router maps it to POP_TO_TOP, which warns when the current
   * navigator has no screen beneath it after auth teardown.
   */
  clearHistory?: boolean;
}

export function useLogout() {
  const { signOut } = useAuthContext();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const logout = useCallback(async (options?: LogoutOptions) => {
    setIsLoggingOut(true);

    try {
      await signOut();
      // No explicit router.replace here. The previous version called
      // router.replace("/(onboarding)/journey") AFTER signOut, but
      // AppStateProvider also redirects reactively when auth-state
      // transitions to UNAUTHENTICATED — both pointed at the same route
      // and fired in quick succession, producing a visible double
      // navigation on the journey screen. Trust AppStateProvider for the
      // common case.
      if (options?.redirectTo) {
        router.replace(options.redirectTo);
      }
    } catch (error) {
      // On signOut failure: still let AppStateProvider drive the
      // redirect from whatever state it sees — but if the caller asked
      // for a specific override, honor it as a safety net.
      if (options?.redirectTo) {
        router.replace(options.redirectTo);
      }
      throw error;
    } finally {
      setIsLoggingOut(false);
    }
  }, [signOut]);

  return {
    logout,
    isLoggingOut,
  };
}
