import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { StyleSheet, View } from 'react-native';

import { GroupLabel, ListGroup, ListRow, Screen, ScreenHeader, Text } from '@/components/ui';
import { isDocumentScannerAvailable } from '@/features/scanner/documentScanner';
import { isOcrAvailable } from '@/features/ocr/engine';
import { isSupabaseConfigured } from '@/services/supabase/client';
import { useTheme } from '@/theme';
import { APP_NAME } from '@/lib/brand';

export default function About() {
  const theme = useTheme();
  const version = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '—';
  const build = Application.nativeBuildVersion ?? '';
  return (
    <Screen header={<ScreenHeader variant="inline" back="back" title="About" />}>
      <View style={styles.brand}>
        <View style={[styles.logo, { backgroundColor: theme.colors.primary }]}>
          <View style={[styles.logoCard, { backgroundColor: theme.colors.accent }]} />
        </View>
        <Text variant="title2" align="center">
          {APP_NAME}
        </Text>
        <Text variant="footnote" color="textSecondary">
          Version {version}
          {build ? ` (${build})` : ''}
        </Text>
      </View>

      <GroupLabel title="How it works" />
      <ListGroup>
        <ListRow title="Text recognition" subtitle="Google ML Kit, on device" value={isOcrAvailable() ? 'Ready' : 'Needs dev build'} />
        <ListRow title="Edge detection" subtitle="VisionKit (iOS) / ML Kit Document Scanner (Android)" value={isDocumentScannerAvailable() ? 'Ready' : 'Unavailable'} />
        <ListRow title="Storage" subtitle="SQLite on this phone, offline first" />
        <ListRow title="Cloud backup" subtitle="Supabase (optional)" value={isSupabaseConfigured ? 'Configured' : 'Not configured'} />
      </ListGroup>

      <Text variant="caption" color="textTertiary" style={styles.footer}>
        {APP_NAME} is built with React Native and Expo. Open-source licences of bundled libraries are listed in the
        repository. Brand names of social networks are trademarks of their owners.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  brand: { alignItems: 'center', gap: 6, paddingVertical: 24 },
  logo: { width: 72, height: 72, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  logoCard: { width: 40, height: 26, borderRadius: 5, transform: [{ rotate: '-8deg' }] },
  footer: { marginTop: 26, paddingHorizontal: 4 },
});
