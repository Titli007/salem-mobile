import { supabase } from '@/lib/supabase';

export interface BoostStatus {
  canActivate: boolean;
  isActive: boolean;
  daysRemaining: number;
  cooldownDaysRemaining: number;
  subscriptionStatus: 'active' | 'trial' | 'none';
  boostStartedAt?: string;
  boostExpiresAt?: string;
}

export interface ActivateBoostResponse {
  success: boolean;
  boostStartedAt?: string;
  expiresAt?: string;
  immediateProcessingStarted?: boolean;
  immediateSharingId?: string;
  error?: string;
}

export interface EndBoostResponse {
  success: boolean;
  error?: string;
}

export const boostService = {
  /**
   * Check if user can activate boost and get current status
   */
  async checkStatus(userId: string): Promise<BoostStatus> {
    console.log('[BoostService] Checking boost status for user:', userId);

    // Auth gate: skip the call entirely if the session has already cleared.
    // Same reasoning as lockBoostService.fetchStatus — react-query's
    // `enabled` flag races with sign-out teardown and can let an in-flight
    // request through that then 401s.
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) {
      throw new Error("not_authenticated");
    }

    const { data, error } = await supabase.functions.invoke(
      "check-boost-status",
      {
        body: { userId },
      }
    );

    if (error) {
      console.warn('[BoostService] Error checking boost status:', error);
      throw new Error(`Failed to check boost status: ${error.message}`);
    }

    // console.log('[BoostService] Boost status response:', data);
    return data as BoostStatus;
  },

  /**
   * Activate 7 Days of Light boost
   */
  async activate(userId: string): Promise<ActivateBoostResponse> {
    const { data, error } = await supabase.functions.invoke<ActivateBoostResponse>(
      'activate-boost',
      { body: { userId } }
    );
    
    if (error) {
      console.warn('[BoostService] Error activating boost:', error);
      throw error;
    }
    
    return data as ActivateBoostResponse;
  },

  /**
   * End boost early
   */
  async endBoost(userId: string): Promise<EndBoostResponse> {
    const { data, error } = await supabase.functions.invoke<EndBoostResponse>(
      'end-boost',
      { body: { userId } }
    );
    
    if (error) {
      console.warn('[BoostService] Error ending boost:', error);
      throw error;
    }
    
    return data as EndBoostResponse;
  },

  /**
   * Calculate which day of the boost period the user is on (1-7)
   */
  calculateBoostDay(boostStartedAt: string): number {
    const start = new Date(boostStartedAt);
    const now = new Date();
    const daysPassed = Math.floor((now.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    return Math.min(daysPassed + 1, 7);
  },

  /**
   * Calculate days remaining in boost period
   */
  calculateDaysRemaining(boostStartedAt: string): number {
    const start = new Date(boostStartedAt);
    const expiryDate = new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000);
    const now = new Date();
    const msRemaining = expiryDate.getTime() - now.getTime();
    return Math.max(0, Math.ceil(msRemaining / (24 * 60 * 60 * 1000)));
  }
};
