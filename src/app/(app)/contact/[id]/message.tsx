import { router, useLocalSearchParams } from 'expo-router';
import { FileText, Settings2 } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Button, Chip, GroupLabel, ListGroup, Screen, ScreenHeader, Text, TextField, ToggleRow } from '@/components/ui';
import { cardsRepo, contactsRepo, eventsRepo, notesRepo, templatesRepo } from '@/db';
import { publicCardUrl } from '@/features/cards/payload';
import { emailUrl, openExternal, whatsappUrl } from '@/features/contacts/actions';
import { MODAL_EDGES, useContact } from '@/features/contacts/hooks';
import { whatsappCandidates } from '@/features/contacts/useContactActions';
import { PLACEHOLDERS, firstName, missingValues, renderTemplate, templatesFor, type TemplateValues } from '@/features/messages/templates';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { haptics } from '@/lib/haptics';
import { displayName } from '@/lib/strings';
import { confirm } from '@/stores/dialogStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import type { MessageTemplate } from '@/types/models';

type Channel = 'whatsapp' | 'email';

/**
 * Writes a message from a template and hands it to WhatsApp or the email app.
 * Tessera never sends anything itself: the person sends it there, and only
 * if they confirm they did is it recorded on the timeline.
 */
export default function MessageComposerScreen() {
  const params = useLocalSearchParams<{ id: string; channel?: string }>();
  const id = params.id;
  const channel: Channel = params.channel === 'email' ? 'email' : 'whatsapp';
  const country = useSettingsStore((s) => s.defaultCountry);
  const activeEventId = useSettingsStore((s) => s.activeEventId);
  const { data: contact } = useContact(id);
  const { data: own = [] } = useLiveQuery(() => templatesRepo.listTemplates(), [], ['message_templates']);
  const { data: card } = useLiveQuery(() => cardsRepo.getPrimaryCard(), [], ['digital_cards']);
  const { data: events = [] } = useLiveQuery(() => eventsRepo.eventsForContact(id), [id], ['event_contacts', 'networking_events']);

  const [templateId, setTemplateId] = useState<string | null>(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [recipientIndex, setRecipientIndex] = useState(0);
  const [markContacted, setMarkContacted] = useState(true);
  const [opening, setOpening] = useState(false);

  const templates = templatesFor(channel, own);
  const recipients = useMemo(() => {
    if (!contact) return [] as { label: string; value: string }[];
    return channel === 'whatsapp'
      ? whatsappCandidates(contact.phones).map((p) => ({ label: p.value, value: p.value }))
      : contact.emails.filter((e) => e.value.trim()).map((e) => ({ label: e.value, value: e.value }));
  }, [contact, channel]);
  const recipient = recipients[Math.min(recipientIndex, recipients.length - 1)];

  const values: TemplateValues = useMemo(() => {
    const event = events.find((e) => e.id === activeEventId) ?? events[0];
    return {
      first_name: contact ? firstName(contact.fullName, contact.firstName) : '',
      name: contact ? displayName(contact) : '',
      company: contact?.company ?? '',
      event: event?.name ?? '',
      my_name: card?.fields.fullName ?? '',
      my_company: card?.fields.company ?? '',
      my_phone: card?.fields.phone ?? '',
      my_card_link: card ? (publicCardUrl(card.slug) ?? '') : '',
    };
  }, [contact, events, activeEventId, card]);

  const apply = (t: MessageTemplate) => {
    setTemplateId(t.id);
    setBody(renderTemplate(t.body, values));
    setSubject(renderTemplate(t.subject, values));
    const missing = missingValues(`${t.body} ${channel === 'email' ? t.subject : ''}`, values);
    if (missing.length) {
      const labels = missing.map((k) => PLACEHOLDERS.find((p) => p.key === k)?.label.toLowerCase()).join(', ');
      toast.show(`Not filled in: ${labels}. Edit the text before sending.`);
    }
  };

  const open = async () => {
    if (!contact || !recipient) return;
    const text = body.trim();
    if (!text) {
      toast.error('Write a message first');
      return;
    }
    if (text.length > 4000) {
      toast.error('Keep the message under 4000 characters');
      return;
    }
    const phone = channel === 'whatsapp' ? contact.phones.find((p) => p.value === recipient.value) : undefined;
    const url =
      channel === 'whatsapp' && phone
        ? whatsappUrl(phone, country, text)
        : emailUrl(recipient.value, { subject: subject.trim(), body: text });
    if (!url) {
      toast.error(channel === 'whatsapp' ? 'This number cannot be used with WhatsApp' : 'This email address looks invalid');
      return;
    }
    setOpening(true);
    try {
      const opened = await openExternal(url);
      if (!opened) {
        toast.error(channel === 'whatsapp' ? 'Could not open WhatsApp' : 'No email app is set up on this device');
        return;
      }
      const app = channel === 'whatsapp' ? 'WhatsApp' : 'your email app';
      // We cannot know whether the person pressed send there, so ask.
      const sent = await confirm({
        title: 'Did you send it?',
        message: `Event Card Scanner opened ${app} with your message. Only record it if you actually sent it.`,
        confirmLabel: 'Yes, I sent it',
        cancelLabel: 'Not sent',
      });
      if (!sent) return;
      const firstLine = text.split('\n')[0].slice(0, 80);
      const template = templates.find((t) => t.id === templateId);
      await notesRepo.logInteraction(
        contact.id,
        channel,
        `${channel === 'whatsapp' ? 'WhatsApp' : 'Email'} sent to ${recipient.value}${template ? ` (${template.name})` : ''}: ${firstLine}`,
      );
      if (contact.leadStatus === 'new' && markContacted) await contactsRepo.setLeadStatus(contact.id, 'contacted');
      haptics.success();
      toast.success('Recorded on the timeline');
      router.back();
    } finally {
      setOpening(false);
    }
  };

  const noRecipient = contact && recipients.length === 0;

  return (
    <Screen
      edges={MODAL_EDGES}
      keyboard
      header={
        <ScreenHeader
          title={channel === 'whatsapp' ? 'WhatsApp message' : 'Email'}
          subtitle={contact ? displayName(contact) : undefined}
          back="close"
        />
      }
      footer={
        <Button
          label={channel === 'whatsapp' ? 'Open in WhatsApp' : 'Open in email app'}
          onPress={() => void open()}
          loading={opening}
          disabled={!recipient || !body.trim()}
          fullWidth
          size="lg"
        />
      }
    >
      <View style={styles.form}>
        {noRecipient ? (
          <Text variant="subhead" color="danger">
            {channel === 'whatsapp' ? 'This contact has no phone number.' : 'This contact has no email address.'}
          </Text>
        ) : null}
        {recipients.length > 1 ? (
          <View>
            <GroupLabel title="To" />
            <View style={styles.chips}>
              {recipients.map((r, i) => (
                <Chip key={r.value} label={r.label} selected={i === recipientIndex} onPress={() => setRecipientIndex(i)} />
              ))}
            </View>
          </View>
        ) : null}

        <View>
          <View style={styles.row}>
            <GroupLabel title="Templates" style={styles.noMargin} />
            <Button label="Manage" icon={Settings2} size="sm" variant="ghost" onPress={() => router.push('/templates')} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {templates.map((t) => (
              <Chip key={t.id} label={t.name} icon={FileText} selected={templateId === t.id} onPress={() => apply(t)} />
            ))}
          </ScrollView>
        </View>

        {channel === 'email' ? <TextField label="Subject" value={subject} onChangeText={setSubject} /> : null}
        <TextField
          label="Message"
          value={body}
          onChangeText={setBody}
          multiline
          placeholder="Pick a template or write your own"
          containerStyle={styles.body}
        />

        {contact?.leadStatus === 'new' ? (
          <ListGroup>
            <ToggleRow
              title="Mark as Contacted when sent"
              subtitle="Only if you confirm you sent it"
              value={markContacted}
              onValueChange={setMarkContacted}
            />
          </ListGroup>
        ) : null}

        <Text variant="caption" color="textTertiary">
          You review and send the message yourself in {channel === 'whatsapp' ? 'WhatsApp' : 'your email app'}. To attach
          brochures, share them from the Documents library.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 18, paddingTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  noMargin: { marginTop: 0, marginBottom: 0 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  body: { minHeight: 180 },
});
