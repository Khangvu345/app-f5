import { ReminderSettingsScreen } from '@/features/notifications/components/ReminderSettingsScreen';
import { useAuthStore } from '@/store/auth.store';

export default function ReminderSettingsRoute() {
  const profile = useAuthStore((state) => state.profile);
  return <ReminderSettingsScreen key={profile && `${profile.dbName}:${profile.serverUserId}`} />;
}
