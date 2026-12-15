import { router, useLocalSearchParams } from 'expo-router';
import { Check, CheckCircle2, ChevronDown, FileWarning, Smartphone } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Linking, Pressable, StyleSheet, View } from 'react-native';

import {
  Badge,
  Button,
  EmptyState,
  GroupLabel,
  ListGroup,
  Screen,
  ScreenHeader,
  SegmentedControl,
  Skeleton,
  Text,
} from '@/components/ui';
import { goBack } from '@/components/ui/ScreenHeader';
import { contactsRepo } from '@/db';
import { FieldPickerSheet } from '@/features/data/components/FieldPickerSheet';
import {
  guessMapping,
  IMPORT_FIELD_LABELS,
  rowsToRecords,
  type ColumnMapping,
  type ImportRecord,
  type ParsedCsv,
} from '@/features/data/csv';
import { loadDeviceContacts, requestDeviceContacts } from '@/features/data/deviceContacts';
import { pickSpreadsheet, pickTextFile } from '@/features/data/files';
import { importRecords, planImport, summarizePlan, type DuplicateStrategy, type ImportResult, type PlannedAction } from '@/features/data/importer';
import { importVcfText } from '@/features/data/vcf';
import { haptics } from '@/lib/haptics';
import { displayName, pluralize } from '@/lib/strings';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';
import type { Contact } from '@/types/models';

type Source = 'csv' | 'vcf' | 'device';
type Step = 'loading' | 'mapping' | 'preview' | 'importing' | 'done' | 'error' | 'denied';

const TITLES: Record<Source, string> = {
  csv: 'Import spreadsheet',
  vcf: 'Import vCard',
  device: 'Phone contacts',
};

const STRATEGIES: { value: DuplicateStrategy; label: string }[] = [
  { value: 'merge', label: 'Merge' },
  { value: 'skip', label: 'Skip' },
  { value: 'keep-both', label: 'Keep both' },
];

const STRATEGY_HELP: Record<DuplicateStrategy, string> = {
  merge: 'Duplicates are merged into the existing contact: new numbers and emails are added, nothing is overwritten.',
  skip: 'Contacts that already exist are left out.',
  'keep-both': 'Everything is imported, even if it creates duplicates.',
};

