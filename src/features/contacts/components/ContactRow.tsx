import { Star } from 'lucide-react-native';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar, Badge, Text } from '@/components/ui';
import { FollowUpBadge } from '@/features/followups/components/FollowUpBadge';
import { followUpStatusMeta } from '@/features/followups/status';
import { LEAD_STATUS_LABELS, LEAD_STATUS_TONE } from '@/features/leads/status';
import { displayName } from '@/lib/strings';
import { useTheme } from '@/theme';
import type { ContactListItem } from '@/types/models';

import { LeadBadge } from './LeadBadge';

export interface ContactRowProps {
  contact: ContactListItem;
  onPress: (contact: ContactListItem) => void;
  onLongPress?: (contact: ContactListItem) => void;
  /** Visual selection (e.g. picking a merge target). */
  selected?: boolean;
}

/** One row in the contacts list: avatar / card thumbnail, name, role, tags and status. */
export const ContactRow = memo(function ContactRow({ contact: c, onPress, onLongPress, selected }: ContactRowProps) {
  const theme = useTheme();
  const name = displayName(c);
  const subtitle = [c.jobTitle, c.fullName ? c.company : ''].filter(Boolean).join(' · ');
  const image = c.avatarUri ?? c.thumbnailUri;

  return (
    <Pressable
      onPress={() => onPress(c)}
      onLongPress={onLongPress ? () => onLongPress(c) : undefined}
      accessibilityRole="button"
      accessibilityLabel={[
        name,
        subtitle,
        c.leadStatus !== 'new' ? LEAD_STATUS_LABELS[c.leadStatus] : '',
        c.followUpStatus ? `follow-up ${followUpStatusMeta(c.followUpStatus).label}` : '',
        c.isFavorite ? 'favourite' : '',
      ]
        .filter(Boolean)
        .join(', ')}
      accessibilityState={{ selected: !!selected }}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: selected ? theme.colors.accentSoft : pressed ? theme.colors.surfacePressed : 'transparent',
        },
      ]}
    >
      <Avatar name={name} uri={image} size={46} square={!c.avatarUri && !!c.thumbnailUri} />
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text variant="callout" weight="semibold" numberOfLines={1} style={styles.flexShrink}>
            {name}
          </Text>
          {c.isFavorite ? <Star size={13} color={theme.colors.warning} fill={theme.colors.warning} /> : null}
        </View>
        {subtitle ? (
          <Text variant="footnote" color="textSecondary" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
        {c.tags.length ? (
          <View style={styles.tags}>
            {c.tags.slice(0, 3).map((t) => (
              <View key={t.id} style={styles.tag}>
                <View style={[styles.dot, { backgroundColor: t.color }]} />
                <Text variant="caption" color="textTertiary" numberOfLines={1}>
                  {t.name}
                </Text>
              </View>
            ))}
            {c.tags.length > 3 ? (
              <Text variant="caption" color="textTertiary">
                +{c.tags.length - 3}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
      <View style={styles.badges}>
        {c.leadStatus !== 'new' ? <Badge label={LEAD_STATUS_LABELS[c.leadStatus]} tone={LEAD_STATUS_TONE[c.leadStatus]} /> : null}
        <FollowUpBadge status={c.followUpStatus} nextFollowUpAt={c.followUpNextAt} hidePending />
        <LeadBadge rating={c.leadRating} compact />
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 10, minHeight: 66 },
  body: { flex: 1, gap: 2 },
  badges: { alignItems: 'flex-end', gap: 4 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  flexShrink: { flexShrink: 1 },
  tags: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 3 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: 110 },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
