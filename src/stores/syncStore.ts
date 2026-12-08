import { create } from 'zustand';

export type SyncState = 'disabled' | 'idle' | 'syncing' | 'offline' | 'error';

interface SyncStoreState {
  state: SyncState;
  online: boolean;
  pending: number;
  lastSyncedAt: string | null;
  lastError: string | null;
  lastConflicts: number;
  patch: (p: Partial<Omit<SyncStoreState, 'patch'>>) => void;
}

export const useSyncStore = create<SyncStoreState>((set) => ({
  state: 'disabled',
  online: true,
  pending: 0,
  lastSyncedAt: null,
  lastError: null,
  lastConflicts: 0,
  patch: (p) => set(p),
}));
