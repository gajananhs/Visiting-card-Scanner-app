import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeftRight, Check, GitMerge, UserX } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  Avatar,
  Button,
  Card,
  EmptyState,
  GroupLabel,
  IconButton,
  ListGroup,
  ScalePressable,
  Screen,
  ScreenHeader,
  SearchBar,
  Text,
} from '@/components/ui';
import { contactsRepo, notesRepo } from '@/db';
import { ContactRow } from '@/features/contacts/components/ContactRow';
import { draftFromContact, formatAddress } from '@/features/contacts/draft';
import { MODAL_EDGES, useContact, useDuplicatesOf } from '@/features/contacts/hooks';
import { SCALAR_LABELS, mergeConflicts, mergeDrafts, type ScalarField } from '@/features/duplicates';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { haptics } from '@/lib/haptics';
import { displayName } from '@/lib/strings';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';
import type { Contact, ContactDraft } from '@/types/models';

type Side = 'primary' | 'secondary';

export default function MergeContactsScreen() {
  const params = useLocalSearchParams<{ primary: string; secondary?: string }>();
  const [primaryId, setPrimaryId] = useState(params.primary);
  const [secondaryId, setSecondaryId] = useState<string | undefined>(params.secondary);
  const { data: primary, loading: loadingPrimary } = useContact(primaryId);
  const { data: secondary } = useContact(secondaryId);

  if (!loadingPrimary && primary === null) {
    return (
      <Screen edges={MODAL_EDGES} header={<ScreenHeader title="Merge contacts" back="close" />}>
        <EmptyState icon={UserX} title="Contact not found" message="It may have been deleted or already merged." />
      </Screen>
    );
  }
  if (!primary) return <Screen edges={MODAL_EDGES} header={<ScreenHeader title="Merge contacts" back="close" />}>{null}</Screen>;

  if (!secondaryId || secondary === null) {
    return <PickOther primary={primary} onPick={(c) => setSecondaryId(c.id)} />;
  }
  if (!secondary) return <Screen edges={MODAL_EDGES} header={<ScreenHeader title="Merge contacts" back="close" />}>{null}</Screen>;

  return (
    <MergeReview
      key={`${primary.id}:${secondary.id}`}
      primary={primary}
      secondary={secondary}
      onSwap={() => {
        setPrimaryId(secondary.id);
        setSecondaryId(primary.id);
      }}
      onChangeOther={() => setSecondaryId(undefined)}
    />
  );
}

/** Step 1 (when opened from a profile): choose which contact to merge in. */
function PickOther({ primary, onPick }: { primary: Contact; onPick: (c: Contact) => void }) {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const suggestions = useDuplicatesOf(primary);
  const { data: results = [] } = useLiveQuery(
    () => contactsRepo.listContacts({ search: query.trim(), limit: 60 }),
    [query],
    ['contacts'],
  );
  const suggestedIds = new Set(suggestions.map((s) => s.contact.id));
  const others = results.filter((c) => c.id !== primary.id && (query.trim() || !suggestedIds.has(c.id)));
  const suggestedItems = results.filter((c) => suggestedIds.has(c.id) && c.id !== primary.id);

  return (
    <Screen
      edges={MODAL_EDGES}
      padded={false}
      header={<ScreenHeader title="Merge with…" subtitle={displayName(primary)} back="close" />}
    >
      <View style={{ paddingHorizontal: theme.spacing.xl, paddingBottom: theme.spacing.md }}>
        <Text variant="subhead" color="textSecondary" style={styles.lead}>
          Pick the duplicate. Its phones, emails, notes, card images and follow-ups move into {displayName(primary)}.
        </Text>
        <SearchBar value={query} onChangeText={setQuery} placeholder="Search contacts" />
      </View>
      {!query.trim() && suggestedItems.length ? (
        <>
          <GroupLabel title="Likely duplicates" style={{ paddingHorizontal: theme.spacing.xl }} />
          {suggestedItems.map((c) => (
            <ContactRow key={c.id} contact={c} onPress={onPick} />
          ))}
          <GroupLabel title="All contacts" style={{ paddingHorizontal: theme.spacing.xl, marginTop: 12 }} />
        </>
      ) : null}
      {others.map((c) => (
        <ContactRow key={c.id} contact={c} onPress={onPick} />
      ))}
      {!others.length && !suggestedItems.length ? (
        <EmptyState compact icon={UserX} title="No other contacts found" />
      ) : null}
    </Screen>
  );
}

