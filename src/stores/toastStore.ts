import { create } from 'zustand';

export type ToastTone = 'neutral' | 'success' | 'error' | 'info';

export interface Toast {
  id: number;
  message: string;
  tone: ToastTone;
  actionLabel?: string;
  onAction?: () => void;
  durationMs: number;
}

interface ToastState {
  current: Toast | null;
  show: (toast: Omit<Toast, 'id' | 'durationMs' | 'tone'> & Partial<Pick<Toast, 'durationMs' | 'tone'>>) => void;
  dismiss: (id?: number) => void;
}

let nextId = 1;

export const useToastStore = create<ToastState>((set, get) => ({
  current: null,
  show: (toast) =>
    set({
      current: { id: nextId++, tone: 'neutral', durationMs: 2800, ...toast },
    }),
  dismiss: (id) => {
    const current = get().current;
    if (!current || (id !== undefined && current.id !== id)) return;
    set({ current: null });
  },
}));

/** Imperative helper usable outside React components. */
export const toast = {
  show: (message: string, tone: ToastTone = 'neutral') => useToastStore.getState().show({ message, tone }),
  success: (message: string) => useToastStore.getState().show({ message, tone: 'success' }),
  error: (message: string) => useToastStore.getState().show({ message, tone: 'error', durationMs: 4200 }),
  info: (message: string) => useToastStore.getState().show({ message, tone: 'info' }),
};
