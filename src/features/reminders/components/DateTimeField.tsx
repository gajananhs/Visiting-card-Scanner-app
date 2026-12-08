import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { format } from 'date-fns';
import { CalendarDays, Clock, X } from 'lucide-react-native';
import { Platform, StyleSheet, View } from 'react-native';

import { ScalePressable, Text } from '@/components/ui';
import { useTheme } from '@/theme';

export interface DateTimeFieldProps {
  label: string;
  value: Date | null;
  onChange: (value: Date | null) => void;
  /** `date` hides the time picker. */
  mode?: 'date' | 'datetime';
  minimumDate?: Date;
  /** Shows a clear button (for optional dates). */
  clearable?: boolean;
  placeholder?: string;
}

/**
 * Native date / time selection: imperative Material dialogs on Android,
 * compact inline pickers on iOS.
 */
export function DateTimeField({
  label,
  value,
  onChange,
  mode = 'datetime',
  minimumDate,
  clearable,
  placeholder = 'Not set',
}: DateTimeFieldProps) {
  const theme = useTheme();
  const c = theme.colors;
  const current = value ?? new Date();

  const merge = (picked: Date, part: 'date' | 'time'): Date => {
    const base = new Date(current);
    if (part === 'date') base.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
    else base.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
    return base;
  };

  const openAndroid = (part: 'date' | 'time') => {
    DateTimePickerAndroid.open({
      value: current,
      mode: part,
      minimumDate: part === 'date' ? minimumDate : undefined,
      onValueChange: (_event, date) => onChange(merge(date, part)),
    });
  };

  return (
    <View style={styles.container}>
      <View style={styles.labelRow}>
        <Text variant="footnote" weight="medium" color="textSecondary">
          {label}
        </Text>
        {clearable && value ? (
          <ScalePressable
            onPress={() => onChange(null)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={`Clear ${label}`}
            style={styles.clear}
          >
            <X size={14} color={c.textTertiary} />
            <Text variant="caption" color="textTertiary">
              Clear
            </Text>
          </ScalePressable>
        ) : null}
      </View>

      {Platform.OS === 'ios' ? (
        <View style={[styles.field, { backgroundColor: c.surfaceMuted, borderRadius: theme.radii.md }]}>
          {value ? (
            <View style={styles.iosRow}>
              <DateTimePicker
                value={current}
                mode="date"
                display="compact"
                minimumDate={minimumDate}
                accentColor={c.accent}
                onValueChange={(_e, date) => onChange(merge(date, 'date'))}
              />
              {mode === 'datetime' ? (
                <DateTimePicker
                  value={current}
                  mode="time"
                  display="compact"
                  accentColor={c.accent}
                  minuteInterval={5}
                  onValueChange={(_e, date) => onChange(merge(date, 'time'))}
                />
              ) : null}
            </View>
          ) : (
            <ScalePressable
              onPress={() => onChange(new Date())}
              accessibilityRole="button"
              accessibilityLabel={`Set ${label}`}
              style={styles.placeholder}
            >
              <CalendarDays size={18} color={c.textTertiary} />
              <Text variant="body" color="textTertiary">
                {placeholder}
              </Text>
            </ScalePressable>
          )}
        </View>
      ) : (
        <View style={styles.androidRow}>
          <Segment
            icon="date"
            text={value ? format(value, 'EEE, d MMM yyyy') : placeholder}
            muted={!value}
            onPress={() => openAndroid('date')}
            accessibilityLabel={`${label} date`}
          />
          {mode === 'datetime' ? (
            <Segment
              icon="time"
              text={value ? format(value, 'h:mm a') : '--:--'}
              muted={!value}
              onPress={() => openAndroid('time')}
              accessibilityLabel={`${label} time`}
              narrow
            />
          ) : null}
        </View>
      )}
    </View>
  );
}

function Segment({
  icon,
  text,
  muted,
  onPress,
  accessibilityLabel,
  narrow,
}: {
  icon: 'date' | 'time';
  text: string;
  muted: boolean;
  onPress: () => void;
  accessibilityLabel: string;
  narrow?: boolean;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const Icon = icon === 'date' ? CalendarDays : Clock;
  return (
    <ScalePressable
      onPress={onPress}
      haptic="selection"
      accessibilityRole="button"
      accessibilityLabel={`${accessibilityLabel}: ${text}`}
      style={[
        styles.segment,
        narrow ? styles.narrow : styles.flex,
        { backgroundColor: c.surfaceMuted, borderRadius: theme.radii.md },
      ]}
    >
      <Icon size={18} color={c.textSecondary} strokeWidth={2} />
      <Text variant="body" color={muted ? 'textTertiary' : 'text'} numberOfLines={1}>
        {text}
      </Text>
    </ScalePressable>
  );
}

const styles = StyleSheet.create({
  container: { gap: 6 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 },
  clear: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  field: { minHeight: 50, justifyContent: 'center', paddingHorizontal: 8 },
  iosRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  placeholder: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingHorizontal: 6 },
  androidRow: { flexDirection: 'row', gap: 10 },
  segment: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingHorizontal: 14 },
  flex: { flex: 1 },
  narrow: { width: 130 },
});
