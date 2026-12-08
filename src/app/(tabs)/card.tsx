import { router, useFocusEffect } from 'expo-router';
import { Eye, IdCard, MessageCircle, MoreHorizontal, PenLine, Plus, Share2, ShieldCheck } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { FlatList, StyleSheet, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import {
  Badge,
  Card,
  EmptyState,
  IconButton,
  ListGroup,
  ListRow,
  ScalePressable,
  Screen,
  ScreenHeader,
  Skeleton,
  Text,
} from '@/components/ui';
import { cardsRepo } from '@/db';
import { addCardFlow, openCardMenu } from '@/features/cards/actions';
import { CardQrPanel, isLinkUsable, type QrMode } from '@/features/cards/components/CardQrPanel';
import { DigitalCardView } from '@/features/cards/components/DigitalCardView';
import { ExistingQrSection } from '@/features/cards/components/ExistingQrSection';
import { CARD_KINDS, FIELD_LABELS } from '@/features/cards/model';
import { createCardForUser, refreshCardViewCounts } from '@/features/cards/service';
import { shareCardLink, shareViaWhatsApp } from '@/features/cards/share';
import { useCardLinkStatus } from '@/features/cards/useCardLinkStatus';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { pluralize } from '@/lib/strings';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';
import type { CardFieldKey, DigitalCard } from '@/types/models';

const GAP = 12;

export default function MyCardScreen() {
  const theme = useTheme();
  const { width: screenWidth } = useWindowDimensions();
  const { data: cards, loading } = useLiveQuery(() => cardsRepo.listCards(), [], ['digital_cards']);
  const [index, setIndex] = useState(0);
  const [mode, setMode] = useState<QrMode>('link');

  useFocusEffect(
    useCallback(() => {
      void refreshCardViewCounts().catch(() => {});
    }, []),
  );

  const cardWidth = screenWidth - theme.spacing.xl * 2;
  const selected: DigitalCard | undefined = cards?.[Math.min(index, (cards?.length ?? 1) - 1)];
  const status = useCardLinkStatus(selected);

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / (cardWidth + GAP));
    if (i !== index) setIndex(i);
  };

  const create = async () => {
    const id = await createCardForUser('personal');
    router.push({ pathname: '/cards/[id]/edit', params: { id } });
  };

  const header = (
    <ScreenHeader
      variant="large"
      title="My Card"
      subtitle="Share in one tap — no app needed"
      right={cards?.length ? <IconButton icon={Plus} accessibilityLabel="Add another card" variant="filled" onPress={addCardFlow} /> : undefined}
    />
  );

  if (loading && !cards) {
    return (
      <Screen header={header} tabBar>
        <Skeleton height={cardWidth / 1.75} radius={14} />
        <Skeleton height={300} radius={20} style={{ marginTop: 24 }} />
      </Screen>
    );
  }

  if (!cards?.length) {
    return (
      <Screen header={header} tabBar>
        <EmptyState
          icon={IdCard}
          title="Create your digital card"
          message="Share your details with a QR code or a link. People you meet don't need the app — they can save you to their contacts in one tap."
          actionLabel="Create my card"
          onAction={create}
        />
        <ListGroup>
          {CARD_KINDS.map((k) => (
            <ListRow
              key={k.kind}
              title={`${k.label} card`}
              subtitle={k.description}
              chevron
              onPress={async () => {
                const id = await createCardForUser(k.kind);
                router.push({ pathname: '/cards/[id]/edit', params: { id } });
              }}
            />
          ))}
        </ListGroup>
        <ExistingQrSection />
      </Screen>
    );
  }

  const qrSize = Math.min(232, screenWidth - 140);
  const publicCount = selected ? countPublic(selected) : 0;

  return (
    <Screen header={header} tabBar padded={false}>
      <FlatList
        data={cards}
        keyExtractor={(c) => c.id}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={cardWidth + GAP}
        decelerationRate="fast"
        disableIntervalMomentum
        onMomentumScrollEnd={onScrollEnd}
        contentContainerStyle={{ paddingHorizontal: theme.spacing.xl, gap: GAP, paddingVertical: 12 }}
        renderItem={({ item, index: i }) => (
          <Animated.View entering={FadeInDown.delay(i * 70).duration(380)}>
            <ScalePressable
              onPress={() => router.push({ pathname: '/cards/[id]/edit', params: { id: item.id } })}
              scaleTo={0.98}
              accessibilityLabel={`Edit ${item.label || 'card'}`}
              accessibilityHint="Opens the card editor"
            >
              <DigitalCardView card={item} width={cardWidth} placeholders />
            </ScalePressable>
          </Animated.View>
        )}
      />

      {cards.length > 1 ? (
        <View style={styles.dots} accessibilityLabel={`Card ${index + 1} of ${cards.length}`}>
          {cards.map((c, i) => (
            <View
              key={c.id}
              style={[
                styles.dot,
                { backgroundColor: i === index ? theme.colors.text : theme.colors.borderStrong, width: i === index ? 18 : 6 },
              ]}
            />
          ))}
        </View>
      ) : null}

      {selected ? (
        <View style={[styles.body, { paddingHorizontal: theme.spacing.xl }]}>
          <View style={styles.metaRow}>
            <View style={styles.metaText}>
              <Text variant="title3" numberOfLines={1}>
                {selected.label || 'Card'}
              </Text>
              <View style={styles.badges}>
                {selected.isPrimary ? <Badge label="Primary" tone="accent" /> : null}
                <Badge
                  label={isLinkUsable(status) ? 'Link live' : status === 'inactive' ? 'Link off' : 'Offline sharing'}
                  tone={isLinkUsable(status) ? 'success' : status === 'inactive' ? 'warning' : 'neutral'}
                />
              </View>
            </View>
          </View>

          <View style={styles.actions}>
            <Action icon={Share2} label="Share" onPress={() => void shareCardLink(selected).catch(() => toast.error('Could not open the share sheet'))} />
            <Action icon={MessageCircle} label="WhatsApp" onPress={() => void shareViaWhatsApp(selected).catch(() => toast.error('WhatsApp is not available'))} />
            <Action icon={PenLine} label="Edit" onPress={() => router.push({ pathname: '/cards/[id]/edit', params: { id: selected.id } })} />
            <Action icon={MoreHorizontal} label="More" onPress={() => void openCardMenu(selected)} />
          </View>

          <Card padded style={styles.qrCard}>
            <CardQrPanel card={selected} status={status} mode={mode} onModeChange={setMode} size={qrSize} />
            <ScalePressable
              onPress={() => router.push({ pathname: '/cards/[id]/share', params: { id: selected.id } })}
              accessibilityRole="button"
              accessibilityLabel="More sharing options"
              style={[styles.moreShare, { borderTopColor: theme.colors.border }]}
            >
              <Text variant="subhead" weight="semibold" color="accent">
                More sharing options
              </Text>
            </ScalePressable>
          </Card>

          <ListGroup>
            <ListRow
              icon={ShieldCheck}
              title="What people see"
              subtitle={`${publicCount} public ${pluralize(publicCount, 'field')} · private fields never leave your phone`}
              chevron
              onPress={() => router.push({ pathname: '/cards/[id]/share', params: { id: selected.id } })}
            />
            <ListRow
              icon={Eye}
              title="Card views"
              value={isLinkUsable(status) ? String(selected.viewCount) : '—'}
              subtitle={isLinkUsable(status) ? 'Times your public link was opened' : 'Counted once your public link is live'}
            />
          </ListGroup>

          <ListGroup>
            <ListRow icon={Plus} title="Add another card" subtitle="Personal, company or freelance" chevron onPress={addCardFlow} />
          </ListGroup>

          <ExistingQrSection />
        </View>
      ) : null}
    </Screen>
  );
}

