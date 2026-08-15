import { useMutation, useQueryClient } from "@tanstack/react-query";
import { finishedReadingService } from "@/services/finishedReadingService";
import { useReflectionStore } from "@/stores/reflectionStore";

const FINISHED_READING_KEY = "finishedReading";

export interface UseFinishedReadingResult {
  isUpdating: boolean;
  error: unknown;
  updateFinishedReading: (params: {
    reflectionId: string;
    isFinishedReading: boolean;
  }) => Promise<void>;
}

export function useFinishedReading(): UseFinishedReadingResult {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: (params: { reflectionId: string; isFinishedReading: boolean }) =>
      finishedReadingService.update({
        reflectionId: params.reflectionId,
        isFinishedReading: params.isFinishedReading,
      }),
    onSuccess: (data) => {
      const { reflectionId, isFinishedReading } = {
        reflectionId: data.id,
        isFinishedReading: data.is_finished_reading,
      };

      useReflectionStore.setState((state) => {
        const updatedReflections = state.reflections.map((r) =>
          r.id === reflectionId
            ? ({ ...r, is_finished_reading: isFinishedReading } as any)
            : r
        );

        const updatedCurrent =
          state.currentReflection?.id === reflectionId
            ? ({
                ...state.currentReflection,
                is_finished_reading: isFinishedReading,
              } as any)
            : state.currentReflection;

        return {
          reflections: updatedReflections,
          currentReflection: updatedCurrent,
        };
      });

      queryClient.invalidateQueries({ queryKey: [FINISHED_READING_KEY] });
    },
  });

  return {
    isUpdating: mutation.isPending,
    error: mutation.error,
    updateFinishedReading: async (params) => {
      await mutation.mutateAsync(params);
    },
  };
}
