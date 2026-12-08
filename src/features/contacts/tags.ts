import { getDatabase } from '@/db/client';
import { updateRow } from '@/db/mutations';

/** Changes a tag's colour (synced like any other tag edit). */
export async function setTagColor(id: string, color: string): Promise<void> {
  await updateRow('tags', id, { color }, getDatabase());
}