export default function ImportScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ source?: string }>();
  const source: Source = params.source === 'vcf' || params.source === 'device' ? params.source : 'csv';
  const defaultCountry = useSettingsStore((s) => s.defaultCountry);

  const [step, setStep] = useState<Step>('loading');
  const [error, setError] = useState('');
  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState<ParsedCsv | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [editingColumn, setEditingColumn] = useState<string | null>(null);
  const [records, setRecords] = useState<ImportRecord[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [strategy, setStrategy] = useState<DuplicateStrategy>('merge');
  const [existing, setExisting] = useState<Contact[]>([]);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [result, setResult] = useState<ImportResult | null>(null);

  const showPreview = (recs: ImportRecord[]) => {
    setRecords(recs);
    setSelected(new Set(recs.map((_, i) => i)));
    setStep('preview');
  };

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        setExisting(await contactsRepo.allContacts());
        if (source === 'device') {
          const perm = await requestDeviceContacts();
          if (perm === 'denied' || perm === 'undetermined') {
            if (!cancelled) setStep('denied');
            return;
          }
          const recs = await loadDeviceContacts(defaultCountry);
          if (!cancelled) showPreview(recs);
          return;
        }
        if (source === 'vcf') {
          const file = await pickTextFile('vcf');
          if (cancelled) return;
          if (!file) {
            goBack('/data');
            return;
          }
          setFileName(file.name);
          const recs = importVcfText(file.text, defaultCountry);
          if (recs.length === 0) throw new Error('No contacts were found in this file. Is it a vCard (.vcf) file?');
          showPreview(recs);
        } else {
          const file = await pickSpreadsheet();
          if (cancelled) return;
          if (!file) {
            goBack('/data');
            return;
          }
          setFileName(file.name);
          const csv = file.table;
          if (csv.headers.length === 0 || csv.rows.length === 0) {
            throw new Error('This file is empty or has no header row.');
          }
          setParsed(csv);
          setMapping(guessMapping(csv.headers));
          setStep('mapping');
        }
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'The file could not be read.');
        setStep('error');
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);

  const selectedRecords = useMemo(() => records.filter((_, i) => selected.has(i)), [records, selected]);
  const plan = useMemo(() => planImport(selectedRecords, existing, strategy), [selectedRecords, existing, strategy]);
  const planByRecordIndex = useMemo(() => {
    const map = new Map<number, PlannedAction>();
    let k = 0;
    records.forEach((_, i) => {
      if (selected.has(i)) map.set(i, plan[k++]);
    });
    return map;
  }, [records, selected, plan]);
  const summary = summarizePlan(plan);

  const continueFromMapping = () => {
    if (!parsed) return;
    const mapped = Object.values(mapping).filter(Boolean);
    if (mapped.length === 0) {
      toast.error('Choose at least one column to import');
      return;
    }
    const recs = rowsToRecords(parsed, mapping, defaultCountry);
    if (recs.length === 0) {
      toast.error('No rows have a name, company, phone or email with this mapping');
      return;
    }
    showPreview(recs);
  };

  const runImport = async () => {
    if (selectedRecords.length === 0) return;
    setStep('importing');
    setProgress({ done: 0, total: selectedRecords.length });
    try {
      const res = await importRecords(selectedRecords, {
        strategy,
        source: source === 'device' ? 'import_device' : 'import_csv',
        summary:
          source === 'device'
            ? 'Imported from phone contacts'
            : source === 'vcf'
              ? `Imported from ${fileName || 'a vCard file'}`
              : `Imported from ${fileName || 'a CSV file'}`,
        onProgress: (done, total) => setProgress({ done, total }),
      });
      haptics.success();
      setResult(res);
      setStep('done');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The import failed. Nothing after the failure point was saved.');
      setStep('error');
    }
  };

  const toggle = (i: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });

  const allSelected = selected.size === records.length && records.length > 0;

  /* ---------------------------------- views --------------------------------- */

  if (step === 'loading') {
    return (
      <Screen header={<ScreenHeader title={TITLES[source]} />}>
        <View style={styles.loading}>
          <Text variant="subhead" color="textSecondary">
            {source === 'device' ? 'Reading your phone contacts…' : 'Waiting for a file…'}
          </Text>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} height={56} radius={14} />
          ))}
        </View>
      </Screen>
    );
  }

  if (step === 'denied') {
    return (
      <Screen header={<ScreenHeader title={TITLES[source]} />}>
        <EmptyState
          icon={Smartphone}
          title="Contacts access is off"
          message="Event Card Scanner needs permission to read your address book to import contacts. Nothing is uploaded — contacts are copied into Event Card Scanner on this device."
          actionLabel="Open settings"
          onAction={() => void Linking.openSettings()}
          secondaryLabel="Not now"
          onSecondary={() => goBack('/data')}
        />
      </Screen>
    );
  }

  if (step === 'error') {
    return (
      <Screen header={<ScreenHeader title={TITLES[source]} />}>
        <EmptyState
          icon={FileWarning}
          title="Couldn't import"
          message={error}
          actionLabel="Back"
          onAction={() => goBack('/data')}
        />
      </Screen>
    );
  }

  if (step === 'importing') {
    const pct = progress.total ? progress.done / progress.total : 0;
    return (
      <Screen header={<ScreenHeader title={TITLES[source]} back={false} />}>
        <View style={styles.center}>
          <Text variant="title3">Importing…</Text>
          <View style={[styles.track, { backgroundColor: theme.colors.surfaceMuted }]}>
            <View style={[styles.fill, { width: `${Math.round(pct * 100)}%`, backgroundColor: theme.colors.accent }]} />
          </View>
          <Text variant="footnote" color="textSecondary" tabular>
            {progress.done} of {progress.total}
          </Text>
        </View>
      </Screen>
    );
  }

  if (step === 'done' && result) {
    return (
      <Screen
        header={<ScreenHeader title={TITLES[source]} back="close" onBack={() => goBack('/data')} />}
        footer={<Button label="View contacts" fullWidth size="lg" onPress={() => router.replace('/contacts')} />}
      >
        <View style={styles.center}>
          <CheckCircle2 size={56} color={theme.colors.accent} strokeWidth={1.6} />
          <Text variant="title2" align="center">
            Import complete
          </Text>
          <ListGroup style={styles.resultGroup}>
            <ResultRow label="New contacts" value={result.created} />
            <ResultRow label="Merged into existing" value={result.merged} />
            <ResultRow label="Skipped" value={result.skipped} />
          </ListGroup>
        </View>
      </Screen>
    );
  }

  if (step === 'mapping' && parsed) {
    const mappedCount = Object.values(mapping).filter(Boolean).length;
    return (
      <Screen
        header={<ScreenHeader title="Match columns" subtitle={fileName} />}
        footer={
          <Button
            label={`Continue with ${pluralize(parsed.rows.length, 'row')}`}
            fullWidth
            size="lg"
            disabled={mappedCount === 0}
            onPress={continueFromMapping}
          />
        }
      >
        <Text variant="subhead" color="textSecondary" style={styles.intro}>
          We matched the columns we recognised. Tap a column to change what it imports as.
        </Text>
        <ListGroup>
          {parsed.headers.map((header, col) => {
            const field = mapping[header];
            const sample = parsed.rows.slice(0, 5).map((r) => r[col]).find(Boolean) ?? '';
            return (
              <Pressable
                key={`${header}-${col}`}
                onPress={() => setEditingColumn(header)}
                accessibilityRole="button"
                accessibilityLabel={`Column ${header}, imports as ${field ? IMPORT_FIELD_LABELS[field] : 'nothing'}. Change`}
                style={({ pressed }) => [styles.mapRow, { backgroundColor: pressed ? theme.colors.surfacePressed : 'transparent' }]}
              >
                <View style={styles.flex}>
                  <Text variant="callout" weight="medium" numberOfLines={1}>
                    {header}
                  </Text>
                  <Text variant="footnote" color="textTertiary" numberOfLines={1}>
                    {sample || 'No values in the first rows'}
                  </Text>
                </View>
                <View
                  style={[
                    styles.mapChip,
                    {
                      backgroundColor: field ? theme.colors.accentSoft : theme.colors.surfaceMuted,
                      borderRadius: theme.radii.pill,
                    },
                  ]}
                >
                  <Text variant="caption" weight="semibold" color={field ? 'accent' : 'textTertiary'} numberOfLines={1}>
                    {field ? IMPORT_FIELD_LABELS[field] : 'Skip'}
                  </Text>
                  <ChevronDown size={14} color={field ? theme.colors.accent : theme.colors.textTertiary} />
                </View>
              </Pressable>
            );
          })}
        </ListGroup>
        <FieldPickerSheet
          visible={editingColumn !== null}
          column={editingColumn ?? ''}
          value={editingColumn ? (mapping[editingColumn] ?? null) : null}
          onClose={() => setEditingColumn(null)}
          onSelect={(field) => editingColumn && setMapping((m) => ({ ...m, [editingColumn]: field }))}
        />
      </Screen>
    );
  }

  // preview
  return (
    <Screen
      scroll={false}
      padded={false}
      header={
        <ScreenHeader
          title={TITLES[source]}
          subtitle={fileName || pluralize(records.length, 'contact')}
          right={
            <Button
              label={allSelected ? 'None' : 'All'}
              size="sm"
              variant="ghost"
              onPress={() => setSelected(allSelected ? new Set() : new Set(records.map((_, i) => i)))}
            />
          }
        />
      }
      footer={
        <View style={styles.footer}>
          <Text variant="footnote" color="textSecondary" align="center">
            {summary.create} new · {summary.merge} merged · {summary.skip} skipped
          </Text>
          <Button
            label={selected.size ? `Import ${pluralize(summary.create + summary.merge, 'contact')}` : 'Select contacts'}
            fullWidth
            size="lg"
            disabled={summary.create + summary.merge === 0}
            onPress={() => void runImport()}
          />
        </View>
      }
    >
      <FlatList
        data={records}
        keyExtractor={(_, i) => String(i)}
        initialNumToRender={20}
        windowSize={10}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View style={styles.previewHead}>
            <GroupLabel title="If a contact already exists" />
            <SegmentedControl options={STRATEGIES} value={strategy} onChange={setStrategy} />
            <Text variant="caption" color="textTertiary" style={styles.help}>
              {STRATEGY_HELP[strategy]}
            </Text>
            <GroupLabel title={`${selected.size} of ${records.length} selected`} style={styles.countLabel} />
          </View>
        }
        renderItem={({ item, index }) => {
          const isSelected = selected.has(index);
          const action = planByRecordIndex.get(index);
          const d = item.draft;
          const sub = [d.company, d.phones[0]?.value ?? d.emails[0]?.value].filter(Boolean).join(' · ');
          return (
            <Pressable
              onPress={() => toggle(index)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isSelected }}
              accessibilityLabel={`${displayName(d)}${sub ? `, ${sub}` : ''}`}
              style={({ pressed }) => [
                styles.previewRow,
                { backgroundColor: pressed ? theme.colors.surfacePressed : theme.colors.surface, borderColor: theme.colors.border },
              ]}
            >
              <View
                style={[
                  styles.checkbox,
                  {
                    borderColor: isSelected ? theme.colors.accent : theme.colors.borderStrong,
                    backgroundColor: isSelected ? theme.colors.accent : 'transparent',
                  },
                ]}
              >
                {isSelected ? <Check size={14} color={theme.colors.onAccent} strokeWidth={3} /> : null}
              </View>
              <View style={styles.flex}>
                <Text variant="callout" weight="medium" numberOfLines={1}>
                  {displayName(d)}
                </Text>
                {sub ? (
                  <Text variant="footnote" color="textSecondary" numberOfLines={1}>
                    {sub}
                  </Text>
                ) : null}
              </View>
              {action?.type === 'merge' ? (
                <Badge label={`Merge · ${action.targetName}`} tone="info" style={styles.badge} />
              ) : action?.type === 'skip' ? (
                <Badge label={action.inBatch ? 'Repeated in file' : 'Already saved'} tone="warning" style={styles.badge} />
              ) : null}
            </Pressable>
          );
        }}
        ListEmptyComponent={<EmptyState compact icon={Smartphone} title="No contacts found" />}
      />
    </Screen>
  );
}

function ResultRow({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.resultRow}>
      <Text variant="callout" style={styles.flex}>
        {label}
      </Text>
      <Text variant="bodyStrong" tabular>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  loading: { gap: 10, paddingTop: 8 },
  center: { alignItems: 'center', gap: 14, paddingTop: 48 },
  track: { width: '100%', height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
  resultGroup: { alignSelf: 'stretch', marginTop: 8 },
  resultRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, minHeight: 52 },
  intro: { marginBottom: 16, marginTop: 4 },
  mapRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, minHeight: 60 },
  mapChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, maxWidth: 170 },
  listContent: { paddingHorizontal: 20, paddingBottom: 24 },
  previewHead: { paddingTop: 4, paddingBottom: 4 },
  help: { marginTop: 8, paddingHorizontal: 2 },
  countLabel: { marginTop: 18 },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 58,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  badge: { maxWidth: 140 },
  footer: { gap: 8 },
});
