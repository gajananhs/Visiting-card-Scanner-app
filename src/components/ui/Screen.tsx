import { type ReactNode, type Ref } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type RefreshControlProps,
  type ScrollViewInstance,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';

import { useTheme } from '@/theme';

/** Height of the floating tab bar, excluding the bottom safe-area inset. */
export const TAB_BAR_HEIGHT = 64;

export function useTabBarInset(): number {
  const insets = useSafeAreaInsets();
  return TAB_BAR_HEIGHT + Math.max(insets.bottom, 12) + 16;
}

export interface ScreenProps {
  children: ReactNode;
  header?: ReactNode;
  /** Sticky footer rendered above the keyboard / home indicator. */
  footer?: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  /** Adds bottom space for the floating tab bar. */
  tabBar?: boolean;
  edges?: Edge[];
  keyboard?: boolean;
  refreshControl?: React.ReactElement<RefreshControlProps>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  background?: 'background' | 'surface';
  scrollRef?: Ref<ScrollViewInstance>;
  scrollProps?: Omit<ScrollViewProps, 'children' | 'contentContainerStyle' | 'refreshControl'>;
}

export function Screen({
  children,
  header,
  footer,
  scroll = true,
  padded = true,
  tabBar = false,
  edges = ['top'],
  keyboard = false,
  refreshControl,
  contentContainerStyle,
  style,
  background = 'background',
  scrollRef,
  scrollProps,
}: ScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const tabInset = useTabBarInset();
  const bottomPad = tabBar ? tabInset : footer ? theme.spacing.lg : Math.max(insets.bottom, theme.spacing.lg) + theme.spacing.lg;

  const padding: ViewStyle = {
    paddingHorizontal: padded ? theme.spacing.xl : 0,
    paddingBottom: bottomPad,
  };

  const body = scroll ? (
    <ScrollView
      ref={scrollRef}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
      showsVerticalScrollIndicator={false}
      refreshControl={refreshControl}
      contentInsetAdjustmentBehavior="never"
      {...scrollProps}
      contentContainerStyle={[padding, contentContainerStyle]}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.flex, padding, contentContainerStyle]}>{children}</View>
  );

  const content = (
    <>
      {header}
      {body}
      {footer ? (
        <View
          style={[
            styles.footer,
            {
              paddingBottom: Math.max(insets.bottom, theme.spacing.md) + (Platform.OS === 'android' ? 4 : 0),
              paddingHorizontal: theme.spacing.xl,
              backgroundColor: theme.colors[background],
              borderTopColor: theme.colors.border,
            },
          ]}
        >
          {footer}
        </View>
      ) : null}
    </>
  );

  return (
    <View
      style={[
        styles.flex,
        {
          backgroundColor: theme.colors[background],
          paddingTop: edges.includes('top') ? insets.top : 0,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
        style,
      ]}
    >
      {keyboard ? (
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {content}
        </KeyboardAvoidingView>
      ) : (
        content
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  footer: { paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
});
