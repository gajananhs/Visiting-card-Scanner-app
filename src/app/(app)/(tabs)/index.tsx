import { router } from 'expo-router';
import {
  BellRing,
  CalendarDays,
  ChevronRight,
  CircleCheck,
  IdCard,
  ScanLine,
  Sparkles,
  UserPlus,
  type LucideIcon,
} from 'lucide-react-native';
import { RefreshControl, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { SyncBadge } from '@/components/common/SyncBadge';
import {
  Avatar,
  Card,
  EmptyState,
  ListGroup,
  ListRow,
  ScalePressable,
  Screen,
  SectionHeader,
  Skeleton,
  Text,
} from '@/components/ui';
import { eventsRepo } from '@/db';
import { HomeEventsSection } from '@/features/events/shared/components/HomeEventsSection';
import { FollowUpBadge } from '@/features/followups/components/FollowUpBadge';
import { useHomeData } from '@/features/home/useHomeData';
import { completeFollowUp } from '@/features/reminders/service';
import { startScanSession } from '@/features/scanner/session';
import { useDisplayName } from '@/hooks/useDisplayName';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { dueLabel, greetingFor } from '@/lib/dates';
import { haptics } from '@/lib/haptics';
import { displayName } from '@/lib/strings';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';

export default function HomeScreen() {
  const theme = useTheme();
  const name = useDisplayName();
  const activeEventId = useSettingsStore((s) => s.activeEventId);
  const { stats, recent, due } = useHomeData();
  const { data: activeEvent } = useLiveQuery(
    () => (activeEventId ? eventsRepo.getEvent(activeEventId) : Promise.resolve(null)),
    [activeEventId],
    ['networking_events'],
  );

  const scan = () => {
    startScanSession();
    router.push('/scan/camera');
  };

  const refreshing = false;
  const onRefresh = () => {
    void stats.refresh();
    void recent.refresh();
    void due.refresh();
  };

  const s = stats.data;
  const firstName = name.split(' ')[0];

  return (
    <Screen
      tabBar
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.textTertiary} />}
    >
      <View style={styles.header}>
        <View style={styles.flex}>
          <Text variant="footnote" color="textSecondary">
            {greetingFor()}
          </Text>
          <Text variant="title1" numberOfLines={1}>
            {firstName ? `Hi, ${firstName}` : 'Welcome'}
          </Text>
        </View>
        <SyncBadge />
        <ScalePressable
          onPress={() => router.push('/profile')}
          accessibilityRole="button"
          accessibilityLabel="Profile and settings"
          haptic="tap"
        >
          <Avatar name={name || 'You'} size={40} />
        </ScalePressable>
      </View>

      <Animated.View entering={FadeInDown.duration(320)}>
        <ScalePressable
          onPress={scan}
          haptic="press"
          scaleTo={0.98}
          accessibilityRole="button"
          accessibilityLabel="Scan a business card"
          style={[styles.hero, theme.shadows.md, { backgroundColor: theme.colors.primary, borderRadius: theme.radii.xxl }]}
        >
          <View style={styles.heroCards} pointerEvents="none">
            <View style={[styles.cardBack, { borderColor: 'rgba(255,255,255,0.14)' }]} />
            <View style={[styles.cardFront, { backgroundColor: theme.colors.accent }]}>
              <View style={styles.cardLineLong} />
              <View style={styles.cardLineShort} />
            </View>
          </View>
          <View style={styles.heroCopy}>
            <Text variant="overline" style={{ color: theme.colors.onPrimary, opacity: 0.6 }}>
              {activeEvent ? `EVENT MODE · ${activeEvent.name.toUpperCase()}` : 'QUICK SCAN'}
            </Text>
            <Text variant="title2" style={{ color: theme.colors.onPrimary }}>
              Scan a card
            </Text>
            <Text variant="footnote" style={{ color: theme.colors.onPrimary, opacity: 0.72 }}>
              Read on-device in seconds. Review, then save.
            </Text>
          </View>
          <View style={[styles.heroButton, { backgroundColor: theme.colors.accent }]}>
            <ScanLine size={22} color={theme.colors.onAccent} strokeWidth={2.2} />
          </View>
        </ScalePressable>
      </Animated.View>

      <View style={styles.quick}>
        <QuickAction icon={UserPlus} label="Add" onPress={() => router.push('/contact/new')} />
        <QuickAction icon={IdCard} label="My card" onPress={() => router.push('/card')} />
        <QuickAction icon={CalendarDays} label="Events" onPress={() => router.push('/events')} />
        <QuickAction icon={BellRing} label="Follow-ups" onPress={() => router.push('/reminders')} />
      </View>

      <View style={styles.stats}>
        <Stat label="Contacts" value={s?.total} onPress={() => router.push('/contacts')} />
        <Stat label="This week" value={s?.newThisWeek} />
        <Stat
          label={s && s.reminders.overdue ? 'Overdue' : 'Due today'}
          value={s ? (s.reminders.overdue || s.reminders.dueToday) : undefined}
          tone={s && s.reminders.overdue ? 'danger' : undefined}
          onPress={() => router.push('/reminders')}
        />
      </View>

      {due.data && due.data.length ? (
        <>
          <SectionHeader title="Follow up" actionLabel="See all" onAction={() => router.push('/reminders')} style={styles.section} />
          <ListGroup>
            {due.data.map((r) => {
              const d = dueLabel(r.dueAt);
              return (
                <ListRow
                  key={r.id}
                  title={r.title}
                  subtitle={[r.contactCompany, d.label].filter(Boolean).join(' · ')}
                  icon={BellRing}
                  iconTint={d.overdue ? theme.colors.danger : theme.colors.accent}
                  iconBackground={d.overdue ? theme.colors.dangerSoft : theme.colors.accentSoft}
                  onPress={() =>
                    r.contactId
                      ? router.push({ pathname: '/contact/[id]', params: { id: r.contactId } })
                      : router.push({ pathname: '/reminders/edit', params: { id: r.id } })
                  }
                  trailing={
                    <ScalePressable
                      onPress={async () => {
                        haptics.success();
                        await completeFollowUp(r.id);
                        toast.success('Follow-up done');
                      }}
                      hitSlop={10}
                      accessibilityRole="button"
                      accessibilityLabel={`Mark "${r.title}" done`}
                    >
                      <CircleCheck size={24} color={theme.colors.textTertiary} strokeWidth={1.8} />
                    </ScalePressable>
                  }
                />
              );
            })}
          </ListGroup>
        </>
      ) : null}

      <HomeEventsSection style={styles.section} />

      <SectionHeader title="Recently added" actionLabel={recent.data?.length ? 'All contacts' : undefined} onAction={() => router.push('/contacts')} style={styles.section} />
      {recent.loading && !recent.data ? (
        <View style={styles.skeletons}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} height={64} radius={14} />
          ))}
        </View>
      ) : recent.data && recent.data.length ? (
        <ListGroup>
          {recent.data.map((c) => (
            <ListRow
              key={c.id}
              title={displayName(c)}
              subtitle={[c.jobTitle, c.company].filter(Boolean).join(' · ') || c.phones[0]?.value || c.emails[0]?.value}
              leading={<Avatar name={displayName(c)} uri={c.avatarUri ?? c.thumbnailUri} size={40} />}
              trailing={<FollowUpBadge status={c.followUpStatus} nextFollowUpAt={c.followUpNextAt} hidePending />}
              chevron
              onPress={() => router.push({ pathname: '/contact/[id]', params: { id: c.id } })}
            />
          ))}
        </ListGroup>
      ) : (
        <Card padded>
          <EmptyState
            compact
            icon={ScanLine}
            title="Your network starts here"
            message="Scan your first business card — Event Card Scanner reads it on your phone and keeps it organised, even offline."
            actionLabel="Scan a card"
            onAction={scan}
            secondaryLabel="Add manually"
            onSecondary={() => router.push('/contact/new')}
          />
        </Card>
      )}

      <Card padded onPress={() => router.push('/assistant')} style={[styles.assistant, { marginTop: 28 }]}>
        <View style={[styles.assistantIcon, { backgroundColor: theme.colors.infoSoft }]}>
          <Sparkles size={18} color={theme.colors.info} />
        </View>
        <View style={styles.flex}>
          <Text variant="subhead" weight="semibold">
            Assistant
          </Text>
          <Text variant="footnote" color="textSecondary">
            Summaries and follow-up drafts — optional, off by default
          </Text>
        </View>
        <ChevronRight size={18} color={theme.colors.textTertiary} />
      </Card>
    </Screen>
  );
}

