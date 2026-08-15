import appsflyer from 'react-native-appsflyer';
import { Platform } from 'react-native';

import { APPSFLYER_CONFIG } from '../constants/AppsFlyer';

export interface AppsFlyerConfig {
  devKey: string;
  appId?: string; // Mandatory for iOS
  isDebug: boolean;
  onInstallConversionDataListener?: boolean;
  onDeepLinkListener?: boolean;
  timeToWaitForATTUserAuthorization?: number;
}

export interface OneLinkParams {
  channel: string;
  campaign?: string;
  mediaSource?: string;
  sparkId: string;
  sparkText: string;
  sharerId: string;
}

export interface AttributionData {
  af_status?: string;
  media_source?: string;
  campaign?: string;
  af_channel?: string;
  deep_link_value?: string;
  deep_link_sub1?: string;
  deep_link_sub2?: string;
  spark_id?: string;
  spark_text?: string;
  sharer_id?: string;
  affiliate_slug?: string;
  affiliate_campaign?: string;
  is_first_launch?: boolean;
  is_deferred?: boolean;
  deeplink_url?: string;
}

class AppsFlyerService {
  private initialized = false;
  private initializationPromise: Promise<void> | null = null;
  private attributionCallbacks: Array<(data: AttributionData) => void> = [];

  /**
   * Initialize AppsFlyer SDK
   * Must be called on app launch
   */
  async initialize(): Promise<void> {
    if (this.initializationPromise) {
      return this.initializationPromise;
    }

    this.initializationPromise = (async () => {
      try {
        const config: AppsFlyerConfig = {
          devKey: APPSFLYER_CONFIG.DEV_KEY,
          isDebug: __DEV__,
          onInstallConversionDataListener: true,
          onDeepLinkListener: true,
        };

        // iOS-specific: appId is MANDATORY
        if (Platform.OS === 'ios') {
          config.appId = APPSFLYER_CONFIG.APPLE_APP_ID;
          config.timeToWaitForATTUserAuthorization = 10;
        }

        // Set up attribution listener
        appsflyer.onInstallConversionData((data: any) => {
          console.log('[AppsFlyer] Attribution data received:', data);
          this.handleAttributionData(data);
        });

        // Set up deep link listener
        appsflyer.onDeepLink((res: any) => {
          console.log('[AppsFlyer] Deep link received:', res);
          this.handleAttributionData(res);
        });

        // Set the Template ID for shortening links (CRITICAL for fixing 404/long URLs)
        appsflyer.setAppInviteOneLinkID(APPSFLYER_CONFIG.ONELINK_TEMPLATE_ID);

        // Initialize SDK
        console.log(`[AppsFlyer] Initializing with Key: ${APPSFLYER_CONFIG.DEV_KEY.substring(0, 5)}... and Package: ${APPSFLYER_CONFIG.PACKAGE_NAME}`);
        await appsflyer.initSdk(config);

        this.initialized = true;
        console.log('[AppsFlyer] SDK initialized successfully');
      } catch (error) {
        console.error('[AppsFlyer] Initialization failed:', error);
        this.initializationPromise = null;
        throw error;
      }
    })();

    return this.initializationPromise;
  }

  /**
   * Generate a OneLink URL for sharing a spark
   */
  generateOneLink(params: OneLinkParams): string {
    const {
      channel,
      campaign = 'spark_sharing',
      mediaSource = 'user_share',
      sparkId,
      sparkText,
      sharerId,
    } = params;

    // Build OneLink parameters. These must mirror the short-link payload in
    // generateShortLink(); otherwise the recipient's spark screen (which
    // requires spark_id + spark_text + sharer_id) breaks when we fall back to
    // this manual URL. URLSearchParams handles encoding, so pass raw values.
    const oneLinkParams = {
      pid: mediaSource,
      c: campaign,
      af_channel: channel,
      af_force_deeplink: 'true',
      // Screen identifier (see generateShortLink) — keep both paths in sync.
      deep_link_value: 'spark_view',
      spark_id: sparkId,
      spark_text: sparkText,
      sharer_id: sharerId,
      deep_link_sub1: sparkId,
      deep_link_sub2: sparkText,
      deep_link_sub3: sharerId,
      af_dp: APPSFLYER_CONFIG.APP_URI_SCHEME,
      af_android_url: APPSFLYER_CONFIG.STORE_URL.android,
      af_ios_url: APPSFLYER_CONFIG.STORE_URL.ios,
    };

    // Construct OneLink URL manually
    const baseUrl = `https://${APPSFLYER_CONFIG.ONELINK_DOMAIN}/${APPSFLYER_CONFIG.ONELINK_TEMPLATE_ID}`;
    const queryParams = new URLSearchParams(oneLinkParams as any).toString();
    const oneLink = `${baseUrl}?${queryParams}`;

    console.log('[AppsFlyer] Generated OneLink:', oneLink);
    return oneLink;
  }

