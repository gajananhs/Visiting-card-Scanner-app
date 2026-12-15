import { router, useFocusEffect } from 'expo-router';
import { BarChart3, ChevronRight, Eye, IdCard, MoreHorizontal, PenLine, Plus, QrCode, Share2, Sparkles, Trash2 } from 'lucide-react-native';
import { useCallback } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Badge, Button, Card, GroupLabel, ScalePressable, Screen, ScreenHeader, Skeleton, Text } from '@/components/ui';
import { cardsRepo } from '@/db';
import { addCardFlow, deleteCardFlow, openCardMenu } from '@/features/cards/actions';
import { totalViews } from '@/features/cards/analytics';
import { isLinkUsable } from '@/features/cards/components/CardQrPanel';
import { DigitalCardView } from '@/features/cards/components/DigitalCardView';
import { ExistingQrSection } from '@/features/cards/components/ExistingQrSection';
import { TEMPLATES } from '@/features/cards/model';
import { refreshCardViewCounts } from '@/features/cards/service';
import { shareCardLink } from '@/features/cards/share';
import { useCardLinkStatus } from '@/features/cards/useCardLinkStatus';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { pluralize } from '@/lib/strings';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';
import type { DigitalCard } from '@/types/models';

/**
 * My Card, in two clearly separate parts:
 *  - Create New Card: a dedicated flow (template → details → preview → save).
 *  - My Saved Cards: every existing card with its status, views and actions.
 * Saved QR codes / links and card-view analytics follow.
 */
export default function MyCardScreen() {
  const theme = useTheme();
  const { width: screenWidth } = useWindowDimensions();
  const { data: cards, loading } = useLiveQuery(() => cardsRepo.listCards(), [], ['digital_cards']);

  useFocusEffect(
    useCallback(() => {
      void refreshCardViewCounts().catch(() => {});
    }, []),
  );

  const cardWidth = screenWidth - theme.spacing.xl * 2 - 2;
  const header = (
    <ScreenHeader
      variant="large"
      title="My Card"
      subtitle="Share in one tap — no app needed"
      right={cards?.length ? <Button label="New" icon={Plus} size="sm" variant="secondary" onPress={addCardFlow} /> : undefined}
    />
  );

  if (loading && !cards) {
    return (
      <Screen header={header} tabBar>
        <Skeleton height={120} radius={20} />
        <Skeleton height={cardWidth / 1.75} radius={14} style={{ marginTop: 24 }} />
      </Screen>
    );
  }

  const list = cards ?? [];

  return (
    <Screen header={header} tabBar>
      <View style={styles.stack}>
        <CreateCardPanel hasCards={list.length > 0} />

        {list.length ? (
          <View>
            <View style={styles.sectionHead}>
              <GroupLabel title={`My saved cards · ${list.length}`} style={styles.groupLabel} />
            </View>
            <ScalePressable
              onPress={() => router.push('/cards/analytics')}
              accessibilityRole="button"
              accessibilityLabel={`Card views: ${totalViews(list)} in total. Open analytics`}
              style={[styles.viewsBar, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radii.lg }]}
            >
              <View style={[styles.viewsIcon, { backgroundColor: theme.colors.accentSoft }]}>
                <BarChart3 size={18} color={theme.colors.accent} />
              </View>
              <View style={styles.flex}>
                <Text variant="bodyStrong">{pluralize(totalViews(list), 'card view')}</Text>
                <Text variant="footnote" color="textSecondary">
                  Across all cards · see recent views
                </Text>
              </View>
              <ChevronRight size={18} color={theme.colors.textTertiary} />
            </ScalePressable>
            <View style={styles.cards}>
              {list.map((card, i) => (
                <Animated.View key={card.id} entering={FadeInDown.delay(i * 60).duration(340)}>
                  <SavedCardItem card={card} width={cardWidth - 28} />
                </Animated.View>
              ))}
            </View>
          </View>
        ) : null}

        <View>
          <GroupLabel title="Saved QR codes & links" />
          <ExistingQrSection />
        </View>
      </View>
    </Screen>
  );
}

