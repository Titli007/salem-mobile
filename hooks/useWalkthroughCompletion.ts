import { useCallback, useMemo } from "react";

import { useWalkthroughState } from "./useWalkthroughState";
import type {
  WalkthroughState,
  WalkthroughTab,
} from "@/services/walkthroughService";

interface UseWalkthroughCompletionResult {
  completionState: WalkthroughState;
  updatedAt: string | null;
  isCompleted: boolean;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  complete: () => Promise<void>;
  upsertState: (next: WalkthroughState) => Promise<void>;
}

export function useWalkthroughCompletion(
  tab: WalkthroughTab,
): UseWalkthroughCompletionResult {
  const {
    state,
    updatedAt,
    isLoading,
    error,
    refresh,
    upsertState,
  } = useWalkthroughState(tab);

  const completionState = useMemo<WalkthroughState>(() => ({ ...state }), [state]);
  const isCompleted = Boolean(
    (completionState as { completed?: boolean }).completed,
  );

  const complete = useCallback(async () => {
    await upsertState({
      ...completionState,
      completed: true,
    });
  }, [completionState, upsertState]);

  return {
    completionState,
    updatedAt,
    isCompleted,
    isLoading,
    error,
    refresh,
    complete,
    upsertState,
  };
}
