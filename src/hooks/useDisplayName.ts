import { useAuthStore } from '@/stores/authStore';
import { useSettingsStore } from '@/stores/settingsStore';

/** The user's name: account profile when signed in, otherwise the local name from onboarding. */
export function useDisplayName(): string {
  const user = useAuthStore((s) => s.user);
  const local = useSettingsStore((s) => s.localDisplayName);
  return (user?.fullName || local || '').trim();
}
