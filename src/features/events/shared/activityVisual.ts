import {
  Activity,
  Ban,
  CalendarClock,
  CircleCheck,
  CircleX,
  Clock,
  LogOut,
  Pencil,
  ScanLine,
  Send,
  Share2,
  Trash2,
  TrendingUp,
  Trophy,
  UserMinus,
  UserPlus,
  UsersRound,
  type LucideIcon,
} from 'lucide-react-native';

import type { BadgeTone } from '@/components/ui/Badge';
import { followUpStatusMeta } from '@/features/followups/status';

import type { EventActivity } from './types';

/** Icon and colour of one activity entry: what happened, at a glance. */
export function activityVisual(a: Pick<EventActivity, 'kind' | 'details'>): {
  icon: LucideIcon;
  tone: BadgeTone;
} {
  switch (a.kind) {
    case 'member_joined':
      return { icon: UserPlus, tone: 'success' };
    case 'invitation_created':
      return { icon: Send, tone: 'info' };
    case 'invitation_revoked':
      return { icon: Ban, tone: 'neutral' };
    case 'member_removed':
      return { icon: UserMinus, tone: 'danger' };
    case 'member_left':
      return { icon: LogOut, tone: 'neutral' };
    case 'event_shared':
      return { icon: UsersRound, tone: 'accent' };
    case 'event_updated':
    case 'contact_updated':
      return { icon: Pencil, tone: 'neutral' };
    case 'contact_scanned':
      return { icon: ScanLine, tone: 'accent' };
    case 'contact_shared':
      return { icon: Share2, tone: 'accent' };
    case 'contact_removed':
      return { icon: Trash2, tone: 'danger' };
    case 'lead_converted':
      return { icon: TrendingUp, tone: 'accent' };
    case 'customer_converted':
      return { icon: Trophy, tone: 'success' };
    case 'follow_up_scheduled':
      return { icon: CalendarClock, tone: 'warning' };
    case 'follow_up_recorded':
    case 'follow_up_status_changed': {
      const status = a.details.status ?? 'pending';
      if (status === 'pending') return { icon: Clock, tone: 'neutral' };
      if (status === 'not_interested') return { icon: CircleX, tone: 'danger' };
      if (a.kind === 'follow_up_recorded') return { icon: CircleCheck, tone: 'success' };
      const meta = followUpStatusMeta(status);
      return { icon: meta.icon, tone: meta.tone };
    }
    default:
      return { icon: Activity, tone: 'neutral' };
  }
}
