import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { documentsRepo, notesRepo } from '@/db';
import { createSupabaseFiles } from '@/features/sync/supabaseRemote';
import { uuid } from '@/lib/ids';
import { areaDir, deleteFileQuietly, fileExists, persistFile } from '@/services/files';
import { supabase } from '@/services/supabase/client';
import { getCurrentUserId } from '@/stores/authStore';
import { confirm } from '@/stores/dialogStore';
import type { DocumentItem } from '@/types/models';

import { DOCUMENT_MIME_TYPES, resolveMimeType, titleFromFileName, validateDocument } from './rules';

/**
 * Document library use-cases. Files live in the app's `docs` folder and sync
 * to the private `documents` bucket. Other devices download a document only
 * when it is opened or shared, so large brochures do not fill every phone.
 * Nothing is ever sent automatically: sharing opens the system share sheet
 * and the person chooses the app and the recipient.
 */

export interface PickedDocument {
  uri: string;
  name: string;
  mimeType: string;
  size: number;
}

/** Opens the system file picker. Returns null if cancelled; throws a readable error for unsupported files. */
export async function pickDocumentFile(): Promise<PickedDocument | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: [...DOCUMENT_MIME_TYPES],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (res.canceled || !res.assets[0]) return null;
  const a = res.assets[0];
  const size = a.size ?? new File(a.uri).size ?? 0;
  const problem = validateDocument({ name: a.name, mimeType: a.mimeType, size });
  if (problem) {
    deleteFileQuietly(a.uri);
    throw new Error(problem);
  }
  return { uri: a.uri, name: a.name, mimeType: resolveMimeType(a.name, a.mimeType)!, size };
}

/** Copies the picked file into app storage and records it. */
export async function addDocument(
  picked: PickedDocument,
  details: { title: string; category: string; company: string },
): Promise<string> {
  const id = uuid();
  const ext = /\.([A-Za-z0-9]{1,8})$/.exec(picked.name)?.[1]?.toLowerCase() ?? 'bin';
  const localUri = await persistFile(picked.uri, 'docs', id, ext);
  deleteFileQuietly(picked.uri);
  try {
    await documentsRepo.createDocument({
      id,
      title: details.title.trim() || titleFromFileName(picked.name),
      category: details.category,
      company: details.company,
      fileName: picked.name,
      mimeType: picked.mimeType,
      sizeBytes: picked.size,
      localUri,
    });
  } catch (e) {
    deleteFileQuietly(localUri);
    throw e;
  }
  return id;
}

/** True when the file is on this device. */
export function isOnDevice(doc: DocumentItem): boolean {
  return !!doc.localUri && fileExists(doc.localUri);
}

/**
 * Makes sure the file is on this device, downloading it from the account if
 * needed. Throws a readable error when that is not possible (offline, signed
 * out, not uploaded yet from the other device).
 */
export async function ensureLocalCopy(doc: DocumentItem): Promise<string> {
  if (doc.localUri && fileExists(doc.localUri)) return doc.localUri;
  if (!doc.storagePath) {
    throw new Error('This file has not been uploaded from the device that added it yet. Open Event Card Scanner there and sync.');
  }
  if (!supabase || !getCurrentUserId()) throw new Error('Sign in to download this document.');
  const ext = /\.([A-Za-z0-9]{1,8})$/.exec(doc.fileName)?.[1]?.toLowerCase() ?? 'bin';
  try {
    const uri = await createSupabaseFiles(supabase).download('documents', doc.storagePath, doc.id, ext);
    await documentsRepo.setDocumentLocalUri(doc.id, uri);
    return uri;
  } catch {
    throw new Error('Could not download the document. Check your connection and try again.');
  }
}

/** Removes the downloaded copy to free space. Only allowed once the file is safely in the account. */
export async function removeLocalCopy(doc: DocumentItem): Promise<void> {
  if (!doc.storagePath) throw new Error('This file is only on this device. It cannot be removed until it has synced.');
  if (doc.localUri) deleteFileQuietly(doc.localUri);
  await documentsRepo.setDocumentLocalUri(doc.id, null);
}

/** A copy named like the original file, so recipients see "Brochure.pdf" rather than an id. */
async function shareCopy(localUri: string, fileName: string): Promise<string> {
  const safe = fileName.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 120) || 'document';
  const target = new File(areaDir('exports'), safe);
  if (target.exists) target.delete();
  await new File(localUri).copy(target);
  return target.uri;
}

/**
 * Opens the share sheet for one document. When shared for a contact, asks
 * whether it was actually sent before recording it on their timeline.
 */
export async function shareDocument(doc: DocumentItem, forContact?: { id: string; name: string }): Promise<'shared' | 'not-recorded'> {
  const local = await ensureLocalCopy(doc);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  const uri = await shareCopy(local, doc.fileName);
  await Sharing.shareAsync(uri, { mimeType: doc.mimeType, dialogTitle: doc.title });
  if (!forContact) return 'shared';
  const sent = await confirm({
    title: `Did you send it to ${forContact.name}?`,
    message: 'Event Card Scanner cannot see what happens in the other app. Only record it if you sent it.',
    confirmLabel: 'Yes, I sent it',
    cancelLabel: 'Not sent',
  });
  if (!sent) return 'not-recorded';
  await documentsRepo.linkDocument(doc.id, forContact.id);
  await notesRepo.logInteraction(forContact.id, 'document', `Sent "${doc.title}"`);
  return 'shared';
}

/** Opens a document in another app (PDF viewer, Office…) through the share sheet. */
export async function openDocumentElsewhere(doc: DocumentItem): Promise<void> {
  const local = await ensureLocalCopy(doc);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Opening files is not available on this device.');
  await Sharing.shareAsync(await shareCopy(local, doc.fileName), { mimeType: doc.mimeType, dialogTitle: `Open ${doc.title}` });
}

export async function deleteDocument(doc: DocumentItem): Promise<void> {
  const uri = await documentsRepo.deleteDocument(doc.id);
  if (uri) deleteFileQuietly(uri);
}
