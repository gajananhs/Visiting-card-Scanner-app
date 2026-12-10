import { getLocales } from 'expo-localization';
import { BellRing, Banknote, TrendingUp } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge, BottomSheet, Button, ListGroup, ListRow, SegmentedControl, Text, TextField } from '@/components/ui';
import { contactsRepo } from '@/db';
import { dueLabel, formatDay } from '@/lib/dates';
import { haptics } from '@/lib/haptics';
import { actionSheet } from '@/stores/dialogStore';
import { toast } from '@/stores/toastStore';
import type { Contact, LeadRating, LeadStatus } from '@/types/models';

import { formatDeal, parseDealInput } from '../format';
import { LEAD_STATUSES, LEAD_STATUS_HINTS, LEAD_STATUS_LABELS, LEAD_STATUS_TONE, PRIORITY_LABELS } from '../status';

type PriorityOption = LeadRating | 'none';

export function deviceCurrency(): string {
  try {
    return getLocales()[0]?.currencyCode ?? '';
  } catch {
    return '';
  }
}

/** Opens the status picker and saves the choice. Shared by the contact screen and event lists. */
export async function pickLeadStatus(contactId: string, current: LeadStatus): Promise<void> {
  const choice = await actionSheet({
    title: 'Lead status',
    options: LEAD_STATUSES.map((s) => ({
      label: s === current ? `${LEAD_STATUS_LABELS[s]} ✓` : LEAD_STATUS_LABELS[s],
      value: s,
      description: LEAD_STATUS_HINTS[s],
    })),
  });
  if (!choice || choice === current) return;
  haptics.selection();
  await contactsRepo.setLeadStatus(contactId, choice as LeadStatus);
}

export function LeadStatusBadge({ status }: { status: LeadStatus }) {
  return <Badge label={LEAD_STATUS_LABELS[status]} tone={LEAD_STATUS_TONE[status]} />;
}

/**
 * Status, priority, deal value and next follow-up for one contact.
 * The next follow-up is the earliest pending reminder; it is not stored.
 */
export function LeadPanel({
  contact,
  nextFollowUp,
  onAddFollowUp,
  onOpenFollowUp,
}: {
  contact: Contact;
  nextFollowUp: { id: string; dueAt: string } | null;
  onAddFollowUp: () => void;
  onOpenFollowUp: (id: string) => void;
}) {
  const [dealOpen, setDealOpen] = useState(false);
  const due = nextFollowUp ? dueLabel(nextFollowUp.dueAt) : null;

  return (
    <View style={styles.wrap}>
      <ListGroup>
        <ListRow
          icon={TrendingUp}
          title="Status"
          subtitle={contact.statusChangedAt ? `Since ${formatDay(contact.statusChangedAt)}` : LEAD_STATUS_HINTS[contact.leadStatus]}
          trailing={<LeadStatusBadge status={contact.leadStatus} />}
          chevron
          onPress={() => void pickLeadStatus(contact.id, contact.leadStatus)}
        />
        <ListRow
          icon={Banknote}
          title="Deal value"
          value={contact.dealValue !== null ? formatDeal(contact.dealValue, contact.dealCurrency) : 'Add'}
          chevron
          onPress={() => setDealOpen(true)}
        />
        <ListRow
          icon={BellRing}
          title="Next follow-up"
          subtitle={due ? due.label : 'None scheduled'}
          value={due ? undefined : 'Add'}
          trailing={due?.overdue ? <Badge label="Overdue" tone="danger" /> : undefined}
          chevron
          onPress={() => (nextFollowUp ? onOpenFollowUp(nextFollowUp.id) : onAddFollowUp())}
        />
      </ListGroup>

      <View style={styles.priority}>
        <Text variant="footnote" color="textSecondary">
          Priority
        </Text>
        <SegmentedControl<PriorityOption>
          options={[
            { label: 'None', value: 'none' },
            { label: PRIORITY_LABELS.hot, value: 'hot' },
            { label: PRIORITY_LABELS.warm, value: 'warm' },
            { label: PRIORITY_LABELS.cold, value: 'cold' },
          ]}
          value={contact.leadRating ?? 'none'}
          onChange={(v) => void contactsRepo.setLeadRating(contact.id, v === 'none' ? null : v)}
        />
      </View>

      <DealSheet visible={dealOpen} onClose={() => setDealOpen(false)} contact={contact} />
    </View>
  );
}

function DealSheet({ visible, onClose, contact }: { visible: boolean; onClose: () => void; contact: Contact }) {
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setAmount(contact.dealValue !== null ? String(contact.dealValue) : '');
      setCurrency(contact.dealCurrency || deviceCurrency());
      setError(undefined);
    }
  }

  const save = async () => {
    const value = parseDealInput(amount);
    if (value !== null && Number.isNaN(value)) {
      setError('Enter an amount like 150000 or 1,50,000.50');
      return;
    }
    const code = currency.trim().toUpperCase();
    if (code && !/^[A-Z]{3}$/.test(code)) {
      setError('Use a 3-letter currency code such as INR or USD.');
      return;
    }
    try {
      await contactsRepo.setDealValue(contact.id, value, code);
      haptics.success();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save the deal value');
    }
  };

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Deal value" subtitle="Expected value of this lead">
      <View style={styles.sheet}>
        <TextField
          label="Amount"
          value={amount}
          onChangeText={(t) => {
            setAmount(t);
            setError(undefined);
          }}
          keyboardType="decimal-pad"
          placeholder="e.g. 150000"
          error={error}
          autoFocus
        />
        <TextField
          label="Currency"
          value={currency}
          onChangeText={(t) => setCurrency(t.toUpperCase())}
          autoCapitalize="characters"
          maxLength={3}
          placeholder="INR"
        />
        <View style={styles.buttons}>
          {contact.dealValue !== null ? (
            <Button
              label="Clear"
              variant="secondary"
              onPress={() => {
                void contactsRepo.setDealValue(contact.id, null, '').then(onClose);
              }}
            />
          ) : null}
          <View style={styles.flex}>
            <Button label="Save" onPress={() => void save()} fullWidth />
          </View>
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  priority: { gap: 8 },
  sheet: { gap: 14 },
  buttons: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
});
