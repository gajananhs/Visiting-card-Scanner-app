import { router } from 'expo-router';

import { sharedContactsRepo } from '@/db';
import { actionSheet, confirm } from '@/stores/dialogStore';
import { toast } from '@/stores/toastStore';

import { cachedSharedEvents, fetchSharedEvents } from './api';

/**
 * Explicitly shares one private contact with a collaborative event the user
 * belongs to. Works offline: the shared copy is queued and uploaded later.
 */
export async function shareContactToEvent(contactId: string): Promise<void> {
  let events = await cachedSharedEvents();
  try {
    events = await fetchSharedEvents();
  } catch {
    // Offline: use the last known list.
  }
  if (!events.length) {
    toast.info('Join or invite people to an event first. Shared events are listed on the Events tab.');
    return;
  }
  const already = new Set(await sharedContactsRepo.eventsSharedTo(contactId));
  const eventId = await actionSheet({
    title: 'Share with which event?',
    message: 'Everyone in the event will see this card’s name, company, designation, phone, email, website, address, lead status and card photo. Your notes, tags and other contacts stay private.',
    options: events.map((e) => ({
      label: e.name,
      value: e.eventId,
      description: already.has(e.eventId)
        ? 'Already shared'
        : `${e.role === 'owner' ? 'Your event' : `By ${e.ownerName || 'the organizer'}`} · ${e.memberCount} members`,
    })),
  });
  if (!eventId) return;
  const event = events.find((e) => e.eventId === eventId);
  if (already.has(eventId)) {
    toast.info('This contact is already shared with that event.');
    return;
  }
  const ok = await confirm({
    title: `Share with ${event?.name ?? 'this event'}?`,
    message: 'Members can see this card until you remove it from the event.',
    confirmLabel: 'Share',
  });
  if (!ok) return;
  try {
    const res = await sharedContactsRepo.shareContactWithEvent(eventId, contactId);
    toast.success(res.alreadyShared ? 'Already shared' : `Shared with ${event?.name ?? 'the event'}`);
    router.push({ pathname: '/events/shared/[id]', params: { id: eventId, tab: 'contacts' } });
  } catch (e) {
    toast.error(e instanceof Error ? e.message : "Couldn't share the contact.");
  }
}
