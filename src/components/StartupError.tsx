import { DatabaseZap } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/ui';
import { useTheme } from '@/theme';

/** Shown if the local database cannot be opened — the app cannot work without it. */
export function StartupError({ error }: { error: Error }) {
  const theme = useTheme();
  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <View style={styles.center}>
        <EmptyState
          icon={DatabaseZap}
          title="Event Card Scanner couldn't open its local storage"
          message={`Please restart the app. If this keeps happening, free up some storage space and try again.\n\n${error.message}`}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, justifyContent: 'center' },
});
