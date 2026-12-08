import { useLiveQuery } from '@/hooks/useLiveQuery';
import { useAuthStore } from '@/stores/authStore';
import type { DigitalCard } from '@/types/models';

import { cardHasPendingSync, linkStatus, type LinkStatus } from './service';

/** Live link status for a card (reacts to sign-in, edits and sync progress). */
export function useCardLinkStatus(card: DigitalCard | null | undefined): LinkStatus {
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  const { data: pending } = useLiveQuery(
    () => (card ? cardHasPendingSync(card.id) : Promise.resolve(false)),
    [card?.id],
    ['sync_queue', 'digital_cards'],
  );
  if (!card) return 'no-site';
  return linkStatus(card, { signedIn, pending: pending ?? false });
}
