import { Purchases, waitForInitialization } from "@/lib/revenuecat";
import { useAttributionStore, type AttributionSyncReason } from "@/stores/attributionStore";

function buildAttributePayload() {
  const attribution = useAttributionStore.getState().appsFlyerAttribution;

  if (!attribution) {
    return null;
  }

  const attributes: Record<string, string> = {};

  if (attribution.campaign) {
    attributes.af_campaign = attribution.campaign;
  }

  if (attribution.mediaSource) {
    attributes.af_media_source = attribution.mediaSource;
  }

  if (attribution.channel) {
    attributes.af_channel = attribution.channel;
  }

  if (attribution.affiliateSlug) {
    attributes.affiliate_slug = attribution.affiliateSlug;
  }

  if (attribution.affiliateCampaign) {
    attributes.affiliate_campaign = attribution.affiliateCampaign;
  }

  if (attribution.appsFlyerId) {
    attributes.appsflyer_id = attribution.appsFlyerId;
  }

  attributes.af_payload_stored_at = attribution.storedAt;

  return { attributes, attribution } as const;
}

export async function syncAppsFlyerAttributionWithRevenueCat(
  reason: AttributionSyncReason,
): Promise<boolean> {
  const payload = buildAttributePayload();

  if (!payload) {
    return false;
  }

  if (payload.attribution.syncedToRevenueCat) {
    return false;
  }

  const isReady = await waitForInitialization();

  if (!isReady) {
    console.warn(
      "[AttributionSync] RevenueCat not ready; skipping attribution sync",
    );
    return false;
  }

  try {
    await Purchases.setAttributes(payload.attributes);
    useAttributionStore.getState().markAttributionSynced(reason);
    // Clear the stored payload so auto-renewals/restores don't re-send this attribution
    useAttributionStore.getState().clearAttribution();
    console.log(
      "[AttributionSync] Synced AppsFlyer attribution to RevenueCat",
      payload.attributes,
    );
    return true;
  } catch (error) {
    console.warn("[AttributionSync] Failed to sync attribution", error);
    return false;
  }
}

export function clearStoredAttribution(): void {
  useAttributionStore.getState().clearAttribution();
}
