/**
 * usePathRealtime
 *
 * Subscribes to `paths` table changes for the signed-in user and re-hydrates
 * the local pathStore on each event. Covers the case where the user sits on
 * the home screen while the server transitions the Path (preparing → active,
 * cron-driven day deliveries, completion).
 *
 * RLS on `paths` already filters SELECTs to `auth.uid() = user_id`, so the
 * subscription naturally scopes to this user only.
 */

import { useEffect, useRef } from "react";

import { supabase } from "@/lib/supabase";
import { pathService } from "@/services/pathService";
import type { Path } from "@/types/path";

export function usePathRealtime(
  userId: string | null | undefined,
  setActivePath: (path: Path | null) => void,
  setRecentTerminalPath: (path: Path | null) => void,
): void {
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastFetchAtRef = useRef(0);
  const instanceIdRef = useRef(
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
  );

  useEffect(() => {
    if (!userId) return;

    const DEBOUNCE_MS = 250;

    const runFetch = () => {
      lastFetchAtRef.current = Date.now();
      Promise.all([
        pathService.getActivePath(),
        pathService.getRecentTerminalPath(),
      ])
        .then(([active, terminal]) => {
          setActivePath(active);
          setRecentTerminalPath(terminal);
        })
        .catch((err) => console.warn("[usePathRealtime] refetch failed", err));
    };

    // Leading + trailing debounce: the FIRST event in a quiet window fetches
    // immediately (so a single transition isn't penalised by 250ms of latency),
    // while bursts of events still collapse into one trailing fetch. This stops
    // chained transitions from stacking debounce delays without spamming
    // fetches — at most one leading + one trailing per burst.
    const refetch = () => {
      const now = Date.now();
      const sinceLast = now - lastFetchAtRef.current;

      if (sinceLast >= DEBOUNCE_MS) {
        // Quiet window — fetch on the leading edge right away.
        if (debounceRef.current) {
          clearTimeout(debounceRef.current);
          debounceRef.current = null;
        }
        runFetch();
        return;
      }

      // Within an active burst — (re)schedule a single trailing fetch.
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        debounceRef.current = null;
        runFetch();
      }, DEBOUNCE_MS);
    };

    const topic = `paths-${userId}-${instanceIdRef.current}`;
    const channel = supabase
      .channel(topic)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "paths",
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          console.log(
            "[usePathRealtime] event",
            payload.eventType,
            (payload.new as { id?: string } | undefined)?.id ??
              (payload.old as { id?: string } | undefined)?.id,
          );
          refetch();
        },
      )
      .subscribe((status) => {
        console.log("[usePathRealtime] subscription status:", status, topic);
      });

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      void supabase.removeChannel(channel);
    };
  }, [userId, setActivePath, setRecentTerminalPath]);
}
