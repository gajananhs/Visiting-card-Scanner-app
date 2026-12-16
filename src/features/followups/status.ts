import {
  CircleDashed,
  CircleX,
  Clock,
  MessagesSquare,
  RotateCcw,
  TrendingUp,
  Trophy,
  UserX,
  type LucideIcon,
} from 'lucide-react-native';

import type { BadgeTone } from '@/components/ui';
import { PIPELINE_RANK } from '@/features/leads/status';
import type { LeadStatus } from '@/types/models';

/**
 * Follow-up status: what happened the last time someone contacted the card
 * holder. Separate from the lead pipeline status (contacts.lead_status), which
 * is the sales stage the user sets on their own contacts; recording a
 * follow-up can *suggest* moving the pipeline forward, never backwards.
 *
 * The server keeps the list in `follow_up_statuses`, so new statuses can be
 * added there later. Statuses this app version doesn't know are shown with a
 * neutral badge and the label the server sends.
 */
export const FOLLOW_UP_STATUSES = [
  'pending',
  'discussing',
  'lead',
  'customer',
  'not_interested',
  'wrong_contact',
  'follow_up_required',
] as const;

export type KnownFollowUpStatus = (typeof FOLLOW_UP_STATUSES)[number];
/** A known status, or one added on the server after this app version shipped. */
export type FollowUpStatus = KnownFollowUpStatus | (string & {});

export type FollowUpCategory = 'pending' | 'active' | 'won' | 'closed';

export interface FollowUpStatusMeta {
  key: FollowUpStatus;
  label: string;
  /** Short form for compact badges. */
  short: string;
  hint: string;
  tone: BadgeTone;
  icon: LucideIcon;
  category: FollowUpCategory;
  /** Counted as a conversion in member statistics. */
  isConversion: boolean;
}

const META: Record<KnownFollowUpStatus, Omit<FollowUpStatusMeta, 'key'>> = {
  pending: {
    label: 'Pending',
    short: 'Pending',
    hint: 'No follow-up has been completed yet',
    tone: 'neutral',
    icon: Clock,
    category: 'pending',
    isConversion: false,
  },
  discussing: {
    label: 'Still discussing',
    short: 'Discussing',
    hint: 'Business discussions are ongoing',
    tone: 'info',
    icon: MessagesSquare,
    category: 'active',
    isConversion: false,
  },
  lead: {
    label: 'Converted to lead',
    short: 'Lead',
    hint: 'The contact has become a qualified lead',
    tone: 'accent',
    icon: TrendingUp,
    category: 'won',
    isConversion: true,
  },
  customer: {
    label: 'Converted to customer',
    short: 'Customer',
    hint: 'The contact has become a customer',
    tone: 'success',
    icon: Trophy,
    category: 'won',
    isConversion: true,
  },
  not_interested: {
    label: 'Not interested',
    short: 'Not interested',
    hint: 'The contact is not interested',
    tone: 'danger',
    icon: CircleX,
    category: 'closed',
    isConversion: false,
  },
  wrong_contact: {
    label: 'Wrong contact',
    short: 'Wrong contact',
    hint: 'The details are incorrect or the person is unrelated',
    tone: 'neutral',
    icon: UserX,
    category: 'closed',
    isConversion: false,
  },
  follow_up_required: {
    label: 'Follow-up required',
    short: 'Follow up',
    hint: 'Another follow-up is necessary',
    tone: 'warning',
    icon: RotateCcw,
    category: 'active',
    isConversion: false,
  },
};

export function isKnownFollowUpStatus(v: unknown): v is KnownFollowUpStatus {
  return typeof v === 'string' && (FOLLOW_UP_STATUSES as readonly string[]).includes(v);
}

/** Server-provided labels for statuses added after this version (from event statistics). */
const serverLabels = new Map<string, { label: string; category: FollowUpCategory; isConversion: boolean }>();

export function rememberServerStatuses(
  list: {
    key: string;
    label: string;
    category: string;
    isConversion?: boolean;
  }[],
) {
  for (const s of list) {
    if (isKnownFollowUpStatus(s.key) || !/^[a-z][a-z_]{0,39}$/.test(s.key)) continue;
    const category = (['pending', 'active', 'won', 'closed'] as const).find((c) => c === s.category) ?? 'active';
    serverLabels.set(s.key, {
      label: s.label.slice(0, 60),
      category,
      isConversion: !!s.isConversion,
    });
  }
}

function prettify(key: string): string {
  const words = key.replace(/_/g, ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : 'Unknown';
}

export function followUpStatusMeta(status: FollowUpStatus | null | undefined): FollowUpStatusMeta {
  const key = status || 'pending';
  if (isKnownFollowUpStatus(key)) return { key, ...META[key] };
  const server = serverLabels.get(key);
  const label = server?.label ?? prettify(key);
  return {
    key,
    label,
    short: label,
    hint: '',
    tone: 'neutral',
    icon: CircleDashed,
    category: server?.category ?? 'active',
    isConversion: server?.isConversion ?? false,
  };
}

/** Statuses offered when recording a follow-up. */
export function selectableStatuses(): FollowUpStatusMeta[] {
  return FOLLOW_UP_STATUSES.map((s) => followUpStatusMeta(s));
}

/**
 * The lead pipeline stage a follow-up outcome usually means. Only suggested
 * when it moves the contact further along (never backwards), and only for the
 * user's own contacts; the user can untick it.
 */
const LEAD_STAGE_FOR: Partial<Record<KnownFollowUpStatus, LeadStatus>> = {
  discussing: 'interested',
  lead: 'qualified',
  customer: 'converted',
  not_interested: 'not_interested',
  follow_up_required: 'contacted',
};

export function suggestedLeadStatus(status: FollowUpStatus, current: LeadStatus): LeadStatus | null {
  if (!isKnownFollowUpStatus(status)) return null;
  const target = LEAD_STAGE_FOR[status];
  if (!target || target === current) return null;
  return PIPELINE_RANK[target] > PIPELINE_RANK[current] ? target : null;
}

/** A next follow-up date that has passed, on a contact that is still being worked. */
export function isOverdue(
  current: { status: FollowUpStatus; nextFollowUpAt: string | null } | null | undefined,
  now: number = Date.now(),
): boolean {
  if (!current?.nextFollowUpAt) return false;
  if (followUpStatusMeta(current.status).category === 'closed') return false;
  const t = Date.parse(current.nextFollowUpAt);
  return Number.isFinite(t) && t < now;
}
