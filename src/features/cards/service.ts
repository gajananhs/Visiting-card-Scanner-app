import { cardsRepo, getDatabase } from '@/db';
import { isValidSlug, uuid } from '@/lib/ids';
import { fileExists, persistFile } from '@/services/files';
import { supabase } from '@/services/supabase/client';
import { getSettings } from '@/stores/settingsStore';
import { useAuthStore } from '@/stores/authStore';
import type { CardKind, DigitalCard } from '@/types/models';

import { applyFormValues, type CardFormValues } from './form';
import { cardDefaults } from './model';
import { publicCardUrl } from './payload';
import type { PublicCardPayload } from './publicCard';

/** Creates a card pre-filled from the account / local profile and returns its id. */
export async function createCardForUser(kind: CardKind): Promise<string> {
  const user = useAuthStore.getState().user;
  const name = user?.fullName.trim() || getSettings().localDisplayName.trim() || '';
  return cardsRepo.createCard(kind, { fullName: name, email: user?.email ?? '' });
}

/**
 * In-memory card used by the Create New Card flow before anything is saved.
 * It never touches the database; `createCardFromForm` persists it on Save.
 */
export function draftCard(kind: CardKind = 'personal'): DigitalCard {
  const user = useAuthStore.getState().user;
  const d = cardDefaults();
  const now = new Date().toISOString();
  return {
    id: 'draft',
    kind,
    label: 'My card',
    slug: '',
    isActive: true,
    isPrimary: false,
    theme: d.theme,
    fields: { ...d.fields, fullName: user?.fullName.trim() || getSettings().localDisplayName.trim() || '', email: user?.email ?? '' },
    visibility: d.visibility,
    photoLocalUri: null,
    photoUrl: null,
    logoLocalUri: null,
    logoUrl: null,
    viewCount: 0,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
}

/** Creates a new card from reviewed form values. Existing cards are never modified. */
export async function createCardFromForm(values: CardFormValues): Promise<string> {
  const id = await cardsRepo.createCard(values.kind, values.fields);
  const created = await cardsRepo.getCard(id);
  if (!created) throw new Error('Could not create the card');
  await cardsRepo.saveCard(applyFormValues(created, values));
  return id;
}

/** Gives the copy its own image files so editing one card never deletes the other's photo. */
async function copyAsset(uri: string | null, kind: 'photo' | 'logo'): Promise<string | null> {
  if (!uri || !fileExists(uri)) return null;
  return persistFile(uri, 'assets', `${kind}-${uuid()}`, kind === 'photo' ? 'jpg' : 'png');
}

export async function duplicateCard(card: DigitalCard): Promise<string> {
  const id = await cardsRepo.createCard(card.kind, card.fields);
  const copy = await cardsRepo.getCard(id);
  if (copy) {
    await cardsRepo.saveCard({
      ...copy,
      label: `${card.label || 'Card'} copy`.slice(0, 40),
      theme: card.theme,
      visibility: card.visibility,
      photoLocalUri: await copyAsset(card.photoLocalUri, 'photo'),
      logoLocalUri: await copyAsset(card.logoLocalUri, 'logo'),
    });
  }
  return id;
}

export type LinkStatus =
  /** Link works (card synced and active). */
  | 'live'
  /** Card has local changes waiting to upload — the link may show older data or not exist yet. */
  | 'pending'
  /** Public link switched off by the user. */
  | 'inactive'
  /** No account / not signed in: cards stay on this device. */
  | 'signed-out'
  /** This build has no card website configured. */
  | 'no-site'
  /** This build has no Supabase backend. */
  | 'no-cloud';

export const LINK_STATUS_COPY: Record<LinkStatus, { title: string; detail: string }> = {
  live: { title: 'Public link is live', detail: 'Anyone with the link or QR code sees your public fields.' },
  pending: { title: 'Publishing changes…', detail: 'Your latest edits upload as soon as you are online.' },
  inactive: { title: 'Public link is off', detail: 'The link and its QR code show “card unavailable”. The offline vCard QR still works.' },
  'signed-out': { title: 'Sign in to get a link', detail: 'Until then, share with the offline vCard QR — it works without internet.' },
  'no-site': { title: 'Card website not set up', detail: 'Set EXPO_PUBLIC_CARD_BASE_URL to enable links. The vCard QR works offline.' },
  'no-cloud': { title: 'Cloud not configured', detail: 'This build runs in local mode. Use the offline vCard QR to share.' },
};

export async function cardHasPendingSync(cardId: string): Promise<boolean> {
  const row = await getDatabase().getFirstAsync<{ n: number }>(
    "SELECT COUNT(*) AS n FROM sync_queue WHERE table_name = 'digital_cards' AND row_id = ?",
    [cardId],
  );
  return (row?.n ?? 0) > 0;
}

export function linkStatus(card: Pick<DigitalCard, 'isActive' | 'slug'>, opts: { signedIn: boolean; pending: boolean }): LinkStatus {
  if (!publicCardUrl(card.slug)) return 'no-site';
  if (!supabase) return 'no-cloud';
  if (!opts.signedIn) return 'signed-out';
  if (!card.isActive) return 'inactive';
  return opts.pending ? 'pending' : 'live';
}

/** Pulls server-side view counters for the user's cards (best effort). */
export async function refreshCardViewCounts(): Promise<void> {
  if (!supabase || useAuthStore.getState().status !== 'signedIn') return;
  const { data, error } = await supabase.from('digital_cards').select('id, view_count').is('deleted_at', null);
  if (error || !data) return;
  for (const row of data as { id: string; view_count: number | null }[]) {
    await cardsRepo.setCardRemoteMeta(row.id, { viewCount: row.view_count ?? 0 });
  }
}

export async function findOwnCardBySlug(slug: string): Promise<DigitalCard | null> {
  const cards = await cardsRepo.listCards();
  return cards.find((c) => c.slug === slug) ?? null;
}

export type PublicCardResult =
  | { status: 'ok'; card: PublicCardPayload }
  | { status: 'not-found' }
  | { status: 'unavailable' }
  | { status: 'error'; message: string };

/** Fetches someone's public card through the `get_public_card` RPC. */
export async function fetchPublicCard(slug: string): Promise<PublicCardResult> {
  if (!isValidSlug(slug)) return { status: 'not-found' };
  if (!supabase) return { status: 'unavailable' };
  const { data, error } = await supabase.rpc('get_public_card', { p_slug: slug });
  if (error) {
    const m = error.message.toLowerCase();
    return { status: 'error', message: m.includes('fetch') || m.includes('network') ? 'No connection. Check your internet and try again.' : error.message };
  }
  if (!data) return { status: 'not-found' };
  return { status: 'ok', card: data as PublicCardPayload };
}