function countPublic(card: DigitalCard): number {
  return (Object.keys(FIELD_LABELS) as CardFieldKey[]).filter((k) => {
    if (!card.visibility[k]) return false;
    if (k === 'photo') return Boolean(card.photoLocalUri || card.photoUrl);
    if (k === 'logo') return Boolean(card.logoLocalUri || card.logoUrl);
    if (k === 'links') return card.fields.links.length > 0;
    return Boolean(String(card.fields[k] ?? '').trim());
  }).length;
}

function Action({ icon: Icon, label, onPress }: { icon: typeof Share2; label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <ScalePressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={styles.action} haptic="tap">
      <View style={[styles.actionIcon, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }, theme.shadows.xs]}>
        <Icon size={20} color={theme.colors.text} strokeWidth={2} />
      </View>
      <Text variant="caption" weight="medium" color="textSecondary">
        {label}
      </Text>
    </ScalePressable>
  );
}

const styles = StyleSheet.create({
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 2, marginBottom: 6 },
  dot: { height: 6, borderRadius: 3 },
  body: { gap: 18, marginTop: 6 },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  metaText: { flex: 1, gap: 6 },
  badges: { flexDirection: 'row', gap: 6 },
  actions: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 8 },
  action: { alignItems: 'center', gap: 6, minWidth: 64 },
  actionIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  qrCard: { alignItems: 'center', paddingTop: 16, paddingBottom: 0 },
  moreShare: { alignSelf: 'stretch', alignItems: 'center', paddingVertical: 14, marginTop: 14, borderTopWidth: StyleSheet.hairlineWidth },
});
