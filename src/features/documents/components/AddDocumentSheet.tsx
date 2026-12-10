import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { BottomSheet, Button, Chip, GroupLabel, Text, TextField } from '@/components/ui';
import { documentsRepo } from '@/db';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { haptics } from '@/lib/haptics';
import { toast } from '@/stores/toastStore';

import { SUGGESTED_DOCUMENT_CATEGORIES, formatBytes, titleFromFileName } from '../rules';
import { addDocument, type PickedDocument } from '../service';

/**
 * Details for a newly picked file (title, category, company) before it is
 * saved to the library. Optionally links it to a contact.
 */
export function AddDocumentSheet({
  picked,
  onClose,
  onSaved,
  defaultCompany = '',
}: {
  picked: PickedDocument | null;
  onClose: () => void;
  onSaved?: (id: string) => void | Promise<void>;
  defaultCompany?: string;
}) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [company, setCompany] = useState('');
  const [saving, setSaving] = useState(false);
  const [prev, setPrev] = useState<PickedDocument | null>(null);
  if (picked !== prev) {
    setPrev(picked);
    if (picked) {
      setTitle(titleFromFileName(picked.name));
      setCategory('');
      setCompany(defaultCompany);
    }
  }
  const { data: used = [] } = useLiveQuery(() => documentsRepo.listDocumentCategories(), [], ['documents']);
  const categories = [...new Set([...used, ...SUGGESTED_DOCUMENT_CATEGORIES])].slice(0, 12);

  const save = async () => {
    if (!picked) return;
    setSaving(true);
    try {
      const id = await addDocument(picked, { title, category, company });
      haptics.success();
      await onSaved?.(id);
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not add the document');
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet visible={!!picked} onClose={onClose} title="Add to library" subtitle={picked ? `${picked.name} · ${formatBytes(picked.size)}` : undefined}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <TextField label="Title" value={title} onChangeText={setTitle} maxLength={120} />
        <View>
          <GroupLabel title="Category" />
          <View style={styles.chips}>
            {categories.map((c) => (
              <Chip
                key={c}
                label={c}
                size="sm"
                selected={category.toLowerCase() === c.toLowerCase()}
                onPress={() => setCategory(category.toLowerCase() === c.toLowerCase() ? '' : c)}
              />
            ))}
          </View>
          <TextField value={category} onChangeText={setCategory} placeholder="Or type your own" maxLength={60} />
        </View>
        <TextField
          label="Company (optional)"
          value={company}
          onChangeText={setCompany}
          placeholder="Shown for contacts from this company"
          maxLength={120}
        />
        <Text variant="caption" color="textTertiary">
          Stored privately in your account when you are signed in. Other phones download it only when you open it.
        </Text>
      </ScrollView>
      <View style={styles.buttons}>
        <Button label="Save" fullWidth loading={saving} onPress={() => void save()} />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  scroll: { maxHeight: 480 },
  body: { gap: 14, paddingBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  buttons: { paddingTop: 12 },
});
