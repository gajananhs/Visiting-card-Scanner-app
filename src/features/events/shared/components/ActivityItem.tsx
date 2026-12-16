import { ListRow, toneColors } from '@/components/ui';
import { formatDateTime, relativeTime } from '@/lib/dates';
import { useTheme } from '@/theme';

import { activityVisual } from '../activityVisual';
import { describeActivity } from '../api';

import type { EventActivity } from '../types';

/** One entry of an event's activity feed: icon, sentence and time. */
export function ActivityItem({
  activity: a,
  myId,
  absoluteTime,
  onPress,
}: {
  activity: EventActivity;
  myId: string | null;
  absoluteTime?: boolean;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const v = activityVisual(a);
  const t = toneColors(theme.colors, v.tone);
  return (
    <ListRow
      title={describeActivity(a, { myId })}
      subtitle={absoluteTime ? `${formatDateTime(a.createdAt)} · ${relativeTime(a.createdAt)}` : relativeTime(a.createdAt)}
      icon={v.icon}
      iconTint={t.fg}
      iconBackground={t.bg}
      numberOfLines={2}
      chevron={!!onPress}
      onPress={onPress}
    />
  );
}
