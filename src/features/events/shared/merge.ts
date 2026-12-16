import type { SharedContact } from './types';

export interface SharedContactItem {
  contact: SharedContact;
  /** Shared from this phone and not uploaded yet (others can't see it yet). */
  pending: boolean;
  /** Shared by the signed-in user. */
  mine: boolean;
}

/**
 * The event's shared cards as one list: what the server returned, plus cards
 * this phone shared that are not uploaded yet (offline scans). A row is listed
 * once; while a local edit is waiting to upload, the local version is shown.
 */
export function mergeSharedLists(
  server: SharedContact[],
  local: SharedContact[],
  pendingIds: Set<string>,
  myUserId: string | null,
): SharedContactItem[] {
  const byId = new Map<string, SharedContactItem>();
  for (const c of server) {
    if (c.deletedAt) continue;
    byId.set(c.id, { contact: c, pending: false, mine: !!myUserId && c.userId === myUserId });
  }
  for (const c of local) {
    if (c.deletedAt) {
      if (pendingIds.has(c.id)) byId.delete(c.id); // withdrawn here, not uploaded yet
      continue;
    }
    const pending = pendingIds.has(c.id);
    const onServer = byId.get(c.id);
    if (!onServer || pending) {
      byId.set(c.id, {
        contact: { ...c, cardImagePath: c.cardImagePath ?? onServer?.contact.cardImagePath ?? null },
        pending,
        mine: true,
      });
    } else {
      // Prefer the device copy of the image for the user's own cards.
      onServer.contact = { ...onServer.contact, cardImageLocalUri: c.cardImageLocalUri };
      onServer.mine = true;
    }
  }
  return [...byId.values()].sort((a, b) => Date.parse(b.contact.scannedAt) - Date.parse(a.contact.scannedAt));
}