  /**
   * Generate a shortened OneLink URL using the AppsFlyer SDK
   * This is the preferred way to "sort the URL" into a clean, short link
   */
  async generateShortLink(params: OneLinkParams): Promise<string> {
    try {
      // Ensure initialized
      if (!this.initialized && this.initializationPromise) {
        await this.initializationPromise;
      }

      console.log('[AppsFlyer] Generating short link for:', params.sparkId);

      return new Promise((resolve) => {
        appsflyer.generateInviteLink(
          {
            channel: params.channel,
            campaign: params.campaign || 'spark_sharing',
            customerID: params.sharerId, // Help with attribution
            userParams: {
              pid: params.mediaSource || 'user_share',
              c: params.campaign || 'spark_sharing',
              af_channel: params.channel,
              af_force_deeplink: 'true',
              // Screen identifier: tells the app which screen to open on click,
              // and distinguishes a spark share from an affiliate deep link.
              deep_link_value: 'spark_view',
              spark_id: params.sparkId,
              sharer_id: params.sharerId,
              deep_link_sub1: params.sparkId,
              deep_link_sub2: params.sparkText,
              deep_link_sub3: params.sharerId,
              af_dp: APPSFLYER_CONFIG.APP_URI_SCHEME,
              af_android_url: APPSFLYER_CONFIG.STORE_URL.android,
              af_ios_url: APPSFLYER_CONFIG.STORE_URL.ios,
              // We include spark_text in userParams so it's decoded correctly on the other side
              // but it won't make the actual link long because it's stored on AF servers
              spark_text: params.sparkText,
            },
          },
          (link: string) => {
            console.log('[AppsFlyer] Short link generated successfully:', link);
            resolve(link);
          },
          (err: any) => {
            console.warn('[AppsFlyer] Failed to generate short link, falling back to manual OneLink:', err);
            // Fallback to the manual long URL if shortening fails
            resolve(this.generateOneLink(params));
          }
        );
      });
    } catch (error) {
      console.error('[AppsFlyer] link generation error:', error);
      return this.generateOneLink(params);
    }
  }

  /**
   * Register a callback to be invoked when attribution data is received
   */
  onAttribution(callback: (data: AttributionData) => void): void {
    this.attributionCallbacks.push(callback);
  }

  /**
   * Remove an attribution callback
   */
  offAttribution(callback: (data: AttributionData) => void): void {
    this.attributionCallbacks = this.attributionCallbacks.filter(
      (cb) => cb !== callback
    );
  }

  /**
   * Log a custom event to AppsFlyer
   */
  async logEvent(eventName: string, eventData: Record<string, any>): Promise<void> {
    try {
      // Ensure SDK is initialized before logging
      if (!this.initialized && this.initializationPromise) {
        await this.initializationPromise;
      }

      await appsflyer.logEvent(eventName, eventData);
      console.log('[AppsFlyer] Event logged:', eventName, eventData);
    } catch (error: any) {
      console.error(`[AppsFlyer] Failed to log event "${eventName}":`, error);

      // If we get a 404, it's often a config issue on the dash or missing appId
      if (error?.message?.includes('404')) {
        console.warn('[AppsFlyer] 404 Error: Check if your App ID and Dev Key match the dashboard configuration.');
      }
    }
  }

  /**
   * Get AppsFlyer ID (unique device identifier)
   */
  async getAppsFlyerId(): Promise<string | null> {
    try {
      if (!this.initialized && this.initializationPromise) {
        await this.initializationPromise;
      }

      return await new Promise<string | null>((resolve) => {
        appsflyer.getAppsFlyerUID((error: Error, uid: string) => {
          if (error) {
            console.error('[AppsFlyer] Failed to get AppsFlyer ID:', error);
            resolve(null);
            return;
          }

          resolve(uid ?? null);
        });
      });
    } catch (error) {
      console.error('[AppsFlyer] Failed to get AppsFlyer ID:', error);
      return null;
    }
  }