/** Step 2: resolve conflicting fields, preview the result and merge. */
function MergeReview({
  primary,
  secondary,
  onSwap,
  onChangeOther,
}: {
  primary: Contact;
  secondary: Contact;
  onSwap: () => void;
  onChangeOther: () => void;
}) {
  const theme = useTheme();
  const p = useMemo(() => draftFromContact(primary), [primary]);
  const s = useMemo(() => draftFromContact(secondary), [secondary]);
  const conflicts = useMemo(() => mergeConflicts(p, s), [p, s]);
  const [choices, setChoices] = useState<Partial<Record<ScalarField, Side>>>({});
  const [saving, setSaving] = useState(false);

  const merged: ContactDraft = useMemo(() => ({ ...mergeDrafts(p, s, choices), source: p.source }), [p, s, choices]);

  const doMerge = async () => {
    setSaving(true);
    try {
      await contactsRepo.mergeContacts(primary.id, secondary.id, merged);
      await notesRepo.logInteraction(primary.id, 'merged', `Merged with ${displayName(secondary)}`);
      haptics.success();
      toast.success('Contacts merged');
      router.dismissTo({ pathname: '/contact/[id]', params: { id: primary.id } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not merge contacts');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen
      edges={MODAL_EDGES}
      header={<ScreenHeader title="Merge contacts" back="close" />}
      footer={<Button label="Merge into one contact" icon={GitMerge} onPress={doMerge} loading={saving} fullWidth size="lg" />}
    >
      <View style={styles.pair}>
        <PersonCard contact={primary} label="Keep" highlight />
        <IconButton icon={ArrowLeftRight} accessibilityLabel="Swap which contact is kept" onPress={onSwap} variant="outline" size={40} />
        <PersonCard contact={secondary} label="Merge in" onPress={onChangeOther} />
      </View>
      <Text variant="footnote" color="textTertiary" align="center" style={styles.lead}>
        Phone numbers, emails, links, tags, notes, card images, follow-ups and events from both are kept.
      </Text>

      {conflicts.length ? (
        <View style={styles.section}>
          <GroupLabel title="Choose what to keep" />
          {conflicts.map((field) => {
            const chosen: Side = choices[field] ?? 'primary';
            return (
              <View key={field} style={styles.conflict}>
                <Text variant="footnote" weight="medium" color="textSecondary">
                  {SCALAR_LABELS[field]}
                </Text>
                {(['primary', 'secondary'] as Side[]).map((side) => {
                  const value = (side === 'primary' ? p : s)[field];
                  const on = chosen === side;
                  return (
                    <ScalePressable
                      key={side}
                      onPress={() => setChoices((c) => ({ ...c, [field]: side }))}
                      haptic="selection"
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={`${SCALAR_LABELS[field]}: ${value}`}
                      style={[
                        styles.option,
                        {
                          borderRadius: theme.radii.md,
                          borderColor: on ? theme.colors.accent : theme.colors.border,
                          backgroundColor: on ? theme.colors.accentSoft : theme.colors.surface,
                        },
                      ]}
                    >
                      <Text variant="callout" style={styles.flex} numberOfLines={3}>
                        {value}
                      </Text>
                      <View
                        style={[
                          styles.radio,
                          {
                            borderColor: on ? theme.colors.accent : theme.colors.borderStrong,
                            backgroundColor: on ? theme.colors.accent : 'transparent',
                          },
                        ]}
                      >
                        {on ? <Check size={12} color={theme.colors.onAccent} strokeWidth={3} /> : null}
                      </View>
                    </ScalePressable>
                  );
                })}
              </View>
            );
          })}
        </View>
      ) : null}

      <View style={styles.section}>
        <GroupLabel title="Result" />
        <ListGroup>
          {previewRows(merged).map((row) => (
            <PreviewRow key={row.label} label={row.label} value={row.value} />
          ))}
        </ListGroup>
      </View>
    </Screen>
  );
}

function PersonCard({
  contact,
  label,
  highlight,
  onPress,
}: {
  contact: Contact;
  label: string;
  highlight?: boolean;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const name = displayName(contact);
  return (
    <Card
      onPress={onPress}
      accessibilityLabel={onPress ? `${label}: ${name}. Tap to choose another contact` : `${label}: ${name}`}
      style={[styles.person, highlight ? { borderColor: theme.colors.accent } : null]}
    >
      <Text variant="overline" color={highlight ? 'accent' : 'textTertiary'}>
        {label}
      </Text>
      <Avatar name={name} uri={contact.avatarUri} size={48} />
      <Text variant="subhead" weight="semibold" align="center" numberOfLines={2}>
        {name}
      </Text>
      <Text variant="caption" color="textSecondary" align="center" numberOfLines={1}>
        {contact.company || contact.phones[0]?.value || contact.emails[0]?.value || ' '}
      </Text>
    </Card>
  );
}

function previewRows(m: ContactDraft): { label: string; value: string }[] {
  return [
    { label: 'Name', value: displayName(m) },
    { label: 'Title', value: [m.jobTitle, m.department].filter(Boolean).join(', ') },
    { label: 'Company', value: m.company },
    { label: m.phones.length === 1 ? 'Phone' : 'Phones', value: m.phones.map((x) => x.value).join('\n') },
    { label: m.emails.length === 1 ? 'Email' : 'Emails', value: m.emails.map((x) => x.value).join('\n') },
    { label: 'Links', value: [...m.websites.map((w) => w.value), ...m.socials.map((x) => x.value)].join('\n') },
    { label: 'Address', value: formatAddress(m.address, true) },
    { label: 'Met at', value: m.metAt },
  ].filter((r) => r.value.trim());
}

function PreviewRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.preview}>
      <Text variant="footnote" color="textTertiary" style={styles.previewLabel}>
        {label}
      </Text>
      <Text variant="subhead" style={styles.flex} selectable>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  lead: { marginBottom: 14, marginTop: 6 },
  pair: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  person: { flex: 1, alignItems: 'center', gap: 6, paddingVertical: 16 },
  section: { gap: 10, marginTop: 18 },
  conflict: { gap: 8, marginBottom: 6 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1.5, padding: 14, minHeight: 50 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  preview: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  previewLabel: { width: 82, paddingTop: 1 },
});
