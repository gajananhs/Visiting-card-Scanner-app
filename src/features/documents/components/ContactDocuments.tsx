import { Share2 } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { BottomSheet, IconButton, ListGroup, SearchBar, Text } from '@/components/ui';
import { documentsRepo } from '@/db';
import { ProfileSection } from '@/features/contacts/components/ProfileSection';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { displayName } from '@/lib/strings';
import { toast } from '@/stores/toastStore';
import type { Contact, DocumentItem } from '@/types/models';

import { pickDocumentFile, shareDocument, type PickedDocument } from '../service';
import { AddDocumentSheet } from './AddDocumentSheet';
import { DocumentRow } from './DocumentRow';

/**
 * Documents on a contact's profile: ones already sent or linked to them, then
 * ones about their company. Sharing is always chosen by the person.
 */
export function ContactDocuments({ contact }: { contact: Contact }) {
  const name = displayName(contact);
  const { data: docs = [] } = useLiveQuery(
    () => documentsRepo.documentsForContact(contact.id, contact.company),
    [contact.id, contact.company],
    ['documents', 'document_links'],
  );
  const [chooser, setChooser] = useState(false);
  const [picked, setPicked] = useState<PickedDocument | null>(null);
  const [sharing, setSharing] = useState<string | null>(null);

  const send = async (doc: DocumentItem) => {
    setSharing(doc.id);
    try {
      const r = await shareDocument(doc, { id: contact.id, name });
      if (r === 'shared') toast.success(`Recorded: sent "${doc.title}"`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not share the document');
    } finally {
      setSharing(null);
    }
  };

  const addNew = async () => {
    try {
      const file = await pickDocumentFile();
      if (file) setPicked(file);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not open the file');
    }
  };

  return (
    <ProfileSection
      title="Documents"
      actions={[
        { label: 'Send', onPress: () => setChooser(true) },
        { label: 'Add', onPress: () => void addNew() },
      ]}
    >
      {docs.length ? (
        <ListGroup>
          {docs.map((d) => (
            <DocumentRow
              key={d.id}
              doc={d}
              showCompany={!d.linked}
              trailing={
                <IconButton
                  icon={Share2}
                  size={34}
                  accessibilityLabel={`Send ${d.title} to ${name}`}
                  disabled={sharing === d.id}
                  onPress={() => void send(d)}
                />
              }
            />
          ))}
        </ListGroup>
      ) : (
        <Text variant="subhead" color="textTertiary">
          Send a brochure or price list from your library. You pick the app and confirm before anything is recorded.
        </Text>
      )}

      <DocumentChooser
        visible={chooser}
        onClose={() => setChooser(false)}
        onChoose={(d) => {
          setChooser(false);
          void send(d);
        }}
      />
      <AddDocumentSheet
        picked={picked}
        defaultCompany={contact.company}
        onClose={() => setPicked(null)}
        onSaved={async (id) => {
          await documentsRepo.linkDocument(id, contact.id);
          toast.success('Added and linked');
        }}
      />
    </ProfileSection>
  );
}

function DocumentChooser({
  visible,
  onClose,
  onChoose,
}: {
  visible: boolean;
  onClose: () => void;
  onChoose: (d: DocumentItem) => void;
}) {
  const [query, setQuery] = useState('');
  const { data: docs = [] } = useLiveQuery(
    () => (visible ? documentsRepo.listDocuments({ search: query }) : Promise.resolve([])),
    [visible, query],
    ['documents'],
  );
  return (
    <BottomSheet visible={visible} onClose={onClose} title="Choose a document" subtitle="The share sheet opens next">
      <View style={styles.body}>
        <SearchBar value={query} onChangeText={setQuery} placeholder="Search the library" />
        <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
          {docs.length ? (
            <ListGroup>
              {docs.map((d) => (
                <DocumentRow key={d.id} doc={d} onPress={() => onChoose(d)} />
              ))}
            </ListGroup>
          ) : (
            <Text variant="subhead" color="textTertiary">
              {query ? 'No matches.' : 'Your library is empty. Add documents from Profile → Documents.'}
            </Text>
          )}
        </ScrollView>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: 12 },
  list: { maxHeight: 420 },
});
