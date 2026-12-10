import { Building2 } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { BottomSheet, Button, Chip, GroupLabel } from '@/components/ui';
import { contactsRepo } from '@/db';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { actionSheet } from '@/stores/dialogStore';
import type { LeadRating } from '@/types/models';

import {
  CAPTURED_LABELS,
  EMPTY_LEAD_FILTERS,
  FOLLOW_UP_LABELS,
  type CapturedRange,
  type FollowUpFilter,
  type LeadFilters,
} from '../filters';
import { LEAD_STATUSES, LEAD_STATUS_LABELS, PRIORITY_LABELS } from '../status';

const PRIORITIES: (LeadRating | 'none')[] = ['hot', 'warm', 'cold', 'none'];

/** Combinable lead filters for the contact list. Changes apply when the person taps Show results. */
export function LeadFilterSheet({
  visible,
  onClose,
  value,
  onApply,
}: {
  visible: boolean;
  onClose: () => void;
  value: LeadFilters;
  onApply: (f: LeadFilters) => void;
}) {
  const [draft, setDraft] = useState<LeadFilters>(value);
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setDraft(value);
  }
  const { data: companies = [] } = useLiveQuery(
    () => (visible ? contactsRepo.listCompanies() : Promise.resolve([])),
    [visible],
    ['contacts'],
  );

  const toggleStatus = (s: (typeof LEAD_STATUSES)[number]) =>
    setDraft((d) => ({
      ...d,
      statuses: d.statuses.includes(s) ? d.statuses.filter((x) => x !== s) : [...d.statuses, s],
    }));

  const chooseCompany = async () => {
    const choice = await actionSheet({
      title: 'Company',
      options: [
        { label: 'Any company', value: '' },
        ...companies.slice(0, 60).map((c) => ({ label: c.company, value: c.company, description: `${c.count}` })),
      ],
    });
    if (choice !== null) setDraft((d) => ({ ...d, company: choice || null }));
  };

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Filter contacts">
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View>
          <GroupLabel title="Status" />
          <View style={styles.chips}>
            {LEAD_STATUSES.map((s) => (
              <Chip key={s} label={LEAD_STATUS_LABELS[s]} selected={draft.statuses.includes(s)} onPress={() => toggleStatus(s)} />
            ))}
          </View>
        </View>

        <View>
          <GroupLabel title="Priority" />
          <View style={styles.chips}>
            {PRIORITIES.map((p) => (
              <Chip
                key={p}
                label={p === 'none' ? 'Not set' : PRIORITY_LABELS[p]}
                selected={draft.priority === p}
                onPress={() => setDraft((d) => ({ ...d, priority: d.priority === p ? null : p }))}
              />
            ))}
          </View>
        </View>

        <View>
          <GroupLabel title="Follow-up" />
          <View style={styles.chips}>
            {(Object.keys(FOLLOW_UP_LABELS) as FollowUpFilter[]).map((k) => (
              <Chip key={k} label={FOLLOW_UP_LABELS[k]} selected={draft.followUp === k} onPress={() => setDraft((d) => ({ ...d, followUp: k }))} />
            ))}
          </View>
        </View>

        <View>
          <GroupLabel title="Captured" />
          <View style={styles.chips}>
            {(Object.keys(CAPTURED_LABELS) as CapturedRange[]).map((k) => (
              <Chip key={k} label={CAPTURED_LABELS[k]} selected={draft.captured === k} onPress={() => setDraft((d) => ({ ...d, captured: k }))} />
            ))}
          </View>
        </View>

        <View>
          <GroupLabel title="Company" />
          <View style={styles.chips}>
            <Chip
              label={draft.company ?? 'Any company'}
              icon={Building2}
              selected={!!draft.company}
              onPress={() => void chooseCompany()}
            />
          </View>
        </View>
      </ScrollView>
      <View style={styles.buttons}>
        <Button label="Reset" variant="secondary" onPress={() => setDraft(EMPTY_LEAD_FILTERS)} />
        <View style={styles.flex}>
          <Button
            label="Show results"
            fullWidth
            onPress={() => {
              onApply(draft);
              onClose();
            }}
          />
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  scroll: { maxHeight: 460 },
  body: { gap: 18, paddingBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  buttons: { flexDirection: 'row', gap: 10, paddingTop: 12 },
  flex: { flex: 1 },
});
