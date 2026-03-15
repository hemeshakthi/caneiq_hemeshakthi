import { useMutation, useQuery } from '@tanstack/react-query';
import { gradingApi } from '@/lib/api';
import { useGradingStore } from '@/store';
import toast from 'react-hot-toast';
import type { SensorReading } from '@/types';

export function useGrading() {
  const { setLastResult, setIsGrading } = useGradingStore();

  const mutation = useMutation({
    mutationFn: gradingApi.predict,
    onMutate: () => setIsGrading(true),
    onSuccess: (data) => {
      setLastResult(data);
      toast.success(`Grade ${data.grade} — ${(data.pol_percentage ?? data.pol_pct ?? 0).toFixed(2)}% Pol`);
    },
    onError: (err: Error) => toast.error(err.message),
    onSettled: () => setIsGrading(false),
  });

  const predict = (payload: SensorReading) => mutation.mutate(payload);

  return {
    predict,
    result: mutation.data,
    isLoading: mutation.isPending,
    error: mutation.error,
  };
}

export function useGradingSessions(page = 1, pageSize = 20, truckId?: string) {
  return useQuery({
    queryKey: ['grading-sessions', page, pageSize, truckId],
    queryFn: () => gradingApi.listSessions(page, pageSize, truckId),
  });
}
