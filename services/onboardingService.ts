/**
 * Onboarding Service
 *
 * Handles step-by-step onboarding progress persistence to database.
 * Each step is saved individually to enable crash recovery.
 */

import { supabase } from '@/lib/supabase';
import type { OnboardingData, VoiceOption } from '@/types';
import { getDeviceTimezone } from '@/utils/timezone';

export const normalizeVoicePreference = (voice: string | undefined | null): string => {
  if (!voice) return 'voice4';

  const allowed = new Set(['voice1', 'voice2', 'voice3', 'voice4']);
  if (allowed.has(voice)) return voice;

  const byName: Record<string, string> = {
    liora: 'voice1',
    talia: 'voice2',
    eitan: 'voice3',
    noam: 'voice4',
  };

  return byName[String(voice).toLowerCase()] ?? 'voice4';
};

export const denormalizeVoicePreference = (code: string | undefined | null): VoiceOption => {
  const byCode: Record<string, VoiceOption> = {
    voice1: 'Liora',
    voice2: 'Talia',
    voice3: 'Eitan',
    voice4: 'Noam',
  };

  return byCode[code || 'voice4'] || 'Noam';
};

/**
 * Data that can be saved at each onboarding step.
 * Each step may save different fields.
 */
export interface OnboardingStepData {
  // Step 1: Name
  name?: string;
  // Step 2: Identity
  identity?: string;
  identityOther?: string | null;
  // Step 3: Needs
  needs?: string[];
  // Step 4: Wisdom (no data saved, just step progression)
  // Step 5: Challenges
  challenges?: string[];
  // Step 6: Inspiration (no data saved, just step progression)
  // Step 7: Voice
  voice?: VoiceOption;
  // Step 8: Sharing
  sharingPreference?: 'speak' | 'write';
  // Step 9: Microphone (no data saved, just step progression)
  // Step 10: Notifications (no data saved, just step progression)
}

/**
 * Progress returned from getOnboardingProgress
 */
export interface OnboardingProgress {
  step: number;
  data: Partial<OnboardingData>;
  isComplete: boolean;
}

/**
 * Converts step data to database format
 */
function stepDataToDbFormat(stepData: OnboardingStepData): Record<string, any> {
  const dbData: Record<string, any> = {};

  if (stepData.name !== undefined) {
    dbData.name = stepData.name;
  }
  if (stepData.identity !== undefined) {
    dbData.identity = stepData.identity;
  }
  if (stepData.identityOther !== undefined) {
    dbData.identity_other = stepData.identityOther;
  }
  if (stepData.needs !== undefined) {
    dbData.needs = stepData.needs;
  }
  if (stepData.challenges !== undefined) {
    dbData.challenges = stepData.challenges;
  }
  if (stepData.voice !== undefined) {
    dbData.voice_preference = normalizeVoicePreference(stepData.voice);
  }
  if (stepData.sharingPreference !== undefined) {
    dbData.sharing_preference = stepData.sharingPreference;
  }

  return dbData;
}

export const onboardingService = {
  /**
   * Save progress for a specific onboarding step.
   * This enables crash recovery - users resume where they left off.
   *
   * @param userId - The user's ID
   * @param step - The current step number (1-10)
   * @param stepData - Data collected at this step
   */
  async saveOnboardingStep(
    userId: string,
    step: number,
    stepData: OnboardingStepData
  ): Promise<void> {
    const dbData = stepDataToDbFormat(stepData);

    const updateData: Record<string, any> = {
      ...dbData,
      onboarding_step: step,
      updated_at: new Date().toISOString(),
    };

    // Set onboarding_started_at on the first step
    if (step === 1) {
      updateData.onboarding_started_at = new Date().toISOString();
    }

    const { error } = await supabase
      .from('users')
      .update(updateData as any)
      .eq('id', userId);

    if (error) {
      throw new Error(error.message);
    }
  },

  /**
   * Get the current onboarding progress for a user.
   *
   * @param userId - The user's ID
   * @returns The current step, accumulated data, and completion status
   */
  async getOnboardingProgress(userId: string): Promise<OnboardingProgress> {
    const { data, error } = await supabase
      .from('users')
      .select(
        'onboarding_step, onboarding_completed, name, identity, identity_other, needs, challenges, voice_preference, sharing_preference'
      )
      .eq('id', userId)
      .single();

    // No profile exists yet
    if (error || !data) {
      return {
        step: 0,
        data: {},
        isComplete: false,
      };
    }

    // Convert database format to OnboardingData format
    const onboardingData: Partial<OnboardingData> = {};

    if (data.name) onboardingData.name = data.name;
    if (data.identity) onboardingData.identity = data.identity;
    if (data.identity_other) onboardingData.identityOther = data.identity_other;
    if (data.needs) onboardingData.needs = data.needs;
    if (data.challenges) onboardingData.challenges = data.challenges;
    if (data.voice_preference)
      onboardingData.voice = denormalizeVoicePreference(data.voice_preference);
    if (data.sharing_preference)
      onboardingData.sharingPreference = data.sharing_preference as 'speak' | 'write';

    return {
      step: data.onboarding_step || 0,
      data: onboardingData,
      isComplete: data.onboarding_completed || false,
    };
  },

  /**
   * Mark onboarding as complete and save all final data.
   *
   * @param userId - The user's ID
   * @param finalData - All accumulated onboarding data
   */
  async completeOnboarding(
    userId: string,
    finalData: OnboardingData
  ): Promise<void> {
    const updateData = {
      name: finalData.name,
      identity: finalData.identity,
      identity_other: finalData.identityOther || null,
      needs: finalData.needs,
      challenges: finalData.challenges,
      voice_preference: normalizeVoicePreference(finalData.voice),
      sharing_preference: finalData.sharingPreference,
      onboarding_completed: true,
      onboarding_step: 11, // Step 11 = complete
      updated_at: new Date().toISOString(),
    };

    const { error } = await supabase
      .from('users')
      .update(updateData as any)
      .eq('id', userId);

    if (error) {
      throw new Error(error.message);
    }
  },

  /**
   * Create an initial user profile when a new user signs up.
   * This creates the profile record with step 0 before onboarding begins.
   *
   * @param userId - The user's ID
   * @param email - The user's email
   */
  async createInitialProfile(userId: string, email: string): Promise<void> {
    const timezone = getDeviceTimezone();
    const { error } = await supabase.from('users').upsert({
      id: userId,
      email: email,
      onboarding_step: 0,
      onboarding_completed: false,
      voice_preference: 'voice4', // Default
      sharing_preference: null, // No default - user will select during onboarding
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      timezone: timezone || null,
    } as any);

    if (error) {
      throw new Error(error.message);
    }
  },
};
