import { router } from 'expo-router';
import { FolderOpen, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Chip, EmptyState, IconButton, ListGroup, Screen, ScreenHeader, SearchBar, Text } from '@/components/ui';
import { documentsRepo } from '@/db';
import { AddDocumentSheet } from '@/features/documents/components/AddDocumentSheet';
import { DocumentRow } from '@/features/documents/components/DocumentRow';
import { pickDocumentFile, type PickedDocument } from '@/features/documents/service';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { pluralize } from '@/lib/strings';
import { toast } from '@/stores/toastStore';

export default function DocumentsScreen() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [picked, setPicked] = useState<PickedDocument | null>(null);
  const { data: docs, loading } = useLiveQuery(
    () => documentsRepo.listDocuments({ search: query, category }),
    [query, category],
    ['documents'],
  );
  const { data: categories = [] } = useLiveQuery(() => documentsRepo.listDocumentCategories(), [], ['documents']);

  const add = async () => {
    try {
      const file = await pickDocumentFile();
      if (file) setPicked(file);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not open the file');
    }
  };

  const empty = !loading && !query && !category && (docs?.length ?? 0) === 0;

  return (
    <Screen
      header={
        <ScreenHeader
          title="Documents"
          right={<IconButton icon={Plus} accessibilityLabel="Add a document" onPress={() => void add()} />}
        />
      }
    >
      {empty ? (
        <EmptyState
          icon={FolderOpen}
          title="Keep brochures at hand"
          message="Add brochures, price lists and presentations once, then share them with a contact in a couple of taps. PDF, images, Word, Excel and PowerPoint up to 25 MB."
          actionLabel="Add a document"
          onAction={() => void add()}
        />
      ) : (
        <View style={styles.root}>
          <SearchBar value={query} onChangeText={setQuery} placeholder="Search title, company, category" />
          {categories.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              <Chip label="All" selected={!category} onPress={() => setCategory(null)} />
              {categories.map((c) => (
                <Chip key={c} label={c} selected={category === c} onPress={() => setCategory(category === c ? null : c)} />
              ))}
            </ScrollView>
          ) : null}
          <Text variant="footnote" color="textTertiary">
            {docs ? pluralize(docs.length, 'document') : ' '}
          </Text>
          {docs?.length ? (
            <ListGroup>
              {docs.map((d) => (
                <DocumentRow key={d.id} doc={d} onPress={() => router.push({ pathname: '/documents/[id]', params: { id: d.id } })} />
              ))}
            </ListGroup>
          ) : (
            <EmptyState compact icon={FolderOpen} title="No matches" />
          )}
        </View>
      )}

      <AddDocumentSheet
        picked={picked}
        onClose={() => setPicked(null)}
        onSaved={(id) => {
          toast.success('Added to the library');
          router.push({ pathname: '/documents/[id]', params: { id } });
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12 },
  chips: { gap: 8 },
});
