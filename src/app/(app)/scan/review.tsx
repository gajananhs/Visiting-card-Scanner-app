import { router } from 'expo-router';
import { AlertTriangle, QrCode, Sparkles, Users } from 'lucide-react-native';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';

import {
  Button,
  Card,
  Screen,
  ScreenHeader,
  Skeleton,
  Text,
} from '@/components/ui';
import { contactsRepo, sharedContactsRepo } from '@/db';
import { draftFromContact } from '@/features/contacts/draft';
import { ContactDraftEditor } from '@/features/contacts/components/ContactDraftEditor';
import { validateDraft, type ContactDraftErrors } from '@/features/contacts/validation';
import { findDuplicates, mergeConflicts, mergeDrafts, type ScalarField } from '@/features/duplicates';
import { isOcrAvailable } from '@/features/ocr/engine';
import type { ReviewField } from '@/features/ocr/parser/toDraft';
import { assignText, type AssignTarget } from '@/features/scanner/assign';
import { DuplicateBanner } from '@/features/scanner/components/DuplicateBanner';
import { MergeChoices } from '@/features/scanner/components/MergeChoices';
import { SaveOptions, type SaveOptionsValue } from '@/features/scanner/components/SaveOptions';
import { ScanImages } from '@/features/scanner/components/ScanImages';
import { UnassignedChips } from '@/features/scanner/components/UnassignedChips';
import { rotateImage } from '@/features/scanner/imageProcessing';
import { recognizeCurrentScan } from '@/features/scanner/recognize';
import { saveScan } from '@/features/scanner/saveScan';
import { haptics } from '@/lib/haptics';
import { displayName } from '@/lib/strings';
import { confirm } from '@/stores/dialogStore';
import { uncertainFields, useScanStore, type ScanPage } from '@/stores/scanStore';
import { getSettings, useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';
import type { Contact, ContactDraft } from '@/types/models';

const FIELD_NAMES: Record<ReviewField, string> = {
  fullName: 'name',
  jobTitle: 'job title',
  company: 'company',
  department: 'department',
  address: 'address',
  phones: 'phone',
  emails: 'email',
  websites: 'website',
};

export default function ReviewScreen() {
  const theme = useTheme();
  const scrollRef = useRef<ScrollViewInstance>(null);

  const pages = useScanStore((s) => s.pages);
  const status = useScanStore((s) => s.status);
  const error = useScanStore((s) => s.error);
  const draft = useScanStore((s) => s.draft);
  const confidences = useScanStore((s) => s.confidences);
  const confirmed = useScanStore((s) => s.confirmed);
  const unassigned = useScanStore((s) => s.unassigned);
  const batch = useScanStore((s) => s.batch);
  const scanEventId = useScanStore((s) => s.eventId);
  const sharedEvent = useScanStore((s) => s.sharedEvent);
  const defaultCountry = useSettingsStore((s) => s.defaultCountry);

  const [options, setOptions] = useState<SaveOptionsValue>(() => ({
    tagIds: [],
    eventId: scanEventId,
    leadRating: null,
    followUpInDays: scanEventId ? getSettings().defaultFollowUpDays : null,
  }));
  const [errors, setErrors] = useState<ContactDraftErrors>({});
  const [saving, setSaving] = useState<null | 'save' | 'next'>(null);
  const [existing, setExisting] = useState<Contact[]>([]);
  const [mergeTargetId, setMergeTargetId] = useState<string | null>(null);
  const [dismissedDuplicateId, setDismissedDuplicateId] = useState<string | null>(null);
  const [choices, setChoices] = useState<Partial<Record<ScalarField, 'primary' | 'secondary'>>>({});

  const fromQr = pages.length === 0;
  const recognizing = status === 'recognizing';

  useEffect(() => {
    contactsRepo.allContacts().then(setExisting).catch(() => setExisting([]));
  }, []);

  // Duplicate detection runs on a deferred copy so typing stays smooth.
  const deferredDraft = useDeferredValue(draft);
  const match = useMemo(() => {
    if (recognizing) return null;
    const found = findDuplicates(deferredDraft, existing)[0];
    return found && found.contact.id !== dismissedDuplicateId ? found : null;
  }, [deferredDraft, existing, recognizing, dismissedDuplicateId]);
  const mergeTarget = mergeTargetId ? (existing.find((c) => c.id === mergeTargetId) ?? null) : null;
  const conflicts = useMemo(
    () => (mergeTarget ? mergeConflicts(draftFromContact(mergeTarget), draft) : []),
    [mergeTarget, draft],
  );

  const uncertain = uncertainFields(confidences, confirmed);
  const toCheck = (Object.keys(confidences) as ReviewField[]).filter(
    (f) => confidences[f] !== 'high' && !confirmed[f],
  );

  const discard = useCallback(async () => {
    const ok = await confirm({
      title: 'Discard this scan?',
      message: 'The photo and the details read from it will be removed.',
      confirmLabel: 'Discard',
      destructive: true,
    });
    if (!ok) return;
    useScanStore.getState().clearCapture();
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      void discard();
      return true;
    });
    return () => sub.remove();
  }, [discard]);

  const onChange = (patch: Partial<ContactDraft>, field?: ReviewField) => {
    useScanStore.getState().updateDraft(patch, field);
    if (Object.keys(errors).length) setErrors({});
  };

  const onAssign = (text: string, target: AssignTarget) => {
    const { patch, field } = assignText(useScanStore.getState().draft, text, target, defaultCountry);
    useScanStore.getState().updateDraft(patch, field);
    useScanStore.getState().consumeUnassigned(text);
    haptics.selection();
  };

  const rerun = async () => {
    if (!isOcrAvailable()) return;
    await recognizeCurrentScan();
  };

  const onRotate = async (page: ScanPage) => {
    try {
      const rotated = await rotateImage(page.uri, 90);
      useScanStore.getState().replacePage(page.id, rotated);
      await rerun();
    } catch {
      toast.error("Couldn't rotate the image.");
    }
  };

  const onRetake = (page: ScanPage) => {
    useScanStore.getState().removePage(page.id);
    router.replace('/scan/camera');
  };

  const onAddBack = () => router.replace('/scan/camera');

  const startMerge = (id: string) => {
    const target = existing.find((c) => c.id === id);
    if (!target) return;
    const initial: Partial<Record<ScalarField, 'primary' | 'secondary'>> = {};
    for (const f of mergeConflicts(draftFromContact(target), draft)) initial[f] = 'secondary';
    setChoices(initial);
    setMergeTargetId(id);
    haptics.selection();
  };

  const save = async (next: boolean) => {
    const current = useScanStore.getState().draft;
    const result = validateDraft(current);
    if (!result.ok) {
      setErrors(result.errors);
      haptics.error();
      toast.error(Object.values(result.errors)[0] ?? 'Please check the highlighted fields.');
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    if (uncertain.length) {
      const ok = await confirm({
        title: 'Double-check before saving',
        message: `Event Card Scanner wasn't sure about the ${uncertain.map((f) => FIELD_NAMES[f]).join(', ')}. Save these details anyway?`,
        confirmLabel: 'Save anyway',
        cancelLabel: 'Review',
      });
      if (!ok) return;
    }

    setSaving(next ? 'next' : 'save');
    try {
      const withLead = { ...current, leadRating: options.leadRating ?? current.leadRating };
      let mergeInto: { contactId: string; merged: typeof withLead } | null = null;
      if (mergeTargetId) {
        const target = await contactsRepo.getContact(mergeTargetId);
        if (target) mergeInto = { contactId: target.id, merged: mergeDrafts(draftFromContact(target), withLead, choices) };
      }
      const pagesNow = useScanStore.getState().pages;
      const res = await saveScan({
        draft: withLead,
        pages: pagesNow,
        tagIds: options.tagIds,
        eventId: options.eventId,
        followUpInDays: options.followUpInDays,
        mergeInto,
      });
      haptics.success();
      const name = displayName(mergeInto?.merged ?? withLead);
      let shareFailed = false;
      if (sharedEvent) {
        // Saved privately first; the shared copy is queued and uploads when online.
        try {
          // A merge into an existing contact is a re-scan of someone already known: still a scan.
          await sharedContactsRepo.shareContactWithEvent(sharedEvent.id, res.contactId, undefined, 'scan');
        } catch {
          shareFailed = true;
        }
      }
      if (shareFailed) toast.error(`Saved ${name}, but couldn't share it with ${sharedEvent?.name}. Share it from the contact.`);
      else if (sharedEvent) toast.success(`Saved ${name} and shared with ${sharedEvent.name}`);
      else toast.success(res.merged ? `Updated ${name}` : `Saved ${name}`);
      if (options.followUpInDays !== null && !res.reminderScheduled) {
        setTimeout(() => toast.info('Follow-up saved. Turn on notifications to get a reminder.'), 1200);
      }
      useScanStore.getState().markSaved();
      if (next) router.replace('/scan/camera');
      else if (sharedEvent) router.replace({ pathname: '/events/shared/[id]', params: { id: sharedEvent.id, tab: 'contacts' } });
      else router.replace({ pathname: '/contact/[id]', params: { id: res.contactId } });
    } catch (e) {
      haptics.error();
      toast.error(e instanceof Error ? `Couldn't save: ${e.message}` : "Couldn't save the contact.");
      setSaving(null);
    }
  };

  const header = (
    <ScreenHeader
      variant="inline"
      back="close"
      onBack={() => void discard()}
      title={fromQr ? 'New contact' : 'Review scan'}
    />
  );

  const footer = (
    <View style={styles.footer}>
      {batch ? (
        <>
          <Button
            label="Save & finish"
            variant="secondary"
            onPress={() => void save(false)}
            loading={saving === 'save'}
            disabled={recognizing || saving !== null}
            style={styles.flex}
          />
          <Button
            label="Save & scan next"
            variant="accent"
            onPress={() => void save(true)}
            loading={saving === 'next'}
            disabled={recognizing || saving !== null}
            style={styles.flex}
          />
        </>
      ) : (
        <Button
          label={mergeTargetId ? 'Update contact' : 'Save contact'}
          variant="accent"
          size="lg"
          fullWidth
          onPress={() => void save(false)}
          loading={saving !== null}
          disabled={recognizing}
        />
      )}
    </View>
  );

  return (
    <Screen header={header} footer={footer} keyboard scrollRef={scrollRef} edges={['top']}>
      <View style={styles.body}>
        {sharedEvent ? (
          <View
            style={[styles.banner, { backgroundColor: theme.colors.infoSoft, borderRadius: theme.radii.md }]}
            accessibilityRole="text"
            testID="shared-event-banner"
          >
            <Users size={18} color={theme.colors.info} />
            <Text variant="footnote" style={styles.flex}>
              Saving also shares this card with everyone in {sharedEvent.name}. Your own notes stay private.
            </Text>
          </View>
        ) : null}
        {fromQr ? (
          <View style={[styles.banner, { backgroundColor: theme.colors.accentSoft, borderRadius: theme.radii.md }]}>
            <QrCode size={18} color={theme.colors.accent} />
            <Text variant="footnote" style={styles.flex}>
              Details read from a contact QR code. Check them and save.
            </Text>
          </View>
        ) : (
          <ScanImages
            pages={pages}
            onRotate={(p) => void onRotate(p)}
            onRetake={onRetake}
            onAddBack={pages.some((p) => p.side === 'back') ? undefined : onAddBack}
            disabled={recognizing || saving !== null}
          />
        )}

        {recognizing ? (
          <Animated.View entering={FadeIn} style={styles.reading}>
            <View style={styles.readingRow}>
              <ActivityIndicator color={theme.colors.accent} />
              <Text variant="subhead" weight="semibold">
                Reading the card on your device…
              </Text>
            </View>
            {[0, 1, 2, 3].map((i) => (
              <View key={i} style={styles.skeletonField}>
                <Skeleton width={90} height={12} />
                <Skeleton height={50} radius={12} />
              </View>
            ))}
          </Animated.View>
        ) : (
          <Animated.View entering={FadeInDown.duration(280)} style={styles.body}>
            {status === 'error' ? (
              <Card padded style={[styles.notice, { borderColor: theme.colors.warning }]}>
                <AlertTriangle size={18} color={theme.colors.warning} />
                <View style={styles.flex}>
                  <Text variant="subhead" weight="semibold">
                    Couldn’t read the text automatically
                  </Text>
                  <Text variant="footnote" color="textSecondary">
                    {error ?? 'Try rotating or retaking the photo.'} You can also type the details below.
                  </Text>
                </View>
              </Card>
            ) : !fromQr && toCheck.length ? (
              <View style={[styles.banner, { backgroundColor: theme.colors.warningSoft, borderRadius: theme.radii.md }]}>
                <Sparkles size={16} color={theme.colors.warning} />
                <Text variant="footnote" style={styles.flex}>
                  Check the {toCheck.map((f) => FIELD_NAMES[f]).join(', ')} — marked with a dot below.
                </Text>
              </View>
            ) : null}

            {match ? (
              <DuplicateBanner
                match={match}
                mergeSelected={mergeTargetId === match.contact.id}
                onMerge={() => startMerge(match.contact.id)}
                onKeepSeparate={() => {
                  setMergeTargetId(null);
                  setDismissedDuplicateId(match.contact.id);
                }}
                onView={() => router.push({ pathname: '/contact/[id]', params: { id: match.contact.id } })}
              />
            ) : null}
            {mergeTarget ? (
              <Card padded style={styles.mergeCard}>
                <Text variant="subhead" weight="semibold">
                  Updating {displayName(mergeTarget)}
                </Text>
                <MergeChoices
                  conflicts={conflicts}
                  existing={draftFromContact(mergeTarget)}
                  scanned={draft}
                  choices={choices}
                  onChange={(f, c) => setChoices((prev) => ({ ...prev, [f]: c }))}
                />
              </Card>
            ) : null}

            <UnassignedChips
              items={unassigned}
              onAssign={onAssign}
              onDismiss={(t) => useScanStore.getState().consumeUnassigned(t)}
            />

            <ContactDraftEditor
              value={draft}
              onChange={onChange}
              errors={errors}
              confidences={confidences}
              confirmed={confirmed}
              onConfirm={(f) => useScanStore.getState().confirm(f)}
            />

            <SaveOptions value={options} onChange={(v) => setOptions((o) => ({ ...o, ...v }))} />

            {draft.rawOcrText ? (
              <View style={styles.raw}>
                <Text variant="caption" weight="semibold" color="textTertiary">
                  RECOGNISED TEXT
                </Text>
                <Text variant="footnote" color="textSecondary" selectable>
                  {draft.rawOcrText}
                </Text>
              </View>
            ) : null}
          </Animated.View>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: 22, paddingTop: 4 },
  flex: { flex: 1 },
  footer: { flexDirection: 'row', gap: 10 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
  reading: { gap: 16 },
  readingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  skeletonField: { gap: 8 },
  notice: { flexDirection: 'row', gap: 12, borderWidth: 1 },
  mergeCard: { gap: 12 },
  raw: { gap: 6, paddingTop: 4 },
});
