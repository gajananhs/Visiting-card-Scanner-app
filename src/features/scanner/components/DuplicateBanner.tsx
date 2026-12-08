import { Users } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Avatar, Button, Card, Text } from '@/components/ui';
import type { DuplicateMatch } from '@/features/duplicates';
import { displayName } from '@/lib/strings';
import { useTheme } from '@/theme';

const REASON_TEXT: Record<DuplicateMatch['reasons'][number], string> = {
  phone: 'same phone number',
  email: 'same email',
  name_company: 'same name and company',
  name: 'same name',
};

export function DuplicateBanner({
  match,
  mergeSelected,
  onMerge,
  onKeepSeparate,
  onView,
}: {
  match: DuplicateMatch;
  mergeSelected: boolean;
  onMerge: () => void;
  onKeepSeparate: () => void;
  onView: () => void;
}) {
  const theme = useTheme();
  const c = match.contact;
  const reasons = match.reasons.map((r) => REASON_TEXT[r]).join(', ');
  return (
    <Card style={[styles.card, { borderColor: mergeSelected ? theme.colors.accent : theme.colors.warning }]} padded>
      <View style={styles.row}>
        <View style={[styles.icon, { backgroundColor: theme.colors.warningSoft }]}>
          <Users size={16} color={theme.colors.warning} />
        </View>
        <View style={styles.flex}>
          <Text variant="subhead" weight="semibold">
            {mergeSelected ? 'Will update the existing contact' : 'You may already have this contact'}
          </Text>
          <Text variant="footnote" color="textSecondary">
            Matched by {reasons}
          </Text>
        </View>
      </View>
      <View style={[styles.existing, { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radii.md }]}>
        <Avatar name={displayName(c)} uri={c.avatarUri} size={36} />
        <View style={styles.flex}>
          <Text variant="subhead" weight="semibold" numberOfLines={1}>
            {displayName(c)}
          </Text>
          <Text variant="footnote" color="textSecondary" numberOfLines={1}>
            {[c.jobTitle, c.company].filter(Boolean).join(' · ') || c.phones[0]?.value || c.emails[0]?.value || ' '}
          </Text>
        </View>
        <Button label="View" variant="ghost" size="sm" onPress={onView} />
      </View>
      <View style={styles.actions}>
        {mergeSelected ? (
          <Button label="Save as new contact instead" variant="secondary" size="sm" onPress={onKeepSeparate} fullWidth />
        ) : (
          <>
            <Button label="Update existing" variant="primary" size="sm" onPress={onMerge} style={styles.flex} />
            <Button label="Keep both" variant="secondary" size="sm" onPress={onKeepSeparate} style={styles.flex} />
          </>
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12, borderWidth: 1 },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  existing: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 },
  actions: { flexDirection: 'row', gap: 8 },
});
