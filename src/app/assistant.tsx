import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import {
  Copy,
  FileText,
  Mail,
  MessageCircle,
  Plus,
  Share2,
  ShieldCheck,
  Sparkles,
  Tags,
  UserRound,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Linking, Share, StyleSheet, View } from 'react-native';

import {
  Avatar,
  Button,
  Card,
  Chip,
  GroupLabel,
  ListGroup,
  ListRow,
  Screen,
  ScreenHeader,
  Text,
  TextField,
  ToggleRow,
} from '@/components/ui';
import { contactsRepo, notesRepo, tagsRepo } from '@/db';
import {
  AiUnavailableError,
  buildContactContext,
  getAiProvider,
  useAiStatus,
  type AiStatus,
  type FollowUpDraft,
} from '@/features/ai';
import { ContactPickerSheet } from '@/features/reminders/components/ContactPickerSheet';
import { haptics } from '@/lib/haptics';
import { displayName } from '@/lib/strings';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';
import type { Contact } from '@/types/models';

type Task = 'summary' | 'email' | 'whatsapp' | 'tags';

type Result =
  | { task: 'summary'; text: string }
  | { task: 'email' | 'whatsapp'; draft: FollowUpDraft }
  | { task: 'tags'; tags: string[] };

const TASKS: { task: Task; label: string; description: string; icon: typeof FileText }[] = [
  { task: 'summary', label: 'Summarise relationship', description: 'Who they are and what you discussed', icon: FileText },
  { task: 'email', label: 'Draft follow-up email', description: 'A short, personal email to send', icon: Mail },
  { task: 'whatsapp', label: 'Draft WhatsApp message', description: 'A friendly message to send on WhatsApp', icon: MessageCircle },
  { task: 'tags', label: 'Suggest tags', description: 'Organise the contact with relevant tags', icon: Tags },
];

export default function AssistantScreen() {
  const params = useLocalSearchParams<{ contactId?: string }>();
  const status = useAiStatus();
  const [contact, setContact] = useState<Contact | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [instructions, setInstructions] = useState('');
  const [running, setRunning] = useState<Task | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [serverMissing, setServerMissing] = useState(false);

  useEffect(() => {
    if (typeof params.contactId === 'string') void contactsRepo.getContact(params.contactId).then(setContact);
  }, [params.contactId]);

  const run = async (task: Task) => {
    const provider = getAiProvider();
    if (!provider || !contact) return;
    setRunning(task);
    setError(null);
    setResult(null);
    try {
      const [notes, interactions, tags] = await Promise.all([
        notesRepo.notesForContact(contact.id),
        notesRepo.interactionsForContact(contact.id),
        tagsRepo.tagsForContact(contact.id),
      ]);
      const ctx = buildContactContext(contact, { notes, interactions, tags });
      if (task === 'summary') setResult({ task, text: await provider.summarizeContact(ctx) });
      else if (task === 'tags') {
        const all = await tagsRepo.listTags();
        setResult({ task, tags: await provider.suggestTags(ctx, all.map((t) => t.name)) });
      } else setResult({ task, draft: await provider.draftFollowUp(ctx, task, instructions.trim() || undefined) });
      haptics.success();
    } catch (e) {
      if (e instanceof AiUnavailableError && e.reason === 'server_not_configured') setServerMissing(true);
      setError(e instanceof Error ? e.message : 'The assistant request failed.');
      haptics.error();
    } finally {
      setRunning(null);
    }
  };

  return (
    <Screen keyboard header={<ScreenHeader title="Assistant" />}>
      <View style={styles.root}>
        <Intro />
        {status.state !== 'ready' ? (
          <Setup status={status} />
        ) : (
          <>
            <View>
              <GroupLabel title="Contact" />
              <ListGroup>
                {contact ? (
                  <ListRow
                    title={displayName(contact)}
                    subtitle={[contact.jobTitle, contact.company].filter(Boolean).join(' · ') || 'Tap to change'}
                    leading={<Avatar name={displayName(contact)} uri={contact.avatarUri} size={36} />}
                    chevron
                    onPress={() => setPickerOpen(true)}
                  />
                ) : (
                  <ListRow title="Choose a contact" icon={UserRound} chevron onPress={() => setPickerOpen(true)} />
                )}
              </ListGroup>
            </View>

            {contact ? (
              <>
                <TextField
                  label="Extra instructions for drafts (optional)"
                  value={instructions}
                  onChangeText={setInstructions}
                  placeholder="e.g. mention the product demo next Tuesday"
                  multiline
                />
                <View style={styles.tasks}>
                  {TASKS.map((t) => (
                    <Card
                      key={t.task}
                      onPress={running ? undefined : () => void run(t.task)}
                      accessibilityLabel={`${t.label}. ${t.description}`}
                      style={styles.taskCard}
                    >
                      <TaskIcon icon={t.icon} />
                      <View style={styles.flex}>
                        <Text variant="callout" weight="semibold">
                          {running === t.task ? 'Working…' : t.label}
                        </Text>
                        <Text variant="footnote" color="textSecondary">
                          {t.description}
                        </Text>
                      </View>
                    </Card>
                  ))}
                </View>
              </>
            ) : null}

            {error ? (
              <Card style={styles.errorCard}>
                <Text variant="callout" weight="semibold" color="danger">
                  {error}
                </Text>
                {serverMissing ? <ServerSetupSteps /> : null}
              </Card>
            ) : null}

            {result && contact ? <ResultCard result={result} contact={contact} onTagged={(name) => toast.success(`Tagged “${name}”`)} /> : null}
          </>
        )}
      </View>

      <ContactPickerSheet
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={(c) => {
          setContact(c);
          setResult(null);
          setError(null);
        }}
        selectedIds={contact ? [contact.id] : []}
      />
    </Screen>
  );
}

