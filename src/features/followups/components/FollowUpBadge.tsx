import { CalendarClock } from 'lucide-react-native';

import { Badge } from '@/components/ui';

import { followUpStatusMeta, isOverdue, type FollowUpStatus } from '../status';

/**
 * Compact follow-up status badge, the same on every screen. In lists the
 * default "Pending" is hidden (`hidePending`) so rows stay quiet until someone
 * has actually followed up; a passed next follow-up date shows "Overdue".
 */
export function FollowUpBadge({
  status,
  nextFollowUpAt,
  hidePending,
  short = true,
}: {
  status: FollowUpStatus | null | undefined;
  nextFollowUpAt?: string | null;
  hidePending?: boolean;
  short?: boolean;
}) {
  const meta = followUpStatusMeta(status);
  if (isOverdue({ status: meta.key, nextFollowUpAt: nextFollowUpAt ?? null })) {
    return <Badge label="Overdue" tone="danger" icon={CalendarClock} accessibilityLabel={`Follow-up overdue, ${meta.label}`} />;
  }
  if (hidePending && meta.key === 'pending') return null;
  return (
    <Badge
      label={short ? meta.short : meta.label}
      tone={meta.tone}
      icon={meta.icon}
      accessibilityLabel={`Follow-up: ${meta.label}`}
    />
  );
}
