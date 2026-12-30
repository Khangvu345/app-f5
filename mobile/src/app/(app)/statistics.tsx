import { useLocalSearchParams } from 'expo-router';

import { StatisticsScreen } from '@/features/statistics/components/StatisticsScreen';

export default function StatisticsRoute() {
  const { occurrence } = useLocalSearchParams<{ occurrence?: string }>();
  return <StatisticsScreen key={occurrence ?? 'annual'} occurrenceId={occurrence} />;
}
