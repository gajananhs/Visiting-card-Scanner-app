import { create } from 'zustand';

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

export interface ActionSheetOption {
  label: string;
  value: string;
  destructive?: boolean;
  description?: string;
}

export interface ActionSheetOptions {
  title?: string;
  message?: string;
  options: ActionSheetOption[];
}

type Pending =
  | { type: 'confirm'; options: ConfirmOptions; resolve: (value: boolean) => void }
  | { type: 'sheet'; options: ActionSheetOptions; resolve: (value: string | null) => void };

interface DialogState {
  pending: Pending | null;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  actionSheet: (options: ActionSheetOptions) => Promise<string | null>;
  resolve: (value: boolean | string | null) => void;
}

export const useDialogStore = create<DialogState>((set, get) => ({
  pending: null,
  confirm: (options) =>
    new Promise<boolean>((resolve) => {
      get().resolve(null);
      set({ pending: { type: 'confirm', options, resolve } });
    }),
  actionSheet: (options) =>
    new Promise<string | null>((resolve) => {
      get().resolve(null);
      set({ pending: { type: 'sheet', options, resolve } });
    }),
  resolve: (value) => {
    const pending = get().pending;
    if (!pending) return;
    set({ pending: null });
    if (pending.type === 'confirm') pending.resolve(Boolean(value));
    else pending.resolve(typeof value === 'string' ? value : null);
  },
}));

export const confirm = (options: ConfirmOptions) => useDialogStore.getState().confirm(options);
export const actionSheet = (options: ActionSheetOptions) => useDialogStore.getState().actionSheet(options);