function TaskIcon({ icon: Icon }: { icon: typeof FileText }) {
  const theme = useTheme();
  return (
    <View style={[styles.taskIcon, { backgroundColor: theme.colors.accentSoft }]}>
      <Icon size={18} color={theme.colors.accent} />
    </View>
  );
}

function Intro() {
  const theme = useTheme();
  return (
    <View style={styles.intro}>
      <View style={[styles.introIcon, { backgroundColor: theme.colors.accentSoft }]}>
        <Sparkles size={22} color={theme.colors.accent} />
      </View>
      <Text variant="title3">Your networking assistant</Text>
      <Text variant="subhead" color="textSecondary">
        Summaries, follow-up drafts and tag suggestions written by a large language model from the notes you keep. It is
        optional and only runs when you ask it to.
      </Text>
      <View style={styles.privacy}>
        <ShieldCheck size={15} color={theme.colors.textTertiary} />
        <Text variant="caption" color="textTertiary" style={styles.flex}>
          Only the selected contact&apos;s name, title, company, where you met, tags, notes and activity are sent. Phone
          numbers, emails, addresses and card images never leave your device for AI tasks.
        </Text>
      </View>
    </View>
  );
}

function Setup({ status }: { status: Exclude<AiStatus, { state: 'ready' }> }) {
  const aiEnabled = useSettingsStore((s) => s.aiEnabled);
  const set = useSettingsStore((s) => s.set);

  if (status.state === 'disabled') {
    return (
      <View style={styles.setup}>
        <ListGroup>
          <ToggleRow
            title="Enable the assistant"
            subtitle="Allow selected contact details to be processed by the AI model through your Tessera server"
            value={aiEnabled}
            onValueChange={(v) => set('aiEnabled', v)}
          />
        </ListGroup>
      </View>
    );
  }

  if (status.state === 'signed_out') {
    return (
      <Card style={styles.setup}>
        <Text variant="callout" weight="semibold">
          Sign in required
        </Text>
        <Text variant="footnote" color="textSecondary">
          {status.message} The assistant runs on your Tessera cloud account so the AI provider key stays on the server.
        </Text>
        <Button label="Sign in" onPress={() => router.push('/auth/sign-in')} style={styles.setupButton} />
      </Card>
    );
  }

  return (
    <Card style={styles.setup}>
      <Text variant="callout" weight="semibold">
        Not available in this build
      </Text>
      <Text variant="footnote" color="textSecondary">
        {status.message}
      </Text>
      <ServerSetupSteps includeProject />
    </Card>
  );
}

