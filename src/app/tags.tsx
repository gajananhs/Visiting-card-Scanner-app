import { Check, Plus, Tag as TagIcon, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  BottomSheet,
  Button,
  EmptyState,
  ListGroup,
  ListRow,
  ScalePressable,
  Screen,
  ScreenHeader,
  Text,
  TextField,
} from '@/components/ui';
import { tagsRepo } from '@/db';
import type { TagWithCount } from '@/db/repositories/tags';
import { MODAL_EDGES } from '@/features/contacts/hooks';
import { setTagColor } from '@/features/contacts/tags';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { pluralize } from '@/lib/strings';
import { confirm } from '@/stores/dialogStore';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';

export default function ManageTagsScreen() {
  const theme = useTheme();
  const { data: tags = [], loading } = useLiveQuery(() => tagsRepo.listTags(), [], ['tags', 'contact_tags', 'contacts']);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<TagWithCount | null>(null);

  const create = async () => {
    const n = name.trim();
    if (!n) return;
    if (tags.some((t) => t.name.toLowerCase() === n.toLowerCase())) {
      toast.info(`“${n}” already exists`);
      return;
    }
    try {
      await tagsRepo.ensureTag(n);
      setName('');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not create tag');
    }
  };

  return (
    <Screen edges={MODAL_EDGES} keyboard header={<ScreenHeader title="Tags" back="close" />}>
      <View style={styles.createRow}>
        <TextField
          value={name}
          onChangeText={setName}
          placeholder="New tag, e.g. Hot lead, Supplier"
          containerStyle={styles.flex}
          returnKeyType="done"
          onSubmitEditing={create}
          autoCapitalize="sentences"
          accessibilityLabel="New tag name"
        />
        <Button label="Add" icon={Plus} onPress={create} disabled={!name.trim()} />
      </View>

      {!loading && !tags.length ? (
        <EmptyState
          icon={TagIcon}
          title="No tags yet"
          message="Tags group contacts by lead stage, industry or event — then filter your list in one tap."
          compact
        />
      ) : (
        <ListGroup style={{ marginTop: theme.spacing.xl }}>
          {tags.map((t) => (
            <ListRow
              key={t.id}
              title={t.name}
              subtitle={pluralize(t.contactCount, 'contact')}
              leading={<View style={[styles.swatch, { backgroundColor: t.color }]} />}
              chevron
              onPress={() => setEditing(t)}
            />
          ))}
        </ListGroup>
      )}

      <EditTagSheet tag={editing} existing={tags} onClose={() => setEditing(null)} />
    </Screen>
  );
}

function EditTagSheet({ tag, existing, onClose }: { tag: TagWithCount | null; existing: TagWithCount[]; onClose: () => void }) {
  const theme = useTheme();
  const [name, setName] = useState('');
  const [color, setColor] = useState('');
  const [lastId, setLastId] = useState<string | null>(null);

  if (tag && tag.id !== lastId) {
    setLastId(tag.id);
    setName(tag.name);
    setColor(tag.color);
  }

  const save = async () => {
    if (!tag) return;
    const n = name.trim();
    if (!n) {
      toast.error('Tag name cannot be empty');
      return;
    }
    if (existing.some((t) => t.id !== tag.id && t.name.toLowerCase() === n.toLowerCase())) {
      toast.error(`A tag called “${n}” already exists`);
      return;
    }
    if (n !== tag.name) await tagsRepo.renameTag(tag.id, n);
    if (color !== tag.color) await setTagColor(tag.id, color);
    onClose();
  };

  const remove = async () => {
    if (!tag) return;
    const ok = await confirm({
      title: `Delete “${tag.name}”?`,
      message: tag.contactCount
        ? `It is removed from ${pluralize(tag.contactCount, 'contact')}. The contacts themselves are kept.`
        : undefined,
      confirmLabel: 'Delete tag',
      destructive: true,
    });
    if (!ok) return;
    await tagsRepo.deleteTag(tag.id);
    onClose();
  };

  return (
    <BottomSheet visible={!!tag} onClose={onClose} title="Edit tag">
      <View style={styles.sheet}>
        <TextField label="Name" value={name} onChangeText={setName} autoCapitalize="sentences" />
        <View style={styles.colors} accessibilityRole="radiogroup" accessibilityLabel="Tag colour">
          {tagsRepo.TAG_COLORS.map((c) => (
            <ScalePressable
              key={c}
              onPress={() => setColor(c)}
              haptic="selection"
              accessibilityRole="radio"
              accessibilityState={{ checked: color === c }}
              accessibilityLabel={`Colour ${c}`}
              style={[styles.colorDot, { backgroundColor: c, borderColor: color === c ? theme.colors.text : 'transparent' }]}
            >
              {color === c ? <Check size={16} color="#fff" strokeWidth={3} /> : null}
            </ScalePressable>
          ))}
        </View>
        <Button label="Save" onPress={save} fullWidth size="lg" />
        <Pressable onPress={remove} accessibilityRole="button" style={styles.delete} hitSlop={8}>
          <Trash2 size={16} color={theme.colors.danger} />
          <Text variant="subhead" weight="semibold" color="danger">
            Delete tag
          </Text>
        </Pressable>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  createRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 4 },
  swatch: { width: 14, height: 14, borderRadius: 7 },
  sheet: { gap: 18 },
  colors: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  colorDot: { width: 36, height: 36, borderRadius: 18, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  delete: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44 },
});
