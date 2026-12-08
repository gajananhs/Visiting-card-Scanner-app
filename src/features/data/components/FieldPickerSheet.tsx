import { Check } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet } from 'react-native';

import { BottomSheet, Text } from '@/components/ui';
import { useTheme } from '@/theme';

import { IMPORT_FIELD_LABELS, type ImportField } from '../csv';

const GROUPS: { title: string; fields: ImportField[] }[] = [
  { title: 'Name', fields: ['fullName', 'firstName', 'middleName', 'lastName', 'prefix'] },
  { title: 'Work', fields: ['jobTitle', 'company', 'department'] },
  { title: 'Phone', fields: ['phone.mobile', 'phone.work', 'phone.home', 'phone.other', 'phone.fax'] },
  { title: 'Email & web', fields: ['email.work', 'email.personal', 'email.other', 'website', 'linkedin', 'twitter', 'instagram', 'facebook'] },
  { title: 'Address', fields: ['street', 'city', 'state', 'postalCode', 'country', 'addressText'] },
  { title: 'Other', fields: ['notes', 'tags', 'metAt', 'leadRating'] },
];

export function FieldPickerSheet({
  visible,
  column,
  value,
  onClose,
  onSelect,
}: {
  visible: boolean;
  column: string;
  value: ImportField | null;
  onClose: () => void;
  onSelect: (field: ImportField | null) => void;
}) {
  const theme = useTheme();
  const option = (field: ImportField | null, label: string) => {
    const selected = field === value;
    return (
      <Pressable
        key={field ?? 'none'}
        onPress={() => {
          onSelect(field);
          onClose();
        }}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={label}
        style={({ pressed }) => [
          styles.option,
          {
            backgroundColor: pressed ? theme.colors.surfacePressed : selected ? theme.colors.accentSoft : 'transparent',
            borderRadius: theme.radii.md,
          },
        ]}
      >
        <Text variant="callout" weight={selected ? 'semibold' : 'regular'} color={selected ? 'accent' : 'text'} style={styles.flex}>
          {label}
        </Text>
        {selected ? <Check size={18} color={theme.colors.accent} strokeWidth={2.6} /> : null}
      </Pressable>
    );
  };

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Import column as…" subtitle={`“${column}”`}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        {option(null, "Don't import this column")}
        {GROUPS.map((g) => [
          <Text key={`h-${g.title}`} variant="overline" color="textTertiary" style={styles.group}>
            {g.title}
          </Text>,
          ...g.fields.map((f) => option(f, IMPORT_FIELD_LABELS[f])),
        ])}
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  scroll: { maxHeight: 460 },
  content: { paddingBottom: 12 },
  flex: { flex: 1 },
  group: { marginTop: 14, marginBottom: 4, paddingHorizontal: 10 },
  option: { flexDirection: 'row', alignItems: 'center', minHeight: 46, paddingHorizontal: 12 },
});
