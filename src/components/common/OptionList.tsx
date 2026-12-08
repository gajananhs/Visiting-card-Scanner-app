import { Check } from 'lucide-react-native';

import { ListGroup, ListRow } from '@/components/ui';
import { useTheme } from '@/theme';

/** Single-choice list (radio semantics) built from list rows. */
export function OptionList<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string; subtitle?: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const theme = useTheme();
  return (
    <ListGroup>
      {options.map((o) => (
        <ListRow
          key={String(o.value)}
          title={o.label}
          subtitle={o.subtitle}
          onPress={() => onChange(o.value)}
          trailing={o.value === value ? <Check size={18} color={theme.colors.accent} strokeWidth={2.6} /> : undefined}
          accessibilityHint={o.value === value ? 'Selected' : undefined}
        />
      ))}
    </ListGroup>
  );
}
