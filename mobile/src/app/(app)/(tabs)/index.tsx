import { HomeScreen } from '@/features/events/components/HomeScreen';
import { OnboardingPermissionPrompt } from '@/features/onboarding/components/OnboardingPermissionPrompt';

export default function HomeRoute() {
  return (
    <>
      <HomeScreen />
      <OnboardingPermissionPrompt />
    </>
  );
}
