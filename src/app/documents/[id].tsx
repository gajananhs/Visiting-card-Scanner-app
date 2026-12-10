import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { CloudDownload, ExternalLink, FileText, MoreHorizontal, Share2, UserPlus, X } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  Button,
  Card,
  EmptyState,
  GroupLabel,
  IconButton,
  ListGroup,
  ListRow,
  Screen,
  ScreenHeader,
  Text,
  TextField,
  goBack,
} from '@/components/ui';
import { documentsRepo } from '@/db';
import { KIND_LABELS, documentKind, formatBytes } from '@/features/documents/rules';
import {
  deleteDocument,
  ensureLocalCopy,
  isOnDevice,
  openDocumentElsewhere,
  removeLocalCopy,
  shareDocument,
} from '@/features/documents/service';
import { ContactPickerSheet } from '@/features/reminders/components/ContactPickerSheet';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { formatDay } from '@/lib/dates';
import { displayName } from '@/lib/strings';
import { actionSheet, confirm } from '@/stores/dialogStore';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';

export default function DocumentDetailScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: doc, loading } = useLiveQuery(() => documentsRepo.getDocument(id), [id], ['documents']);
  const { data: linked = [] } = useLiveQuery(
    () => documentsRepo.contactsForDocument(id),
    [id],
    ['document_links', 'contacts'],
  );
  const [busy, setBusy] = useState<'share' | 'open' | 'download' | null>(null);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [company, setCompany] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);

  if (!doc) {
    return (
      <Screen header={<ScreenHeader title="Document" />}>
        {!loading ? <EmptyState icon={FileText} title="Document not found" message="It may have been deleted on another device." /> : null}
      </Screen>
    );
  }

  const kind = documentKind(doc.mimeType);
  const local = isOnDevice(doc);

  const run = async (what: 'share' | 'open' | 'download', task: () => Promise<unknown>) => {
    setBusy(what);
    try {
      await task();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(null);
    }
  };

  const startEdit = () => {
    setTitle(doc.title);
    setCategory(doc.category);
    setCompany(doc.company);
    setEditing(true);
  };

  const saveEdit = async () => {
    try {
      await documentsRepo.updateDocument(doc.id, { title, category, company });
      setEditing(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save');
    }
  };

  const menu = async () => {
    const choice = await actionSheet({
      title: doc.title,
      options: [
        { label: 'Edit details', value: 'edit' },
        ...(local && doc.storagePath
          ? [{ label: 'Remove download from this phone', value: 'free', description: `Frees ${formatBytes(doc.sizeBytes)}. Stays in your account.` }]
          : []),
        { label: 'Delete document', value: 'delete', destructive: true, description: 'From every device and your account' },
      ],
    });
    if (choice === 'edit') startEdit();
    if (choice === 'free') await run('download', () => removeLocalCopy(doc));
    if (choice === 'delete') {
      const ok = await confirm({
        title: 'Delete this document?',
        message: 'It is removed from the library on all your devices. Copies you already sent are not affected.',
        confirmLabel: 'Delete',
        destructive: true,
      });
      if (!ok) return;
      await deleteDocument(doc);
      toast.show('Document deleted');
      goBack('/documents');
    }
  };

  return (
    <Screen
      header={
        <ScreenHeader
          title={doc.title}
          right={<IconButton icon={MoreHorizontal} accessibilityLabel="Document options" onPress={() => void menu()} />}
        />
      }
    >
      <View style={styles.root}>
        {kind === 'image' && local ? (
          <Image
            source={{ uri: doc.localUri! }}
            style={[styles.preview, { borderRadius: theme.radii.lg, backgroundColor: theme.colors.surfaceMuted }]}
            contentFit="contain"
            accessibilityLabel={`Preview of ${doc.title}`}
          />
        ) : (
          <Card style={styles.fileCard}>
            <FileText size={40} color={kind === 'pdf' ? theme.colors.danger : theme.colors.info} />
            <Text variant="title3" align="center">
              {doc.fileName}
            </Text>
            <Text variant="footnote" color="textSecondary" align="center">
              {KIND_LABELS[kind]} · {formatBytes(doc.sizeBytes)}
              {local ? '' : ' · not downloaded on this phone'}
            </Text>
          </Card>
        )}

        {editing ? (
          <View style={styles.form}>
            <TextField label="Title" value={title} onChangeText={setTitle} maxLength={120} />
            <TextField label="Category" value={category} onChangeText={setCategory} maxLength={60} />
            <TextField label="Company" value={company} onChangeText={setCompany} maxLength={120} />
            <View style={styles.row}>
              <Button label="Cancel" variant="secondary" onPress={() => setEditing(false)} />
              <View style={styles.flex}>
                <Button label="Save" fullWidth onPress={() => void saveEdit()} />
              </View>
            </View>
          </View>
        ) : (
          <ListGroup>
            <ListRow title="Category" value={doc.category || 'None'} onPress={startEdit} />
            <ListRow title="Company" value={doc.company || 'None'} onPress={startEdit} />
            <ListRow title="Added" value={formatDay(doc.createdAt)} />
            <ListRow
              title="Backed up"
              value={doc.storagePath ? 'In your account' : 'Waiting to sync'}
              subtitle={doc.storagePath ? undefined : 'Uploads the next time you sync while signed in'}
            />
          </ListGroup>
        )}

        <View style={styles.actions}>
          <Button
            label="Share"
            icon={Share2}
            variant="accent"
            fullWidth
            loading={busy === 'share'}
            onPress={() => void run('share', () => shareDocument(doc))}
          />
          <View style={styles.row}>
            <View style={styles.flex}>
              <Button
                label={local ? 'Open in…' : 'Download'}
                icon={local ? ExternalLink : CloudDownload}
                variant="secondary"
                fullWidth
                loading={busy === 'open' || busy === 'download'}
                onPress={() =>
                  void (local
                    ? run('open', () => openDocumentElsewhere(doc))
                    : run('download', async () => {
                        await ensureLocalCopy(doc);
                        toast.success('Downloaded');
                      }))
                }
              />
            </View>
          </View>
          <Text variant="caption" color="textTertiary">
            Sharing opens your phone&apos;s share sheet. You choose the app and the person — nothing is sent automatically.
          </Text>
        </View>

        <View>
          <View style={styles.sectionHead}>
            <GroupLabel title="Linked contacts" style={styles.noMargin} />
            <Button label="Link" icon={UserPlus} size="sm" variant="ghost" onPress={() => setPickerOpen(true)} />
          </View>
          {linked.length ? (
            <ListGroup>
              {linked.map((c) => (
                <ListRow
                  key={c.id}
                  title={displayName(c)}
                  subtitle={c.company || undefined}
                  onPress={() => router.push({ pathname: '/contact/[id]', params: { id: c.id } })}
                  trailing={
                    <IconButton
                      icon={X}
                      size={32}
                      accessibilityLabel={`Unlink ${displayName(c)}`}
                      onPress={() => void documentsRepo.unlinkDocument(doc.id, c.id)}
                    />
                  }
                />
              ))}
            </ListGroup>
          ) : (
            <Text variant="subhead" color="textTertiary">
              Link contacts to see this document on their profile. Sending it to someone from their profile links it
              automatically.
            </Text>
          )}
        </View>
      </View>

      <ContactPickerSheet
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Link to contacts"
        multiple
        selectedIds={linked.map((c) => c.id)}
        onSelect={(c) => {
          if (linked.some((x) => x.id === c.id)) void documentsRepo.unlinkDocument(doc.id, c.id);
          else void documentsRepo.linkDocument(doc.id, c.id);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  root: { gap: 18, paddingTop: 4 },
  preview: { width: '100%', aspectRatio: 4 / 3 },
  fileCard: { alignItems: 'center', gap: 8, paddingVertical: 28 },
  form: { gap: 12 },
  actions: { gap: 10 },
  row: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  noMargin: { marginBottom: 0, marginTop: 0 },
});
