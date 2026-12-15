import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { Camera, UserX } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Avatar, Button, EmptyState, Screen, ScreenHeader, ScalePressable, Text } from '@/components/ui';
import { contactsRepo } from '@/db';
import { ContactDraftEditor } from '@/features/contacts/components/ContactDraftEditor';
import { draftFromContact } from '@/features/contacts/draft';
import { isDirty, MODAL_EDGES, prepareDraft, useContact } from '@/features/contacts/hooks';
import type { ContactDraftErrors } from '@/features/contacts/validation';
import { haptics } from '@/lib/haptics';
import { uuid } from '@/lib/ids';
import { displayName } from '@/lib/strings';
import { deleteFileQuietly, persistFile } from '@/services/files';
import { actionSheet, confirm } from '@/stores/dialogStore';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';
import type { ContactDraft } from '@/types/models';

export default function EditContactScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: contact, loading } = useContact(id);
  const [initial, setInitial] = useState<ContactDraft | null>(null);
  const [draft, setDraft] = useState<ContactDraft | null>(null);
  const [errors, setErrors] = useState<ContactDraftErrors>({});
  const [saving, setSaving] = useState(false);

  // Initialise once (during render); later live updates (e.g. sync) must not clobber the user's edits.
  if (contact && !initial) {
    const d = draftFromContact(contact);
    setInitial(d);
    setDraft(d);
  }

  if (!draft || !initial) {
    return (
      <Screen edges={MODAL_EDGES} header={<ScreenHeader title="Edit contact" back="close" />}>
        {!loading && contact === null ? (
          <EmptyState icon={UserX} title="Contact not found" message="It may have been deleted on another device." />
        ) : null}
      </Screen>
    );
  }

  const update = (patch: Partial<ContactDraft>) => {
    setDraft((d) => (d ? { ...d, ...patch } : d));
    if (Object.keys(errors).length) setErrors({});
  };

  const close = async () => {
    if (isDirty(draft, initial)) {
      const discard = await confirm({
        title: 'Discard changes?',
        confirmLabel: 'Discard',
        cancelLabel: 'Keep editing',
        destructive: true,
      });
      if (!discard) return;
      if (draft.avatarUri && draft.avatarUri !== initial.avatarUri) deleteFileQuietly(draft.avatarUri);
    }
    router.back();
  };

  const pickPhoto = async (fromCamera: boolean) => {
    const perm = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      toast.error(fromCamera ? 'Camera access is off. Enable it in Settings.' : 'Photo access is off. Enable it in Settings.');
      return;
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8 };
    const res = fromCamera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (res.canceled || !res.assets[0]) return;
    const uri = await persistFile(res.assets[0].uri, 'cards', `avatar-${uuid()}`, 'jpg');
    update({ avatarUri: uri });
  };

  const photoMenu = async () => {
    const choice = await actionSheet({
      title: 'Contact photo',
      options: [
        { label: 'Take photo', value: 'camera' },
        { label: 'Choose from library', value: 'library' },
        ...(draft.avatarUri ? [{ label: 'Remove photo', value: 'remove', destructive: true }] : []),
      ],
    });
    if (choice === 'camera') await pickPhoto(true);
    if (choice === 'library') await pickPhoto(false);
    if (choice === 'remove') update({ avatarUri: null });
  };

  const save = async () => {
    const { draft: clean, ok, errors: errs } = prepareDraft(draft);
    if (!ok) {
      setErrors(errs);
      haptics.error();
      toast.error(errs.fullName ?? 'Please fix the highlighted fields');
      return;
    }
    setSaving(true);
    try {
      await contactsRepo.updateContact(id, clean);
      if (initial.avatarUri && initial.avatarUri !== clean.avatarUri) deleteFileQuietly(initial.avatarUri);
      haptics.success();
      router.back();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save changes');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen
      edges={MODAL_EDGES}
      keyboard
      header={<ScreenHeader title="Edit contact" back="close" onBack={close} />}
      footer={<Button label="Save changes" onPress={save} loading={saving} fullWidth size="lg" />}
    >
      <View style={styles.photoRow}>
        <ScalePressable
          onPress={photoMenu}
          accessibilityRole="button"
          accessibilityLabel="Change contact photo"
          style={styles.photo}
        >
          <Avatar name={displayName(draft)} uri={draft.avatarUri} size={84} />
          <View style={[styles.cameraBadge, { backgroundColor: theme.colors.primary, borderColor: theme.colors.background }]}>
            <Camera size={14} color={theme.colors.onPrimary} />
          </View>
        </ScalePressable>
        <Text variant="footnote" color="textSecondary">
          {draft.avatarUri ? 'Tap to change photo' : 'Add a photo'}
        </Text>
      </View>
      <ContactDraftEditor value={draft} onChange={update} errors={errors} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  photoRow: { alignItems: 'center', gap: 8, paddingTop: 4, paddingBottom: 24 },
  photo: { width: 84, height: 84 },
  cameraBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
  },
});
