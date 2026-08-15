import { supabase } from '@/lib/supabase';
import { appsFlyerService } from './appsflyerService';

export interface ShareEventData {
  sparkId: string;
  sparkText: string;
  onelinkUrl: string;
  shareChannel: string;
  sharerUserId: string;
}

export interface AttributionEventData {
  shareEventId?: string;
  newUserId: string;
  sharerUserId: string;
  sparkId: string;
  appsflyerId?: string;
}

class ShareTrackingService {
  /**
   * Log a share event to the backend
   * Called when a user shares a spark
   */
  async logShareEvent(data: ShareEventData): Promise<string | null> {
    try {
      const { data: shareEvent, error } = await supabase
        .from('share_events')
        .insert({
          spark_id: data.sparkId,
          spark_text: data.sparkText,
          sharer_user_id: data.sharerUserId,
          onelink_url: data.onelinkUrl,
          share_channel: data.shareChannel,
        })
        .select('id')
        .single();

      if (error) {
        console.error('[ShareTracking] Failed to log share event:', error);
        return null;
      }

      console.log('[ShareTracking] Share event logged:', shareEvent.id);
      
      // Also log to AppsFlyer
      await appsFlyerService.logEvent('spark_shared', {
        spark_id: data.sparkId,
        share_channel: data.shareChannel,
        sharer_user_id: data.sharerUserId,
      });

      return shareEvent.id;
    } catch (error) {
      console.error('[ShareTracking] Error logging share event:', error);
      return null;
    }
  }

  /**
   * Log an attribution event to the backend
   * Called when a new user installs the app via a shared link
   */
  async logAttribution(data: AttributionEventData): Promise<boolean> {
    try {
      const { error } = await supabase
        .from('attribution_events')
        .insert({
          share_event_id: data.shareEventId,
          new_user_id: data.newUserId,
          sharer_user_id: data.sharerUserId,
          spark_id: data.sparkId,
          appsflyer_id: data.appsflyerId,
        });

      if (error) {
        console.error('[ShareTracking] Failed to log attribution:', error);
        return false;
      }

      console.log('[ShareTracking] Attribution event logged successfully');
      
      // Also log to AppsFlyer
      await appsFlyerService.logEvent('spark_attribution', {
        spark_id: data.sparkId,
        sharer_user_id: data.sharerUserId,
        new_user_id: data.newUserId,
      });

      return true;
    } catch (error) {
      console.error('[ShareTracking] Error logging attribution:', error);
      return false;
    }
  }

  /**
   * Get share events for a specific user
   */
  async getUserShareEvents(userId: string): Promise<any[]> {
    try {
      const { data, error } = await supabase
        .from('share_events')
        .select('*')
        .eq('sharer_user_id', userId)
        .order('created_at', { ascending: false });

      if (error) {
        console.error('[ShareTracking] Failed to fetch share events:', error);
        return [];
      }

      return data || [];
    } catch (error) {
      console.error('[ShareTracking] Error fetching share events:', error);
      return [];
    }
  }

  /**
   * Get attribution events where this user was the sharer
   */
  async getUserAttributions(userId: string): Promise<any[]> {
    try {
      const { data, error } = await supabase
        .from('attribution_events')
        .select('*, share_events(*)')
        .eq('sharer_user_id', userId)
        .order('install_time', { ascending: false });

      if (error) {
        console.error('[ShareTracking] Failed to fetch attributions:', error);
        return [];
      }

      return data || [];
    } catch (error) {
      console.error('[ShareTracking] Error fetching attributions:', error);
      return [];
    }
  }

  /**
   * Get statistics for a user's sharing activity
   */
  async getUserShareStats(userId: string): Promise<{
    totalShares: number;
    totalAttributions: number;
    sharesByChannel: Record<string, number>;
  }> {
    try {
      const [shareEvents, attributions] = await Promise.all([
        this.getUserShareEvents(userId),
        this.getUserAttributions(userId),
      ]);

      const sharesByChannel: Record<string, number> = {};
      shareEvents.forEach((event) => {
        const channel = event.share_channel || 'unknown';
        sharesByChannel[channel] = (sharesByChannel[channel] || 0) + 1;
      });

      return {
        totalShares: shareEvents.length,
        totalAttributions: attributions.length,
        sharesByChannel,
      };
    } catch (error) {
      console.error('[ShareTracking] Error fetching share stats:', error);
      return {
        totalShares: 0,
        totalAttributions: 0,
        sharesByChannel: {},
      };
    }
  }

  /**
   * Find share event by OneLink URL parameters
   * Used to match attribution events to original shares
   */
  async findShareEventByParams(
    sparkId: string,
    sharerId: string
  ): Promise<string | null> {
    try {
      const { data, error } = await supabase
        .from('share_events')
        .select('id')
        .eq('spark_id', sparkId)
        .eq('sharer_user_id', sharerId)
        .order('created_at', { ascending: false })
        .limit(1)
        .single();

      if (error || !data) {
        console.log('[ShareTracking] No matching share event found');
        return null;
      }

      return data.id;
    } catch (error) {
      console.error('[ShareTracking] Error finding share event:', error);
      return null;
    }
  }
}

// Export singleton instance
export const shareTrackingService = new ShareTrackingService();
