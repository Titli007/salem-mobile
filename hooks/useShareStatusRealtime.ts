/**
 * useShareStatusRealtime
 *
 * Invalidates the lockBoostStatus React Query cache whenever a reflection
 * row changes for the signed-in user. This replaces timer-based polling and
 * keeps the brief status='processing' → status='ready' transition visible
 * without repeatedly invoking the Edge Function in the background.
 *
 * RLS on `reflections` already filters SELECT to `auth.uid() = user_id`,
 * so the subscription naturally scopes to this user.
 */

import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import { LOCK_BOOST_STATUS_KEY } from "@/hooks/useLockBoostStatus";

export function useShareStatusRealtime(
  userId: string | null | undefined,
): void {
  const queryClient = useQueryClient();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const instanceIdRef = useRef(
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
  );

  useEffect(() => {
    if (!userId) return;

    const invalidate = () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      // Coalesce rapid INSERT-then-UPDATE bursts that happen when a
      // share row is first created then status-flipped on the same tick.
      debounceRef.current = setTimeout(() => {
        void queryClient.invalidateQueries({
          queryKey: [...LOCK_BOOST_STATUS_KEY, userId],
        });
      }, 200);
    };

    const topic = `reflections-share-status-${userId}-${instanceIdRef.current}`;
    const channel = supabase
      .channel(topic)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "reflections",
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const status =
            (payload.new as { status?: string } | undefined)?.status ??
            (payload.old as { status?: string } | undefined)?.status;
          console.log(
            "[useShareStatusRealtime] reflection event",
            payload.eventType,
            "status=",
            status,
          );
          invalidate();
        },
      )
      .subscribe((status) => {
        console.log("[useShareStatusRealtime] channel status:", status, topic);
      });

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      void supabase.removeChannel(channel);
    };
  }, [userId, queryClient]);
}
