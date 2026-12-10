import {
  CalendarDays,
  CheckCircle2,
  Download,
  FileText,
  GitMerge,
  Pencil,
  Mail,
  MessageCircle,
  MessageSquare,
  NotebookPen,
  Phone,
  ScanLine,
  Share2,
  TrendingUp,
  UserPlus,
  Users,
  type LucideIcon,
} from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { formatDateTime } from '@/lib/dates';
import { useTheme } from '@/theme';
import type { ContactInteraction, InteractionType } from '@/types/models';

const ICONS: Record<InteractionType, LucideIcon> = {
  created: UserPlus,
  scanned: ScanLine,
  imported: Download,
  call: Phone,
  email: Mail,
  whatsapp: MessageCircle,
  message: MessageSquare,
  meeting: Users,
  note: NotebookPen,
  shared: Share2,
  reminder_done: CheckCircle2,
  event: CalendarDays,
  merged: GitMerge,
  status_changed: TrendingUp,
  updated: Pencil,
  document: FileText,
};

export function ActivityTimeline({ items, limit = 12 }: { items: ContactInteraction[]; limit?: number }) {
  const theme = useTheme();
  const shown = items.slice(0, limit);
  return (
    <View>
      {shown.map((it, i) => {
        const Icon = ICONS[it.type] ?? NotebookPen;
        const last = i === shown.length - 1;
        return (
          <View key={it.id} style={styles.row}>
            <View style={styles.rail}>
              <View style={[styles.node, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
                <Icon size={14} color={theme.colors.textSecondary} />
              </View>
              {!last ? <View style={[styles.line, { backgroundColor: theme.colors.border }]} /> : null}
            </View>
            <View style={[styles.body, !last && styles.bodySpacing]}>
              <Text variant="subhead" weight="medium">
                {it.summary}
              </Text>
              <Text variant="caption" color="textTertiary">
                {formatDateTime(it.occurredAt)}
              </Text>
            </View>
          </View>
        );
      })}
      {items.length > limit ? (
        <Text variant="caption" color="textTertiary" style={styles.more}>
          + {items.length - limit} earlier
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12 },
  rail: { alignItems: 'center', width: 30 },
  node: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  line: { width: StyleSheet.hairlineWidth * 2, flex: 1, marginVertical: 2 },
  body: { flex: 1, gap: 2, paddingTop: 5 },
  bodySpacing: { paddingBottom: 16 },
  more: { marginLeft: 42, marginTop: 4 },
});
