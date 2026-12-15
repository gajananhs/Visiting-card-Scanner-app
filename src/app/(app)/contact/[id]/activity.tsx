import { router, useLocalSearchParams } from 'expo-router';
import { Mail, MessageCircle, MessageSquare, Phone, Users } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Chip, GroupLabel, ListGroup, Screen, ScreenHeader, Text, TextField, ToggleRow } from '@/components/ui';
import { contactsRepo, getDatabase, notesRepo } from '@/db';
import { MODAL_EDGES, useContact } from '@/features/contacts/hooks';
import { DateTimeField } from '@/features/reminders/components/DateTimeField';
import { haptics } from '@/lib/haptics';
import { displayName } from '@/lib/strings';
import { toast } from '@/stores/toastStore';
import type { InteractionType } from '@/types/models';

/** Things a person did themselves and wants on the timeline. Nothing here is sent anywhere. */
const KINDS: { type: InteractionType; label: string; icon: typeof Phone; placeholder: string }[] = [
  { type: 'call', label: 'Call', icon: Phone, placeholder: 'e.g. Discussed pricing, asked for a demo next week' },
  { type: 'meeting', label: 'Meeting', icon: Users, placeholder: 'e.g. Visited their office, met the purchase team' },
  { type: 'email', label: 'Email', icon: Mail, placeholder: 'e.g. Sent the brochure and price list' },
  { type: 'whatsapp', label: 'WhatsApp', icon: MessageCircle, placeholder: 'e.g. Shared product photos' },
  { type: 'message', label: 'Other', icon: MessageSquare, placeholder: 'What happened?' },
];

export default function LogActivityScreen() {
  const { id, type: typeParam } = useLocalSearchParams<{ id: string; type?: string }>();
  const { data: contact } = useContact(id);
  const [type, setType] = useState<InteractionType>(
    KINDS.find((k) => k.type === typeParam)?.type ?? 'call',
  );
  const [summary, setSummary] = useState('');
  const [when, setWhen] = useState(() => new Date());
  const [markContacted, setMarkContacted] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const kind = KINDS.find((k) => k.type === type) ?? KINDS[0];
  const isNewLead = contact?.leadStatus === 'new';

  const save = async () => {
    const text = summary.trim();
    if (!text) {
      setError('Add a short summary');
      return;
    }
    if (text.length > 1000) {
      setError('Keep it under 1000 characters');
      return;
    }
    if (when.getTime() > Date.now() + 5 * 60_000) {
      setError('Activities are things that already happened. Use a follow-up for future plans.');
      return;
    }
    setSaving(true);
    try {
      const label = kind.type === 'message' ? text : `${kind.label}: ${text}`;
      await notesRepo.logInteraction(id, type, label, getDatabase(), when.toISOString());
      if (isNewLead && markContacted) await contactsRepo.setLeadStatus(id, 'contacted');
      haptics.success();
      toast.success('Activity logged');
      router.back();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not log the activity');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen
      edges={MODAL_EDGES}
      keyboard
      header={<ScreenHeader title="Log activity" subtitle={contact ? displayName(contact) : undefined} back="close" />}
      footer={<Button label="Save to timeline" onPress={() => void save()} loading={saving} fullWidth size="lg" />}
    >
      <View style={styles.form}>
        <View>
          <GroupLabel title="What happened" />
          <View style={styles.chips}>
            {KINDS.map((k) => (
              <Chip key={k.type} label={k.label} icon={k.icon} selected={type === k.type} onPress={() => setType(k.type)} />
            ))}
          </View>
        </View>

        <TextField
          label="Summary"
          value={summary}
          onChangeText={(t) => {
            setSummary(t);
            setError(undefined);
          }}
          placeholder={kind.placeholder}
          multiline
          autoFocus
          error={error}
        />

        <DateTimeField label="When" value={when} onChange={(d) => d && setWhen(d)} />

        {isNewLead ? (
          <ListGroup>
            <ToggleRow
              title="Mark as Contacted"
              subtitle="This lead is still New"
              value={markContacted}
              onValueChange={setMarkContacted}
            />
          </ListGroup>
        ) : null}

        <Text variant="caption" color="textTertiary">
          This only records what you did. Event Card Scanner does not send calls, emails or messages for you.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 20, paddingTop: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
