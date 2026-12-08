import { publicSlug, uuid } from '@/lib/ids';
import type { CardKind, DigitalCard } from '@/types/models';

import { CARD_KINDS, cardDefaults, defaultCardTheme, defaultVisibility, emptyCardFields } from '@/features/cards/model';

import { getDatabase } from '../client';
import { emitChange } from '../events';
import { toJson } from '../json';
import { mapCard, type CardRow } from '../mappers';
import { insertRow, softDeleteWhere, updateRow, type Row } from '../mutations';
import type { Database } from '../types';

export async function listCards(db: Database = getDatabase()): Promise<DigitalCard[]> {
  const rows = await db.getAllAsync<CardRow>(
    'SELECT * FROM digital_cards WHERE deleted_at IS NULL ORDER BY is_primary DESC, created_at ASC',
  );
  return rows.map((r) => mapCard(r, cardDefaults()));
}

export async function getCard(id: string, db: Database = getDatabase()): Promise<DigitalCard | null> {
  const row = await db.getFirstAsync<CardRow>('SELECT * FROM digital_cards WHERE id = ? AND deleted_at IS NULL', [id]);
  return row ? mapCard(row, cardDefaults()) : null;
}

export async function getPrimaryCard(db: Database = getDatabase()): Promise<DigitalCard | null> {
  const row = await db.getFirstAsync<CardRow>(
    'SELECT * FROM digital_cards WHERE deleted_at IS NULL ORDER BY is_primary DESC, created_at ASC LIMIT 1',
  );
  return row ? mapCard(row, cardDefaults()) : null;
}

export async function createCard(
  kind: CardKind,
  prefill: Partial<DigitalCard['fields']> = {},
  db: Database = getDatabase(),
): Promise<string> {
  const id = uuid();
  const meta = CARD_KINDS.find((k) => k.kind === kind) ?? CARD_KINDS[0];
  const existing = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM digital_cards WHERE deleted_at IS NULL');
  await insertRow(
    'digital_cards',
    {
      id,
      kind,
      label: `${meta.label} card`,
      slug: publicSlug(),
      is_active: 1,
      is_primary: (existing?.n ?? 0) === 0 ? 1 : 0,
      theme: toJson({ ...defaultCardTheme(), templateId: meta.template }),
      fields: toJson({ ...emptyCardFields(), ...prefill }),
      visibility: toJson(defaultVisibility()),
      photo_local_uri: null,
      photo_url: null,
      logo_local_uri: null,
      logo_url: null,
      view_count: 0,
    },
    db,
  );
  return id;
}

export async function saveCard(card: DigitalCard, db: Database = getDatabase()): Promise<void> {
  const patch: Row = {
    kind: card.kind,
    label: card.label.trim(),
    is_active: card.isActive ? 1 : 0,
    theme: toJson(card.theme),
    fields: toJson(card.fields),
    visibility: toJson(card.visibility),
    photo_local_uri: card.photoLocalUri,
    logo_local_uri: card.logoLocalUri,
  };
  // A new local image invalidates the previously uploaded public URL.
  const prev = await getCard(card.id, db);
  if (prev && prev.photoLocalUri !== card.photoLocalUri) patch.photo_url = null;
  if (prev && prev.logoLocalUri !== card.logoLocalUri) patch.logo_url = null;
  await updateRow('digital_cards', card.id, patch, db);
}

export async function setCardActive(id: string, active: boolean, db: Database = getDatabase()) {
  await updateRow('digital_cards', id, { is_active: active ? 1 : 0 }, db);
}

export async function setPrimaryCard(id: string, db: Database = getDatabase()) {
  const cards = await listCards(db);
  for (const c of cards) {
    const shouldBe = c.id === id;
    if (c.isPrimary !== shouldBe) await updateRow('digital_cards', c.id, { is_primary: shouldBe ? 1 : 0 }, db);
  }
}

/** Issues a new public identifier; the previous QR code and link stop working. */
export async function regenerateSlug(id: string, db: Database = getDatabase()): Promise<string> {
  const slug = publicSlug();
  await updateRow('digital_cards', id, { slug }, db);
  return slug;
}

export async function deleteCard(id: string, db: Database = getDatabase()) {
  const card = await getCard(id, db);
  await softDeleteWhere('digital_cards', 'id = ?', [id], db);
  if (card?.isPrimary) {
    const next = await getPrimaryCard(db);
    if (next) await setPrimaryCard(next.id, db);
  }
}

/** Device-only bookkeeping after an upload / view-count refresh. */
export async function setCardRemoteMeta(
  id: string,
  meta: { photoUrl?: string | null; logoUrl?: string | null; viewCount?: number },
  db: Database = getDatabase(),
) {
  const sets: string[] = [];
  const params: (string | number | null)[] = [];
  if (meta.photoUrl !== undefined) {
    sets.push('photo_url = ?');
    params.push(meta.photoUrl);
  }
  if (meta.logoUrl !== undefined) {
    sets.push('logo_url = ?');
    params.push(meta.logoUrl);
  }
  if (meta.viewCount !== undefined) {
    sets.push('view_count = ?');
    params.push(meta.viewCount);
  }
  if (!sets.length) return;
  await db.runAsync(`UPDATE digital_cards SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
  emitChange('digital_cards');
}
