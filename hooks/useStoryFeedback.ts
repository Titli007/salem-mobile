import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthContext } from "@/components/providers/AuthProvider";
import {
  storyFeedbackService,
  type StoryFeedbackRow,
  type StoryCompletionType,
} from "@/services/storyFeedbackService";

const STORY_FEEDBACK_KEY = "storyFeedback";

export interface SubmitStoryFeedbackParams {
  reflectionId: string;
  rating: number;
  feedbackText?: string | null;
  completionType: StoryCompletionType;
}

export interface UseStoryFeedbackResult {
  feedback: StoryFeedbackRow | null;
  isLoading: boolean;
  isCheckingPreviouslyRead: boolean;
  hasReadPreviously: boolean;
  isSubmitting: boolean;
  error: unknown;
  submitFeedback: (params: SubmitStoryFeedbackParams) => Promise<StoryFeedbackRow>;
  refetch: () => Promise<void>;
}

export function useStoryFeedback(
  reflectionId: string | undefined,
): UseStoryFeedbackResult {
  const { user } = useAuthContext();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: [STORY_FEEDBACK_KEY, user?.id ?? "", reflectionId ?? ""],
    queryFn: async () => {
      if (!user?.id) {
        throw new Error("User ID required");
      }
      if (!reflectionId) {
        throw new Error("reflectionId required");
      }
      return storyFeedbackService.loadMyFeedbackForReflection(reflectionId);
    },
    enabled: Boolean(user?.id && reflectionId),
    staleTime: 60 * 1000,
  });

  const previouslyReadQuery = useQuery({
    queryKey: [
      STORY_FEEDBACK_KEY,
      "previouslyRead",
      user?.id ?? "",
      reflectionId ?? "",
    ],
    queryFn: async () => {
      if (!user?.id) {
        throw new Error("User ID required");
      }
      if (!reflectionId) {
        throw new Error("reflectionId required");
      }
      return storyFeedbackService.hasReadReflectionPreviously(reflectionId);
    },
    enabled: Boolean(user?.id && reflectionId),
    staleTime: 5 * 60 * 1000,
  });

  const mutation = useMutation({
    mutationFn: async (params: SubmitStoryFeedbackParams) => {
      if (params.completionType === "read" && previouslyReadQuery.data) {
        throw new Error("Story already marked as read");
      }

      return storyFeedbackService.submit({
        reflectionId: params.reflectionId,
        rating: params.rating,
        feedbackText: params.feedbackText ?? null,
        completionType: params.completionType,
      });
    },
    onSuccess: (data) => {
      queryClient.setQueryData(
        [STORY_FEEDBACK_KEY, user?.id ?? "", reflectionId ?? ""],
        data
      );
      queryClient.invalidateQueries({ queryKey: [STORY_FEEDBACK_KEY] });
    },
  });

  return {
    feedback: query.data ?? null,
    isLoading: query.isLoading,
    isCheckingPreviouslyRead: previouslyReadQuery.isLoading,
    hasReadPreviously: previouslyReadQuery.data ?? false,
    isSubmitting: mutation.isPending,
    error: query.error ?? previouslyReadQuery.error ?? mutation.error,
    submitFeedback: mutation.mutateAsync,
    refetch: async () => {
      await Promise.all([query.refetch(), previouslyReadQuery.refetch()]);
    },
  };
}
