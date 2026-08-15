import { useQuery } from '@tanstack/react-query';
import { lockBoostService, type LockBoostStatus } from '@/services/lockBoostService';
import { useAuthContext } from '@/components/providers/AuthProvider';

export const LOCK_BOOST_STATUS_KEY = ['lockBoostStatus'];

export interface UseLockBoostStatusResult {
  lockBoostStatus: LockBoostStatus | null;
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => Promise<void>;
}

export function useLockBoostStatus(): UseLockBoostStatusResult {
  const { user } = useAuthContext();
  const query = useQuery<LockBoostStatus>({
    queryKey: [...LOCK_BOOST_STATUS_KEY, user?.id ?? ''],
    queryFn: () => lockBoostService.fetchStatus(),
    staleTime: 0,
    refetchOnMount: 'always',
    retry: 3,
    enabled: Boolean(user?.id),
  });

  return {
    lockBoostStatus: query.data ?? null,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error,
    refetch: async () => {
      await query.refetch();
    },
  };
}