function CreateCardPanel({ hasCards }: { hasCards: boolean }) {
  const theme = useTheme();
  return (
    <Card padded style={styles.create}>
      <View style={styles.createHead}>
        <View style={[styles.createIcon, { backgroundColor: theme.colors.accentSoft }]}>
          {hasCards ? <Sparkles size={22} color={theme.colors.accent} /> : <IdCard size={22} color={theme.colors.accent} />}
        </View>
        <View style={styles.flex}>
          <Text variant="title3">{hasCards ? 'Create a new card' : 'Create your digital card'}</Text>
          <Text variant="footnote" color="textSecondary">
            {TEMPLATES.length} professional templates, photo and logo, choose what is public, preview before saving.
          </Text>
        </View>
      </View>
      <Button label="Create new card" icon={Plus} variant="accent" onPress={addCardFlow} fullWidth testID="create-new-card" />
    </Card>
  );
}

function SavedCardItem({ card, width }: { card: DigitalCard; width: number }) {
  const theme = useTheme();
  const status = useCardLinkStatus(card);
  const live = isLinkUsable(status);
  const template = TEMPLATES.find((t) => t.id === card.theme.templateId)?.name ?? 'Template';
  const open = () => router.push({ pathname: '/cards/[id]/share', params: { id: card.id } });
  const edit = () => router.push({ pathname: '/cards/[id]/edit', params: { id: card.id } });

  return (
    <Card padded style={styles.item}>
      <ScalePressable onPress={open} scaleTo={0.98} accessibilityLabel={`Open ${card.label || 'card'}`} accessibilityHint="Shows the QR code, link and sharing options" style={styles.preview}>
        <DigitalCardView card={card} width={width} placeholders />
      </ScalePressable>
      <View style={styles.itemHead}>
        <View style={styles.flex}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {card.label || 'Card'}
          </Text>
          <Text variant="footnote" color="textSecondary" numberOfLines={1}>
            {template} · {pluralize(card.viewCount, 'view')}
          </Text>
        </View>
        <View style={styles.badges}>
          {card.isPrimary ? <Badge label="Primary" tone="accent" /> : null}
          <Badge
            label={card.isActive ? (live ? 'Public' : 'Public · not synced') : 'Private'}
            tone={card.isActive ? (live ? 'success' : 'warning') : 'neutral'}
          />
        </View>
      </View>
      <View style={[styles.actions, { borderTopColor: theme.colors.border }]}>
        <ItemAction icon={QrCode} label="QR & link" onPress={open} />
        <ItemAction
          icon={Share2}
          label="Share"
          onPress={() => void shareCardLink(card).catch(() => toast.error('Could not open the share sheet'))}
        />
        <ItemAction icon={PenLine} label="Edit" onPress={edit} />
        <ItemAction icon={Eye} label="Views" onPress={() => router.push({ pathname: '/cards/analytics', params: { card: card.id } })} />
        <ItemAction icon={Trash2} label="Delete" danger onPress={() => void deleteCardFlow(card)} />
        <ItemAction icon={MoreHorizontal} label="More" onPress={() => void openCardMenu(card)} />
      </View>
    </Card>
  );
}

function ItemAction({ icon: Icon, label, onPress, danger }: { icon: typeof Share2; label: string; onPress: () => void; danger?: boolean }) {
  const theme = useTheme();
  const color = danger ? theme.colors.danger : theme.colors.text;
  return (
    <ScalePressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={styles.action} haptic="tap" hitSlop={4}>
      <Icon size={19} color={color} strokeWidth={2} />
      <Text variant="caption" weight="medium" style={{ color: danger ? theme.colors.danger : theme.colors.textSecondary }}>
        {label}
      </Text>
    </ScalePressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  stack: { gap: 24 },
  create: { gap: 14 },
  createHead: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  createIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  groupLabel: { marginTop: 0 },
  viewsBar: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderWidth: StyleSheet.hairlineWidth },
  viewsIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  cards: { gap: 16, marginTop: 14 },
  item: { gap: 12 },
  preview: { alignItems: 'center' },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  badges: { flexDirection: 'row', gap: 6 },
  actions: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  action: { alignItems: 'center', gap: 4, minWidth: 44, paddingVertical: 2 },
});
