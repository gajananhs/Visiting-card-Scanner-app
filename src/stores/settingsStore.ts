import AsyncStorage from '@react-native-async-storage/async-storage';
import type { CountryCode } from 'libphonenumber-js';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type ThemeMode = 'system' | 'light' | 'dark';
export type OcrScript = 'latin' | 'devanagari' | 'chinese' | 'japanese' | 'korean';
export type ContactSortMode = 'name' | 'recent' | 'company';

export interface SettingsState {
  themeMode: ThemeMode;
  hasOnboarded: boolean;
  /** Name used for greetings while the user is not signed in. */
  localDisplayName: string;
  ocrScript: OcrScript;
  defaultCountry: CountryCode;
  saveOriginalImages: boolean;
  hapticsEnabled: boolean;
  remindersEnabled: boolean;
  /** Default hour (0-23) used for quick follow-up reminders. */
  reminderHour: number;
  defaultFollowUpDays: number;
  activeEventId: string | null;
  autoSync: boolean;
  aiEnabled: boolean;
  contactSort: ContactSortMode;
  set: <K extends keyof SettingsValues>(key: K, value: SettingsValues[K]) => void;
  reset: () => void;
}

export type SettingsValues = Omit<SettingsState, 'set' | 'reset'>;

export const defaultSettings: SettingsValues = {
  themeMode: 'light',
  hasOnboarded: false,
  localDisplayName: '',
  ocrScript: 'latin',
  defaultCountry: 'IN',
  saveOriginalImages: true,
  hapticsEnabled: true,
  remindersEnabled: true,
  reminderHour: 10,
  defaultFollowUpDays: 3,
  activeEventId: null,
  autoSync: true,
  aiEnabled: false,
  contactSort: 'name',
};

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      ...defaultSettings,
      set: (key, value) => set({ [key]: value } as Partial<SettingsState>),
      reset: () => set({ ...defaultSettings, hasOnboarded: true }),
    }),
    {
      name: 'tessera.settings',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ set: _set, reset: _reset, ...values }) => values,
    },
  ),
);

/** Non-reactive accessor for services. */
export const getSettings = (): SettingsValues => useSettingsStore.getState();
