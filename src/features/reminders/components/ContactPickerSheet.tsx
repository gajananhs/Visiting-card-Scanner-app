import { Check, Users } from 'lucide-react-native';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { Avatar, BottomSheet, EmptyState, SearchBar, Text } from '@/components/ui';
import { contactsRepo } from '@/db';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { displayName } from '@/lib/strings';
import { useTheme } from '@/theme';
import type { ContactListItem } from '@/types/models';

export interface ContactPickerSheetProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (contact: ContactListItem) => void;
  title?: string;
  /** Contacts already chosen (shown with a check mark). */
  selectedIds?: string[];
  /** Keep the sheet open after a selection (multi-select). */
  multiple?: boolean;
}

/** Searchable contact chooser in a bottom sheet. */
export function ContactPickerSheet({
  visible,
  onClose,
  onSelect,
  title = 'Choose a contact',
  selectedIds = [],
  multiple,
}: ContactPickerSheetProps) {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const { data } = useLiveQuery(
    () => (visible ? contactsRepo.listContacts({ search: query, sort: 'name', limit: 100 }) : Promise.resolve([])),
    [query, visible],
    ['contacts'],
  );
  const selected = new Set(selectedIds);

  return (
    <BottomSheet visible={visible} onClose={onClose} title={title}>
      <SearchBar value={query} onChangeText={setQuery} placeholder="Search name, company, phone" />
      <FlatList
        data={data ?? []}
        keyExtractor={(c) => c.id}
        keyboardShouldPersistTaps="handled"
        style={styles.list}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <EmptyState compact icon={Users} title={query ? 'No matches' : 'No contacts yet'} message={query ? undefined : 'Scan or add a contact first.'} />
        }
        renderItem={({ item }) => {
          const isSelected = selected.has(item.id);
          return (
            <Pressable
              onPress={() => {
                onSelect(item);
                if (!multiple) onClose();
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`${displayName(item)}${item.company ? `, ${item.company}` : ''}`}
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: pressed ? theme.colors.surfacePressed : 'transparent', borderRadius: theme.radii.md },
              ]}
            >
              <Avatar name={displayName(item)} uri={item.avatarUri ?? item.thumbnailUri} size={38} />
              <View style={styles.body}>
                <Text variant="callout" weight="medium" numberOfLines={1}>
                  {displayName(item)}
                </Text>
                {item.company || item.jobTitle ? (
                  <Text variant="footnote" color="textSecondary" numberOfLines={1}>
                    {[item.jobTitle, item.company].filter(Boolean).join(' · ')}
                  </Text>
                ) : null}
              </View>
              {isSelected ? <Check size={18} color={theme.colors.accent} strokeWidth={2.6} /> : null}
            </Pressable>
          );
        }}
      />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  list: { maxHeight: 420, marginTop: 10 },
  listContent: { paddingBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 6, minHeight: 56 },
  body: { flex: 1, gap: 1 },
});
