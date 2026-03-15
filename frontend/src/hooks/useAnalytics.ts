import { useQuery } from '@tanstack/react-query';
import { analyticsApi } from '@/lib/api';

export function useAnalyticsSummary(days = 30) {
  return useQuery({
    queryKey: ['analytics-summary', days],
    queryFn: () => analyticsApi.getSummary(days),
    staleTime: 60_000,
  });
}

export function useAnalyticsTrends(
  period: 'hourly' | 'daily' | 'weekly' = 'daily',
  days = 30
) {
  return useQuery({
    queryKey: ['analytics-trends', period, days],
    queryFn: () => analyticsApi.getTrends(period, days),
    staleTime: 60_000,
  });
}

export function useGradeDistribution(days = 7) {
  return useQuery({
    queryKey: ['grade-distribution', days],
    queryFn: () => analyticsApi.getGradeDistribution(days),
  });
}

export function useTopPerformers(days = 30, limit = 10) {
  return useQuery({
    queryKey: ['top-performers', days, limit],
    queryFn: () => analyticsApi.getTopPerformers(days, limit),
  });
}
