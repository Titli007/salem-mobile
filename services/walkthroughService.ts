import { supabase } from "@/lib/supabase";

export type WalkthroughTab =
  | "home"
  | "reflection"
  | "reflection_detail"
  | "checkin"
  | "checkin_entry"
  | "practices"
  | "reflections"
  | "journal"
  | "journal_editor";

export type WalkthroughState = Record<string, unknown>;

export interface WalkthroughStateItem {
  tab: WalkthroughTab;
  state: WalkthroughState;
  updated_at: string;
}

export const walkthroughService = {
  async get(tab?: WalkthroughTab): Promise<WalkthroughStateItem | null> {
    if (!tab) return null;

    const { data, error } = await supabase.functions.invoke(
      "user-walkthrough-state",
      {
        body: { op: "get", tab },
      },
    );

    if (error) throw error;
    return (data as { item: WalkthroughStateItem | null })?.item ?? null;
  },

  async getAll(): Promise<WalkthroughStateItem[]> {
    const { data, error } = await supabase.functions.invoke(
      "user-walkthrough-state",
      {
        body: { op: "get" },
      } as any,
    );

    if (error) throw error;
    return (data as { items: WalkthroughStateItem[] })?.items ?? [];
  },

  async upsert(
    tab: WalkthroughTab,
    state: WalkthroughState,
  ): Promise<WalkthroughStateItem> {
    const { data, error } = await supabase.functions.invoke(
      "user-walkthrough-state",
      {
        body: { op: "upsert", tab, state },
      },
    );

    if (error) throw error;
    const item = (data as { item: WalkthroughStateItem })?.item;
    if (!item) throw new Error("Invalid response from user-walkthrough-state");
    return item;
  },
};
