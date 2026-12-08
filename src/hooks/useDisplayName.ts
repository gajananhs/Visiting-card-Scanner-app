import { useAuthStore } from '@/stores/authStore';
import { useSettingsStore } from '@/stores/settingsStore';

/** The user's name: account profile when signed in, otherwise the local name from onboarding. */
export function useDisplayName(): string {
  const user = useAuthStore((s) => s.user);
  const local = useSettingsStore((s) => s.localDisplayName);
  const meta = (user?.user_metadata ?? {}) as { full_name?: string };
  return (meta.full_name || local || '').trim();
}
