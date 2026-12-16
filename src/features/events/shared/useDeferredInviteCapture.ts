import * as Application from 'expo-application';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { useAuthStore } from '@/stores/authStore';
import { useSettingsStore } from '@/stores/settingsStore';

import { captureDeferredInvite, loadPendingInvite, skipDeferredInviteCheck, type DeferredSources } from './deferred';

const sources: DeferredSources = {
  installReferrer: () => (Platform.OS === 'android' ? Application.getInstallReferrerAsync() : Promise.resolve('')),
  hasClipboardText: () => Clipboard.hasStringAsync(),
  clipboardText: () => Clipboard.getStringAsync(),
};

/**
 * Runs once at startup. On a fresh install (nobody signed in, intro never
 * seen) it looks for an invitation the person started on the web invitation
 * page before installing; for anyone already using the app it records that
 * there is nothing to look for, so updates never read the clipboard.
 */
export function useDeferredInviteCapture(ready: boolean): void {
  const status = useAuthStore((s) => s.status);
  const hasOnboarded = useSettingsStore((s) => s.hasOnboarded);
  const done = useRef(false);

  useEffect(() => {
    if (ready) void loadPendingInvite();
  }, [ready]);

  useEffect(() => {
    if (!ready || done.current) return;
    if (status === 'signedIn' || (status === 'signedOut' && hasOnboarded)) {
      done.current = true;
      void skipDeferredInviteCheck();
    } else if (status === 'signedOut') {
      done.current = true;
      void captureDeferredInvite(sources);
    }
    // Still restoring a session: wait, so an offline signed-in person is never treated as new.
  }, [ready, status, hasOnboarded]);
}
