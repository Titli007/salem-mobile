import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type AttributionSyncReason = "identify" | "purchase" | "restore";

export interface AppsFlyerAttributionPayload {
  campaign?: string | null;
  mediaSource?: string | null;
  channel?: string | null;
  affiliateSlug?: string | null;
  affiliateCampaign?: string | null;
  appsFlyerId?: string | null;
  storedAt: string;
  syncedToRevenueCat: boolean;
  syncedAt?: string | null;
  lastSyncReason?: AttributionSyncReason | null;
}

interface AttributionState {
  appsFlyerAttribution: AppsFlyerAttributionPayload | null;
  setAppsFlyerAttribution: (payload: Partial<AppsFlyerAttributionPayload>) => void;
  markAttributionSynced: (reason: AttributionSyncReason) => void;
  clearAttribution: () => void;
}

export const useAttributionStore = create<AttributionState>()(
  persist(
    (set) => ({
      appsFlyerAttribution: null,

      setAppsFlyerAttribution: (payload) =>
        set(() => ({
          appsFlyerAttribution: {
            campaign: payload.campaign ?? null,
            mediaSource: payload.mediaSource ?? null,
            channel: payload.channel ?? null,
            affiliateSlug: payload.affiliateSlug ?? null,
            affiliateCampaign: payload.affiliateCampaign ?? null,
            appsFlyerId: payload.appsFlyerId ?? null,
            storedAt: new Date().toISOString(),
            syncedToRevenueCat: false,
            syncedAt: null,
            lastSyncReason: null,
          },
        })),

      markAttributionSynced: (reason) =>
        set((state) => {
          if (!state.appsFlyerAttribution) {
            return state;
          }

          return {
            appsFlyerAttribution: {
              ...state.appsFlyerAttribution,
              syncedToRevenueCat: true,
              syncedAt: new Date().toISOString(),
              lastSyncReason: reason,
            },
          };
        }),

      clearAttribution: () => set({ appsFlyerAttribution: null }),
    }),
    {
      name: "neshama-attribution-store",
      storage: createJSONStorage(() => AsyncStorage),
    }
  )
);
