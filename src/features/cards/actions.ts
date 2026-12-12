import { router } from 'expo-router';

import { cardsRepo } from '@/db';
import { haptics } from '@/lib/haptics';
import { actionSheet, confirm } from '@/stores/dialogStore';
import { toast } from '@/stores/toastStore';
import type { DigitalCard } from '@/types/models';

import { duplicateCard } from './service';

/** Opens the dedicated Create New Card flow (template → details → preview). Nothing is saved until the user confirms. */
export function addCardFlow(): void {
  router.push('/cards/new');
}

/** Asks for confirmation, then deletes one card. Other cards are untouched. */
export async function deleteCardFlow(card: DigitalCard): Promise<boolean> {
  const ok = await confirm({
    title: 'Delete this card?',
    message: 'Its public link stops working immediately. Contacts you have collected are not affected.',
    confirmLabel: 'Delete',
    destructive: true,
  });
  if (!ok) return false;
  await cardsRepo.deleteCard(card.id);
  toast.show('Card deleted');
  return true;
}

export async function setLinkActive(card: DigitalCard, active: boolean): Promise<void> {
  if (!active) {
    const ok = await confirm({
      title: 'Turn off the public link?',
      message:
        'People who open your link or scan its QR code will see “card unavailable”. You can turn it back on any time — the link stays the same.',
      confirmLabel: 'Turn off',
    });
    if (!ok) return;
  }
  await cardsRepo.setCardActive(card.id, active);
  haptics.success();
  toast.success(active ? 'Public link is on' : 'Public link is off');
}

/** "More" menu for a card. */
export async function openCardMenu(card: DigitalCard): Promise<void> {
  const choice = await actionSheet({
    title: card.label || 'Card',
    options: [
      ...(!card.isPrimary ? [{ label: 'Make primary card', value: 'primary', description: 'Shown first and used for quick sharing' }] : []),
      card.isActive
        ? { label: 'Turn off public link', value: 'deactivate', description: 'Stop showing this card at its link' }
        : { label: 'Turn on public link', value: 'activate', description: 'Show this card at its link again' },
      { label: 'Get a new link', value: 'regenerate', description: 'Old links and printed QR codes stop working' },
      { label: 'Duplicate', value: 'duplicate' },
      { label: 'Delete card', value: 'delete', destructive: true },
    ],
  });
  switch (choice) {
    case 'primary':
      await cardsRepo.setPrimaryCard(card.id);
      toast.success('Primary card updated');
      break;
    case 'activate':
      await setLinkActive(card, true);
      break;
    case 'deactivate':
      await setLinkActive(card, false);
      break;
    case 'regenerate': {
      const ok = await confirm({
        title: 'Get a new link?',
        message:
          'Your card gets a new address. Anyone using the old link — or a QR code you printed or shared — will no longer reach it.',
        confirmLabel: 'Get new link',
        destructive: true,
      });
      if (!ok) return;
      await cardsRepo.regenerateSlug(card.id);
      haptics.success();
      toast.success('New link created');
      break;
    }
    case 'duplicate': {
      const id = await duplicateCard(card);
      router.push({ pathname: '/cards/[id]/edit', params: { id } });
      break;
    }
    case 'delete':
      await deleteCardFlow(card);
      break;
    default:
      break;
  }
}
