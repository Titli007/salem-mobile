/**
 * Onboarding Service Tests
 *
 * Tests for the onboarding service that manages onboarding progress.
 * Following TDD: these tests are written FIRST, before implementation.
 */

import { onboardingService, OnboardingStepData } from '@/services/onboardingService';
import { supabase } from '@/lib/supabase';

// Mock Supabase
jest.mock('@/lib/supabase', () => ({
  supabase: {
    from: jest.fn(() => ({
      select: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      upsert: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      single: jest.fn(),
      maybeSingle: jest.fn(),
    })),
    auth: {
      getUser: jest.fn(),
    },
  },
}));

describe('onboardingService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('saveOnboardingStep', () => {
    it('updates user profile with step and data', async () => {
      const mockUpdate = jest.fn().mockReturnThis();
      const mockEq = jest.fn().mockResolvedValue({ data: null, error: null });

      (supabase.from as jest.Mock).mockReturnValue({
        update: mockUpdate,
        eq: mockEq,
      });

      const stepData: OnboardingStepData = { name: 'John' };
      await onboardingService.saveOnboardingStep('user-123', 1, stepData);

      expect(supabase.from).toHaveBeenCalledWith('users');
      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          onboarding_step: 1,
          name: 'John',
        })
      );
      expect(mockEq).toHaveBeenCalledWith('id', 'user-123');
    });

    it('saves identity step with correct fields', async () => {
      const mockUpdate = jest.fn().mockReturnThis();
      const mockEq = jest.fn().mockResolvedValue({ data: null, error: null });

      (supabase.from as jest.Mock).mockReturnValue({
        update: mockUpdate,
        eq: mockEq,
      });

      const stepData: OnboardingStepData = {
        identity: 'observant',
        identityOther: null,
      };
      await onboardingService.saveOnboardingStep('user-123', 2, stepData);

      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          onboarding_step: 2,
          identity: 'observant',
          identity_other: null,
        })
      );
    });

    it('saves needs array step', async () => {
      const mockUpdate = jest.fn().mockReturnThis();
      const mockEq = jest.fn().mockResolvedValue({ data: null, error: null });

      (supabase.from as jest.Mock).mockReturnValue({
        update: mockUpdate,
        eq: mockEq,
      });

      const stepData: OnboardingStepData = {
        needs: ['peace', 'clarity', 'connection'],
      };
      await onboardingService.saveOnboardingStep('user-123', 3, stepData);

      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          onboarding_step: 3,
          needs: ['peace', 'clarity', 'connection'],
        })
      );
    });

    it('throws error on database failure', async () => {
      const mockUpdate = jest.fn().mockReturnThis();
      const mockEq = jest.fn().mockResolvedValue({
        data: null,
        error: { message: 'Database error' },
      });

      (supabase.from as jest.Mock).mockReturnValue({
        update: mockUpdate,
        eq: mockEq,
      });

      await expect(
        onboardingService.saveOnboardingStep('user-123', 1, { name: 'John' })
      ).rejects.toThrow('Database error');
    });

    it('sets onboarding_started_at on first step', async () => {
      const mockUpdate = jest.fn().mockReturnThis();
      const mockEq = jest.fn().mockResolvedValue({ data: null, error: null });

      (supabase.from as jest.Mock).mockReturnValue({
        update: mockUpdate,
        eq: mockEq,
      });

      await onboardingService.saveOnboardingStep('user-123', 1, { name: 'John' });

      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          onboarding_started_at: expect.any(String),
        })
      );
    });
  });

  describe('getOnboardingProgress', () => {
    it('returns current step and accumulated data', async () => {
      const mockData = {
        onboarding_step: 3,
        name: 'John',
        identity: 'observant',
        needs: ['peace'],
        onboarding_completed: false,
      };

      const mockSelect = jest.fn().mockReturnThis();
      const mockEq = jest.fn().mockReturnThis();
      const mockSingle = jest.fn().mockResolvedValue({
        data: mockData,
        error: null,
      });

      (supabase.from as jest.Mock).mockReturnValue({
        select: mockSelect,
        eq: mockEq,
        single: mockSingle,
      });

      const progress = await onboardingService.getOnboardingProgress('user-123');

      expect(supabase.from).toHaveBeenCalledWith('users');
      expect(progress.step).toBe(3);
      expect(progress.data.name).toBe('John');
      expect(progress.data.identity).toBe('observant');
      expect(progress.isComplete).toBe(false);
    });

    it('returns step 0 for new users (no profile)', async () => {
      const mockSelect = jest.fn().mockReturnThis();
      const mockEq = jest.fn().mockReturnThis();
      const mockSingle = jest.fn().mockResolvedValue({
        data: null,
        error: { code: 'PGRST116' }, // No rows returned
      });

      (supabase.from as jest.Mock).mockReturnValue({
        select: mockSelect,
        eq: mockEq,
        single: mockSingle,
      });

      const progress = await onboardingService.getOnboardingProgress('user-123');

      expect(progress.step).toBe(0);
      expect(progress.data).toEqual({});
      expect(progress.isComplete).toBe(false);
    });

    it('returns completed status when onboarding_completed is true', async () => {
      const mockData = {
        onboarding_step: 11,
        onboarding_completed: true,
        name: 'John',
      };

      const mockSelect = jest.fn().mockReturnThis();
      const mockEq = jest.fn().mockReturnThis();
      const mockSingle = jest.fn().mockResolvedValue({
        data: mockData,
        error: null,
      });

      (supabase.from as jest.Mock).mockReturnValue({
        select: mockSelect,
        eq: mockEq,
        single: mockSingle,
      });

      const progress = await onboardingService.getOnboardingProgress('user-123');

      expect(progress.isComplete).toBe(true);
    });
  });

  describe('completeOnboarding', () => {
    it('sets onboarding_completed=true and step=11', async () => {
      const mockUpdate = jest.fn().mockReturnThis();
      const mockEq = jest.fn().mockResolvedValue({ data: null, error: null });

      (supabase.from as jest.Mock).mockReturnValue({
        update: mockUpdate,
        eq: mockEq,
      });

      await onboardingService.completeOnboarding('user-123', {
        name: 'John',
        identity: 'observant',
        needs: ['peace'],
        challenges: ['stress'],
        voice: 'warm',
        sharingPreference: 'speak',
      });

      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          onboarding_completed: true,
          onboarding_step: 11,
        })
      );
    });

    it('saves all accumulated onboarding data', async () => {
      const mockUpdate = jest.fn().mockReturnThis();
      const mockEq = jest.fn().mockResolvedValue({ data: null, error: null });

      (supabase.from as jest.Mock).mockReturnValue({
        update: mockUpdate,
        eq: mockEq,
      });

      await onboardingService.completeOnboarding('user-123', {
        name: 'John',
        identity: 'secular',
        identityOther: 'Humanist',
        needs: ['peace', 'clarity'],
        challenges: ['stress', 'anxiety'],
        voice: 'warm',
        sharingPreference: 'write',
      });

      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'John',
          identity: 'secular',
          identity_other: 'Humanist',
          needs: ['peace', 'clarity'],
          challenges: ['stress', 'anxiety'],
          voice_preference: 'warm',
          sharing_preference: 'write',
        })
      );
    });

    it('throws error on database failure', async () => {
      const mockUpdate = jest.fn().mockReturnThis();
      const mockEq = jest.fn().mockResolvedValue({
        data: null,
        error: { message: 'Database error' },
      });

      (supabase.from as jest.Mock).mockReturnValue({
        update: mockUpdate,
        eq: mockEq,
      });

      await expect(
        onboardingService.completeOnboarding('user-123', {
          name: 'John',
          identity: 'observant',
          needs: [],
          challenges: [],
          voice: 'warm',
          sharingPreference: 'speak',
        })
      ).rejects.toThrow('Database error');
    });
  });

  describe('createInitialProfile', () => {
    it('creates profile with step 0 and email', async () => {
      const mockUpsert = jest.fn().mockResolvedValue({ data: null, error: null });

      (supabase.from as jest.Mock).mockReturnValue({
        upsert: mockUpsert,
      });

      await onboardingService.createInitialProfile('user-123', 'test@example.com');

      expect(mockUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'user-123',
          email: 'test@example.com',
          onboarding_step: 0,
          onboarding_completed: false,
        })
      );
    });

    it('throws error on database failure', async () => {
      const mockUpsert = jest.fn().mockResolvedValue({
        data: null,
        error: { message: 'Database error' },
      });

      (supabase.from as jest.Mock).mockReturnValue({
        upsert: mockUpsert,
      });

      await expect(
        onboardingService.createInitialProfile('user-123', 'test@example.com')
      ).rejects.toThrow('Database error');
    });
  });
});