function QuickAction({ icon: Icon, label, onPress }: { icon: LucideIcon; label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <ScalePressable onPress={onPress} haptic="tap" accessibilityRole="button" accessibilityLabel={label} style={styles.quickItem}>
      <View
        style={[
          styles.quickIcon,
          theme.shadows.xs,
          { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radii.lg },
        ]}
      >
        <Icon size={21} color={theme.colors.text} strokeWidth={1.9} />
      </View>
      <Text variant="caption" weight="medium" color="textSecondary">
        {label}
      </Text>
    </ScalePressable>
  );
}

function Stat({
  label,
  value,
  tone,
  onPress,
}: {
  label: string;
  value: number | undefined;
  tone?: 'danger';
  onPress?: () => void;
}) {
  const theme = useTheme();
  return (
    <ScalePressable
      onPress={onPress}
      disabled={!onPress}
      haptic="tap"
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={`${label}: ${value ?? 'loading'}`}
      style={[styles.stat, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radii.lg }]}
    >
      {value === undefined ? (
        <Skeleton width={36} height={24} />
      ) : (
        <Text variant="title2" tabular color={tone === 'danger' && value > 0 ? 'danger' : 'text'}>
          {value}
        </Text>
      )}
      <Text variant="caption" color="textSecondary">
        {label}
      </Text>
    </ScalePressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 12, paddingBottom: 18 },
  hero: { padding: 20, minHeight: 150, flexDirection: 'row', alignItems: 'flex-end', overflow: 'hidden', gap: 12 },
  heroCards: { position: 'absolute', right: 18, top: 18, width: 120, height: 80 },
  cardBack: { position: 'absolute', right: 0, top: 0, width: 92, height: 56, borderRadius: 8, borderWidth: 1, transform: [{ rotate: '8deg' }] },
  cardFront: { position: 'absolute', right: 18, top: 14, width: 92, height: 56, borderRadius: 8, padding: 10, gap: 6, transform: [{ rotate: '-6deg' }] },
  cardLineLong: { width: 50, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.85)' },
  cardLineShort: { width: 32, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.55)' },
  heroCopy: { flex: 1, gap: 3 },
  heroButton: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  quick: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 20 },
  quickItem: { alignItems: 'center', gap: 6, width: 72 },
  quickIcon: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  stats: { flexDirection: 'row', gap: 10, marginTop: 22 },
  stat: { flex: 1, padding: 14, gap: 2, borderWidth: StyleSheet.hairlineWidth, minHeight: 72 },
  section: { marginTop: 28 },
  skeletons: { gap: 8 },
  assistant: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  assistantIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
