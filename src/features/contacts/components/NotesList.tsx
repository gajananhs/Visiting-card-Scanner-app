import { Mic, NotebookPen, Users } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Card, Text } from '@/components/ui';
import { notesRepo } from '@/db';
import { VoiceNotePlayer } from '@/features/notes/VoiceNotePlayer';
import { formatDateTime } from '@/lib/dates';
import { deleteFileQuietly } from '@/services/files';
import { actionSheet, confirm } from '@/stores/dialogStore';
import { useTheme } from '@/theme';
import type { ContactNote } from '@/types/models';

const KIND_META = {
  text: { icon: NotebookPen, label: 'Note' },
  meeting: { icon: Users, label: 'Meeting' },
  voice: { icon: Mic, label: 'Voice note' },
} as const;

/** `about` adds a name to each note, e.g. the contact when listing an event's notes. */
export function NotesList({ notes, about }: { notes: ContactNote[]; about?: (note: ContactNote) => string }) {
  const theme = useTheme();

  const menu = async (note: ContactNote) => {
    const choice = await actionSheet({
      options: [{ label: 'Delete note', value: 'delete', destructive: true }],
    });
    if (choice !== 'delete') return;
    const ok = await confirm({ title: 'Delete this note?', confirmLabel: 'Delete', destructive: true });
    if (!ok) return;
    await notesRepo.deleteNote(note.id);
    if (note.audioLocalUri) deleteFileQuietly(note.audioLocalUri);
  };

  return (
    <View style={styles.list}>
      {notes.map((n) => {
        const meta = KIND_META[n.kind];
        const Icon = meta.icon;
        return (
          <Card key={n.id} onLongPress={() => void menu(n)} accessibilityLabel={`${meta.label}. Long press for options`} style={styles.card}>
            <View style={styles.head}>
              <Icon size={14} color={theme.colors.textTertiary} />
              <Text variant="caption" color="textTertiary">
                {about ? `${about(n)} · ` : ''}
                {meta.label} · {formatDateTime(n.createdAt)}
              </Text>
            </View>
            {n.kind === 'voice' ? <VoiceNotePlayer uri={n.audioLocalUri} durationMs={n.durationMs} /> : null}
            {n.body ? (
              <Text variant="callout" selectable>
                {n.body}
              </Text>
            ) : null}
            {n.transcript ? (
              <Text variant="footnote" color="textSecondary" selectable>
                {n.transcript}
              </Text>
            ) : null}
          </Card>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  card: { gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
