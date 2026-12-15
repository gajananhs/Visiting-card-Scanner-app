import { router, useFocusEffect } from 'expo-router';
import { BookUser, FileSpreadsheet, FileText, ShieldCheck, Sheet, Smartphone, Upload } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { GroupLabel, ListGroup, ListRow, Screen, ScreenHeader, Text } from '@/components/ui';
import { contactsRepo } from '@/db';
import type { ExportFormat } from '@/features/data/exportModel';
import { exportContacts, getLastExport, type LastExport } from '@/features/data/exportService';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { relativeTime } from '@/lib/dates';
import { pluralize } from '@/lib/strings';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';

export default function DataScreen() {
  const theme = useTheme();
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const [last, setLast] = useState<LastExport | null>(null);
  const { data: count } = useLiveQuery(() => contactsRepo.countContacts(), [], ['contacts']);

  useFocusEffect(
    useCallback(() => {
      void getLastExport().then(setLast);
    }, []),
  );

  const doExport = async (kind: ExportFormat) => {
    if (busy) return;
    setBusy(kind);
    try {
      const n = await exportContacts(kind);
      toast.success(`Exported ${pluralize(n, 'contact')}`);
      setLast(await getLastExport());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Export failed');
    } finally {
      setBusy(null);
    }
  };

  const total = count ?? 0;

  return (
    <Screen header={<ScreenHeader title="Import & export" />}>
      <View style={[styles.summary, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radii.lg }]}>
        <Text variant="display" tabular>
          {total}
        </Text>
        <Text variant="subhead" color="textSecondary">
          {total === 1 ? 'contact on this device' : 'contacts on this device'}
        </Text>
        {last ? (
          <Text variant="caption" color="textTertiary" style={styles.last}>
            Last export: {pluralize(last.count, 'contact')} as {last.kind.toUpperCase()}, {relativeTime(last.at)}
          </Text>
        ) : null}
      </View>

      <GroupLabel title="Export" />
      <ListGroup>
        <ListRow
          title={busy === 'csv' ? 'Preparing CSV…' : 'Export as CSV'}
          subtitle="For Google Sheets, Zoho or any CRM. Includes lead status and notes"
          icon={FileSpreadsheet}
          iconTint={theme.colors.success}
          iconBackground={theme.colors.successSoft}
          onPress={total ? () => void doExport('csv') : undefined}
          chevron={!!total}
        />
        <ListRow
          title={busy === 'xlsx' ? 'Preparing Excel…' : 'Export as Excel (.xlsx)'}
          subtitle="Contacts plus a notes & activity sheet"
          icon={Sheet}
          iconTint={theme.colors.success}
          iconBackground={theme.colors.successSoft}
          onPress={total ? () => void doExport('xlsx') : undefined}
          chevron={!!total}
        />
        <ListRow
          title={busy === 'vcf' ? 'Preparing vCard…' : 'Export as vCard (.vcf)'}
          subtitle="Import into any phone, Gmail or Outlook"
          icon={BookUser}
          iconTint={theme.colors.info}
          iconBackground={theme.colors.infoSoft}
          onPress={total ? () => void doExport('vcf') : undefined}
          chevron={!!total}
        />
      </ListGroup>

      <GroupLabel title="Import" style={styles.spaced} />
      <ListGroup>
        <ListRow
          title="Import a spreadsheet"
          subtitle="CSV or Excel (.xlsx): Google Contacts, Outlook, LinkedIn, Zoho, CamCard…"
          icon={Upload}
          chevron
          onPress={() => router.push({ pathname: '/data/import', params: { source: 'csv' } })}
        />
        <ListRow
          title="Import a vCard file"
          subtitle="One or many contacts in a .vcf"
          icon={FileText}
          chevron
          onPress={() => router.push({ pathname: '/data/import', params: { source: 'vcf' } })}
        />
        <ListRow
          title="Import from phone contacts"
          subtitle="Choose which contacts to bring in"
          icon={Smartphone}
          chevron
          onPress={() => router.push({ pathname: '/data/import', params: { source: 'device' } })}
        />
      </ListGroup>

      <View style={styles.note}>
        <ShieldCheck size={16} color={theme.colors.textTertiary} />
        <Text variant="caption" color="textTertiary" style={styles.flex}>
          Files are created on your device and only leave it when you choose where to share them. Imports check for
          duplicates by phone, email and name + company before anything is saved.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  summary: { alignItems: 'center', paddingVertical: 22, borderWidth: StyleSheet.hairlineWidth, marginBottom: 20, gap: 2 },
  last: { marginTop: 8 },
  spaced: { marginTop: 22 },
  note: { flexDirection: 'row', gap: 8, marginTop: 20, paddingHorizontal: 4 },
  flex: { flex: 1 },
});
