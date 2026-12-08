import { Globe, Mail, MapPin, MessageCircle, Phone, Share2, type LucideIcon } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { ScalePressable, Text } from '@/components/ui';
import { useTheme } from '@/theme';

import type { ContactActions } from '../useContactActions';

interface QuickActionProps {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  highlight?: boolean;
}

function QuickAction({ icon: Icon, label, onPress, disabled, highlight }: QuickActionProps) {
  const theme = useTheme();
  const bg = highlight ? theme.colors.accent : theme.colors.surface;
  const fg = highlight ? theme.colors.onAccent : theme.colors.text;
  return (
    <ScalePressable
      onPress={onPress}
      disabled={disabled}
      haptic="tap"
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      style={[styles.action, { opacity: disabled ? 0.38 : 1 }]}
    >
      <View
        style={[
          styles.circle,
          { backgroundColor: bg, borderColor: highlight ? bg : theme.colors.border },
          highlight ? theme.shadows.sm : null,
        ]}
      >
        <Icon size={20} color={fg} strokeWidth={2} />
      </View>
      <Text variant="caption" weight="medium" color="textSecondary" numberOfLines={1}>
        {label}
      </Text>
    </ScalePressable>
  );
}

/** Call · WhatsApp · Email · Web · Map · Share. Unavailable actions are dimmed, not hidden, so the row never jumps. */
export function QuickActions({ actions }: { actions: ContactActions }) {
  const { can } = actions;
  return (
    <View style={styles.row}>
      <QuickAction icon={Phone} label="Call" onPress={() => void actions.call()} disabled={!can.call} highlight={can.call} />
      <QuickAction icon={MessageCircle} label="WhatsApp" onPress={() => void actions.whatsapp()} disabled={!can.whatsapp} />
      <QuickAction icon={Mail} label="Email" onPress={() => void actions.email()} disabled={!can.email} />
      <QuickAction icon={Globe} label="Website" onPress={() => void actions.website()} disabled={!can.website} />
      <QuickAction icon={MapPin} label="Map" onPress={() => void actions.map()} disabled={!can.map} />
      <QuickAction icon={Share2} label="Share" onPress={() => void actions.share()} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  action: { alignItems: 'center', gap: 6, minWidth: 50, flex: 1 },
  circle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
});
