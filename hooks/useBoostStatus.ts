import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { boostService, type BoostStatus } from '@/services/boostService';
import { FEATURE_FLAGS } from '@/constants/featureFlags';

const BOOST_STATUS_KEY = 'boostStatus';

export function useBoostStatus(userId: string | undefined) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: [BOOST_STATUS_KEY, userId],
    queryFn: () => {
      if (!userId) throw new Error('User ID required');
      return boostService.checkStatus(userId);
    },
    enabled: Boolean(userId && FEATURE_FLAGS.SEVEN_DAYS_OF_LIGHT),
    staleTime: 5 * 60 * 1000, // 5 minutes
  });

  const activateMutation = useMutation({
    mutationFn: (userId: string) => boostService.activate(userId),
    onSuccess: () => {
      // Invalidate boost status to refetch
      queryClient.invalidateQueries({ queryKey: [BOOST_STATUS_KEY, userId] });
    },
  });

  const endBoostMutation = useMutation({
    mutationFn: (userId: string) => boostService.endBoost(userId),
    onSuccess: () => {
      // Invalidate boost status to refetch
      queryClient.invalidateQueries({ queryKey: [BOOST_STATUS_KEY, userId] });
    },
  });

  return {
    boostStatus: query.data || null,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
    activate: activateMutation.mutateAsync,
    endBoost: endBoostMutation.mutateAsync,
    isActivating: activateMutation.isPending,
    isEnding: endBoostMutation.isPending,
  };
}
