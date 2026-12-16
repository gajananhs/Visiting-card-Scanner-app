import { subDays } from 'date-fns';

import { contactsRepo, remindersRepo } from '@/db';
import { useLiveQuery } from '@/hooks/useLiveQuery';

export interface HomeData {
  total: number;
  newThisWeek: number;
  reminders: { total: number; dueToday: number; overdue: number };
}

export function useHomeData() {
  const stats = useLiveQuery<HomeData>(
    async () => {
      const [total, newThisWeek, reminders] = await Promise.all([
        contactsRepo.countContacts(),
        contactsRepo.countContactsSince(subDays(new Date(), 7).toISOString()),
        remindersRepo.countPendingReminders(),
      ]);
      return { total, newThisWeek, reminders };
    },
    [],
    ['contacts', 'follow_up_reminders'],
  );
  const recent = useLiveQuery(
    () => contactsRepo.listContacts({ sort: 'recent', limit: 5 }),
    [],
    ['contacts', 'contact_tags', 'contact_card_images', 'contact_follow_ups'],
  );
  const due = useLiveQuery(
    () => remindersRepo.listReminders({ status: 'pending', limit: 3 }),
    [],
    ['follow_up_reminders', 'contacts'],
  );
  return { stats, recent, due };
}