  /**
   * Handle incoming attribution data
   */
  private handleAttributionData(data: any): void {
    const payloadCandidates = [
      data,
      data?.data,
      data?.click_event,
      data?.data?.click_event,
    ].filter(Boolean);

    const referrerPayloadCandidates = payloadCandidates
      .map((payload) => payload?.market_referrer)
      .filter((value): value is string => typeof value === 'string' && value.length > 0)
      .map((referrer) => Object.fromEntries(new URLSearchParams(referrer).entries()));

    const allPayloadCandidates = [...payloadCandidates, ...referrerPayloadCandidates];

    const getValue = (...keys: string[]): any => {
      for (const payload of allPayloadCandidates) {
        for (const key of keys) {
          const value = payload?.[key];
          if (value !== undefined && value !== null && value !== '') {
            return value;
          }
        }
      }
      return undefined;
    };

    const safeDecode = (value: unknown): string | undefined => {
      if (typeof value !== 'string' || !value) return undefined;
      const normalized = value.replace(/\+/g, ' ');

      try {
        return decodeURIComponent(normalized);
      } catch {
        return normalized;
      }
    };

    const afStatus = getValue('af_status') ?? getValue('status');
    const mediaSource = getValue('media_source', 'pid');
    const campaign = getValue('campaign', 'c');
    const afChannel = getValue('af_channel', 'channel');
    const deepLinkValue = getValue('deep_link_value');
    const deepLinkSub1 = getValue('deep_link_sub1');
    const deepLinkSub2 = getValue('deep_link_sub2');
    const affiliateSlug =
      getValue(
        'affiliate_slug',
        'affiliateSlug',
        'af_sub1',
        'deep_link_sub1',
        'sharer_id',
        'af_siteid',
      ) ?? undefined;
    const affiliateCampaign =
      getValue('affiliate_campaign', 'af_sub2', 'deep_link_sub2', 'campaign') ??
      undefined;
    const sparkId = getValue('spark_id', 'deep_link_sub1');
    const sparkText = getValue('spark_text', 'deep_link_sub2');
    const sharerId = getValue('sharer_id', 'deep_link_sub3');
    const isFirstLaunchRaw = getValue('is_first_launch');
    const isDeferredRaw = getValue('is_deferred', 'isDeferred');
    const deeplinkUrl = getValue('link', 'deeplink_url', 'deep_link');

    const attributionData: AttributionData = {
      af_status: afStatus,
      media_source: mediaSource,
      campaign,
      af_channel: afChannel,
      deep_link_value: deepLinkValue,
      deep_link_sub1: deepLinkSub1,
      deep_link_sub2: deepLinkSub2,
      spark_id: sparkId,
      spark_text: safeDecode(sparkText),
      sharer_id: sharerId,
      affiliate_slug: affiliateSlug,
      affiliate_campaign: affiliateCampaign,
      is_first_launch: isFirstLaunchRaw === 'true' || isFirstLaunchRaw === true,
      is_deferred: isDeferredRaw === 'true' || isDeferredRaw === true,
      deeplink_url: deeplinkUrl,
    };

    console.log('[AppsFlyer] Normalized attribution data:', attributionData);

    // Notify all registered callbacks
    this.attributionCallbacks.forEach((callback) => {
      try {
        callback(attributionData);
      } catch (error) {
        console.error('[AppsFlyer] Attribution callback error:', error);
      }
    });
  }

  /**
   * Check if SDK is initialized
   */
  isInitialized(): boolean {
    return this.initialized;
  }

  /**
   * Track boost activation
   */
  async trackBoostActivated(userId: string): Promise<void> {
    await this.logEvent('boost_activated', {
      user_id: userId,
      feature: '7_days_of_light',
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Track boost ended early
   */
  async trackBoostEndedEarly(userId: string, daysUsed: number): Promise<void> {
    await this.logEvent('boost_ended_early', {
      user_id: userId,
      feature: '7_days_of_light',
      days_used: daysUsed,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Track boost expired naturally
   */
  async trackBoostExpired(userId: string): Promise<void> {
    await this.logEvent('boost_expired', {
      user_id: userId,
      feature: '7_days_of_light',
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Track boost offer shown
   */
  async trackBoostOfferShown(userId: string, subscriptionStatus: string): Promise<void> {
    await this.logEvent('boost_offer_shown', {
      user_id: userId,
      feature: '7_days_of_light',
      subscription_status: subscriptionStatus,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Track boost offer dismissed
   */
  async trackBoostOfferDismissed(userId: string): Promise<void> {
    await this.logEvent('boost_offer_dismissed', {
      user_id: userId,
      feature: '7_days_of_light',
      timestamp: new Date().toISOString(),
    });
  }
}

// Export singleton instance
export const appsFlyerService = new AppsFlyerService();
