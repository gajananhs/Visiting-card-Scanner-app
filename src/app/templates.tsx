import { FileText, Lock, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import {
  BottomSheet,
  Button,
  Chip,
  GroupLabel,
  IconButton,
  ListGroup,
  ListRow,
  Screen,
  ScreenHeader,
  SegmentedControl,
  Text,
  TextField,
} from '@/components/ui';
import { templatesRepo } from '@/db';
import { BUILTIN_TEMPLATES, PLACEHOLDERS } from '@/features/messages/templates';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { haptics } from '@/lib/haptics';
import { actionSheet, confirm } from '@/stores/dialogStore';
import { toast } from '@/stores/toastStore';
import type { MessageTemplate, TemplateChannel } from '@/types/models';

const CHANNEL_LABELS: Record<TemplateChannel, string> = { any: 'WhatsApp & email', whatsapp: 'WhatsApp', email: 'Email' };

type Draft = { id: string | null; name: string; channel: TemplateChannel; subject: string; body: string };

export default function TemplatesScreen() {
  const { data: own = [] } = useLiveQuery(() => templatesRepo.listTemplates(), [], ['message_templates']);
  const [draft, setDraft] = useState<Draft | null>(null);

  const openTemplate = async (t: MessageTemplate, builtin: boolean) => {
    if (builtin) {
      const choice = await actionSheet({
        title: t.name,
        message: t.body,
        options: [{ label: 'Make an editable copy', value: 'copy' }],
      });
      if (choice === 'copy') setDraft({ id: null, name: `${t.name} (copy)`, channel: t.channel, subject: t.subject, body: t.body });
      return;
    }
    setDraft({ id: t.id, name: t.name, channel: t.channel, subject: t.subject, body: t.body });
  };

  return (
    <Screen
      header={
        <ScreenHeader
          title="Message templates"
          back="close"
          right={
            <IconButton
              icon={Plus}
              accessibilityLabel="New template"
              onPress={() => setDraft({ id: null, name: '', channel: 'any', subject: '', body: '' })}
            />
          }
        />
      }
    >
      <Text variant="subhead" color="textSecondary" style={styles.intro}>
        Placeholders such as {'{first_name}'} are filled in from the contact and your digital card. You always review the
        text before sending.
      </Text>

      <GroupLabel title="Your templates" />
      {own.length ? (
        <ListGroup>
          {own.map((t) => (
            <ListRow
              key={t.id}
              icon={FileText}
              title={t.name}
              subtitle={`${CHANNEL_LABELS[t.channel]} · ${t.body.split('\n')[0]}`}
              numberOfLines={1}
              chevron
              onPress={() => void openTemplate(t, false)}
            />
          ))}
        </ListGroup>
      ) : (
        <Text variant="subhead" color="textTertiary" style={styles.empty}>
          None yet. Tap + to write one, or copy a built-in template below.
        </Text>
      )}

      <GroupLabel title="Built in" style={styles.spaced} />
      <ListGroup>
        {BUILTIN_TEMPLATES.map((t) => (
          <ListRow
            key={t.id}
            icon={Lock}
            title={t.name}
            subtitle={t.body.split('\n')[0]}
            numberOfLines={1}
            onPress={() => void openTemplate(t, true)}
          />
        ))}
      </ListGroup>

      <TemplateSheet draft={draft} onClose={() => setDraft(null)} />
    </Screen>
  );
}

function TemplateSheet({ draft, onClose }: { draft: Draft | null; onClose: () => void }) {
  const [value, setValue] = useState<Draft | null>(draft);
  const [saving, setSaving] = useState(false);
  const [prev, setPrev] = useState(draft);
  if (draft !== prev) {
    setPrev(draft);
    setValue(draft);
  }
  if (!value) return <BottomSheet visible={false} onClose={onClose}>{null}</BottomSheet>;

  const set = (patch: Partial<Draft>) => setValue({ ...value, ...patch });

  const save = async () => {
    setSaving(true);
    try {
      const input = { name: value.name, channel: value.channel, subject: value.subject, body: value.body };
      if (value.id) await templatesRepo.updateTemplate(value.id, input);
      else await templatesRepo.createTemplate(input);
      haptics.success();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save the template');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!value.id) return;
    if (!(await confirm({ title: 'Delete this template?', confirmLabel: 'Delete', destructive: true }))) return;
    await templatesRepo.deleteTemplate(value.id);
    onClose();
  };

  return (
    <BottomSheet visible={!!draft} onClose={onClose} title={value.id ? 'Edit template' : 'New template'}>
      <ScrollView style={styles.sheet} contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
        <TextField label="Name" value={value.name} onChangeText={(t) => set({ name: t })} maxLength={80} placeholder="e.g. After the demo" />
        <SegmentedControl<TemplateChannel>
          options={[
            { label: 'Both', value: 'any' },
            { label: 'WhatsApp', value: 'whatsapp' },
            { label: 'Email', value: 'email' },
          ]}
          value={value.channel}
          onChange={(c) => set({ channel: c })}
        />
        {value.channel !== 'whatsapp' ? (
          <TextField label="Email subject" value={value.subject} onChangeText={(t) => set({ subject: t })} maxLength={200} />
        ) : null}
        <TextField
          label="Message"
          value={value.body}
          onChangeText={(t) => set({ body: t })}
          multiline
          maxLength={4000}
          containerStyle={styles.body}
        />
        <View style={styles.chips}>
          {PLACEHOLDERS.map((p) => (
            <Chip
              key={p.key}
              label={`{${p.key}}`}
              size="sm"
              onPress={() => set({ body: `${value.body}${value.body && !/\s$/.test(value.body) ? ' ' : ''}{${p.key}}` })}
            />
          ))}
        </View>
      </ScrollView>
      <View style={styles.buttons}>
        {value.id ? <Button label="Delete" variant="dangerSoft" onPress={() => void remove()} /> : null}
        <View style={styles.flex}>
          <Button label="Save" fullWidth loading={saving} onPress={() => void save()} />
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  intro: { marginBottom: 16 },
  empty: { paddingHorizontal: 4 },
  spaced: { marginTop: 22 },
  sheet: { maxHeight: 520 },
  sheetBody: { gap: 14, paddingBottom: 8 },
  body: { minHeight: 140 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  buttons: { flexDirection: 'row', gap: 10, paddingTop: 12 },
  flex: { flex: 1 },
});
