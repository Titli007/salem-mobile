import { useCallback, useEffect, useState } from "react";

import { walkthroughService } from "@/services/walkthroughService";
import type { WalkthroughState, WalkthroughTab } from "@/services/walkthroughService";

interface UseWalkthroughStateResult {
  state: WalkthroughState;
  updatedAt: string | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  upsertState: (next: WalkthroughState) => Promise<void>;
}

export function useWalkthroughState(tab: WalkthroughTab): UseWalkthroughStateResult {
  const [state, setState] = useState<WalkthroughState>({});
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const item = await walkthroughService.get(tab);
      setState(item?.state ?? {});
      setUpdatedAt(item?.updated_at ?? null);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [tab]);

  const upsertState = useCallback(
    async (next: WalkthroughState) => {
      setError(null);

      try {
        const item = await walkthroughService.upsert(tab, next);
        setState(item.state ?? {});
        setUpdatedAt(item.updated_at ?? null);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        setError(message);
        throw e;
      }
    },
    [tab],
  );

  useEffect(() => {
    refresh();
  }, [refresh]);

  return {
    state,
    updatedAt,
    isLoading,
    error,
    refresh,
    upsertState,
  };
}