function ServerSetupSteps({ includeProject }: { includeProject?: boolean }) {
  const steps = [
    ...(includeProject
      ? ['Create a Supabase project and set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY for the build.']
      : []),
    'Deploy the edge function: supabase functions deploy ai-assistant',
    'Store the model key as a server secret: supabase secrets set ANTHROPIC_API_KEY=…',
    'Sign in to Tessera and turn the assistant on here.',
  ];
  return (
    <View style={styles.steps}>
      {steps.map((s, i) => (
        <View key={s} style={styles.step}>
          <Text variant="footnote" weight="semibold" color="accent" style={styles.stepNum}>
            {i + 1}
          </Text>
          <Text variant="footnote" color="textSecondary" style={styles.flex}>
            {s}
          </Text>
        </View>
      ))}
      <Text variant="caption" color="textTertiary">
        See docs/AI.md for details. The API key is never bundled into the app.
      </Text>
    </View>
  );
}

function ResultCard({ result, contact, onTagged }: { result: Result; contact: Contact; onTagged: (name: string) => void }) {
  const [added, setAdded] = useState<Set<string>>(new Set());

  const text =
    result.task === 'summary'
      ? result.text
      : result.task === 'tags'
        ? result.tags.join(', ')
        : [result.draft.subject ? `Subject: ${result.draft.subject}` : '', result.draft.body].filter(Boolean).join('\n\n');

  const copy = async () => {
    await Clipboard.setStringAsync(result.task === 'email' || result.task === 'whatsapp' ? result.draft.body : text);
    haptics.success();
    toast.success('Copied');
  };

  const send = async () => {
    if (result.task === 'whatsapp') {
      const phone = (contact.phones.find((p) => p.kind === 'whatsapp' || p.kind === 'mobile') ?? contact.phones[0]);
      const digits = (phone?.e164 ?? phone?.value ?? '').replace(/\D/g, '');
      const url = `https://wa.me/${digits}?text=${encodeURIComponent(result.draft.body)}`;
      await Linking.openURL(url).catch(() => toast.error('WhatsApp could not be opened'));
    } else if (result.task === 'email') {
      const to = contact.emails[0]?.value ?? '';
      const url = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(result.draft.subject ?? '')}&body=${encodeURIComponent(result.draft.body)}`;
      await Linking.openURL(url).catch(() => toast.error('No email app is available'));
    } else {
      await Share.share({ message: text });
    }
  };

  const addTag = async (name: string) => {
    const tag = await tagsRepo.ensureTag(name);
    const current = (await tagsRepo.tagsForContact(contact.id)).map((t) => t.id);
    await tagsRepo.setContactTags(contact.id, Array.from(new Set([...current, tag.id])));
    setAdded((s) => new Set(s).add(name));
    onTagged(name);
  };

  return (
    <Card style={styles.result}>
      <Text variant="overline" color="textTertiary">
        Generated by AI — review before using
      </Text>
      {result.task === 'tags' ? (
        result.tags.length ? (
          <View style={styles.tagRow}>
            {result.tags.map((t) => (
              <Chip
                key={t}
                label={t}
                icon={added.has(t) ? undefined : Plus}
                selected={added.has(t)}
                onPress={added.has(t) ? undefined : () => void addTag(t)}
                accessibilityLabel={added.has(t) ? `${t}, added` : `Add tag ${t}`}
              />
            ))}
          </View>
        ) : (
          <Text variant="callout" color="textSecondary">
            No tag suggestions for this contact.
          </Text>
        )
      ) : (
        <Text variant="callout" selectable>
          {text}
        </Text>
      )}
      {result.task !== 'tags' ? (
        <View style={styles.resultActions}>
          <Button label="Copy" icon={Copy} variant="secondary" size="sm" onPress={() => void copy()} />
          <Button
            label={result.task === 'whatsapp' ? 'Open WhatsApp' : result.task === 'email' ? 'Open email' : 'Share'}
            icon={result.task === 'whatsapp' ? MessageCircle : result.task === 'email' ? Mail : Share2}
            size="sm"
            onPress={() => void send()}
          />
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  root: { gap: 20, paddingTop: 4 },
  flex: { flex: 1 },
  intro: { gap: 8 },
  introIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  privacy: { flexDirection: 'row', gap: 8, marginTop: 4 },
  setup: { gap: 8 },
  setupButton: { alignSelf: 'flex-start', marginTop: 6 },
  steps: { gap: 8, marginTop: 8 },
  step: { flexDirection: 'row', gap: 10 },
  stepNum: { width: 16 },
  tasks: { gap: 10 },
  taskCard: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  taskIcon: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  errorCard: { gap: 6 },
  result: { gap: 12 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  resultActions: { flexDirection: 'row', gap: 10 },
});
