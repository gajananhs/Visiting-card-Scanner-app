import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Globe, Mail, MapPin, MessageCircle, Phone, SearchX, UserPlus, WifiOff } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Linking, StyleSheet, useWindowDimensions } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Button, EmptyState, ListGroup, ListRow, Screen, ScreenHeader, Skeleton, Text } from '@/components/ui';
import { DigitalCardView } from '@/features/cards/components/DigitalCardView';
import { cardDisplay, prettyUrl, type CardLike } from '@/features/cards/display';
import { cardToContactPrefill, publicPayloadToCard } from '@/features/cards/publicCard';
import { fetchPublicCard, findOwnCardBySlug } from '@/features/cards/service';
import { publicCardUrl } from '@/features/cards/share';
import { websiteUrl } from '@/features/vcard/build';
import { useTheme } from '@/theme';

type State =
  | { status: 'loading' }
  | { status: 'own'; cardId: string }
  | { status: 'ok'; card: CardLike }
  | { status: 'not-found' }
  | { status: 'unavailable' }
  | { status: 'error'; message: string };

async function resolveCard(slug: string): Promise<State> {
  try {
    const own = await findOwnCardBySlug(slug);
    if (own) return { status: 'own', cardId: own.id };
    const res = await fetchPublicCard(slug);
    return res.status === 'ok' ? { status: 'ok', card: publicPayloadToCard(res.card) } : res;
  } catch {
    return { status: 'error', message: 'Something went wrong while opening this card.' };
  }
}

/**
 * Landing screen for card links (https://<card site>/c/<slug> and
 * tessera://c/<slug>). Shows someone's public card and lets you save them.
 */
export default function PublicCardScreen() {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const { slug: raw } = useLocalSearchParams<{ slug: string }>();
  const slug = String(raw ?? '');
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    let alive = true;
    void resolveCard(slug).then((next) => {
      if (alive) setState(next);
    });
    return () => {
      alive = false;
    };
  }, [slug]);

  const load = useCallback(() => {
    setState({ status: 'loading' });
    void resolveCard(slug).then(setState);
  }, [slug]);

  useEffect(() => {
    if (state.status === 'own') router.replace({ pathname: '/cards/[id]/share', params: { id: state.cardId } });
  }, [state]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const header = <ScreenHeader title="Business card" back="close" onBack={close} />;
  const browserUrl = publicCardUrl(slug);

  if (state.status === 'loading' || state.status === 'own') {
    return (
      <Screen header={header}>
        <Skeleton height={(width - 40) / 1.75} radius={14} />
        <Skeleton height={56} radius={14} style={{ marginTop: 24 }} />
      </Screen>
    );
  }

  if (state.status === 'not-found') {
    return (
      <Screen header={header}>
        <EmptyState
          icon={SearchX}
          title="This card isn't available"
          message="The link may be mistyped, or its owner turned it off or replaced it with a new one."
          actionLabel="Close"
          onAction={close}
        />
      </Screen>
    );
  }

  if (state.status === 'unavailable' || state.status === 'error') {
    return (
      <Screen header={header}>
        <EmptyState
          icon={WifiOff}
          title={state.status === 'error' ? "Couldn't load this card" : 'Open this card in your browser'}
          message={
            state.status === 'error'
              ? state.message
              : 'This version of the app is running without cloud access, so it can’t fetch shared cards.'
          }
          actionLabel={state.status === 'error' ? 'Try again' : browserUrl ? 'Open in browser' : 'Close'}
          onAction={state.status === 'error' ? load : browserUrl ? () => void WebBrowser.openBrowserAsync(browserUrl) : close}
          secondaryLabel={state.status === 'error' && browserUrl ? 'Open in browser' : undefined}
          onSecondary={browserUrl ? () => void WebBrowser.openBrowserAsync(browserUrl) : undefined}
        />
      </Screen>
    );
  }

  const card = state.card;
  const d = cardDisplay(card, { publicOnly: true });
  const f = card.fields;

  const save = () =>
    router.push({ pathname: '/contact/new', params: { prefill: JSON.stringify(cardToContactPrefill(card)) } });

  return (
    <Screen
      header={header}
      footer={<Button label="Save to contacts" icon={UserPlus} variant="accent" size="lg" fullWidth onPress={save} />}
    >
      <Animated.View entering={FadeInDown.duration(380)} style={styles.cardWrap}>
        <DigitalCardView card={card} width={width - theme.spacing.xl * 2} publicOnly />
      </Animated.View>

      {d.bio ? (
        <Text variant="callout" color="textSecondary" style={styles.bio}>
          {d.bio}
        </Text>
      ) : null}

      <ListGroup style={styles.group}>
        {f.phone ? <ListRow icon={Phone} title={f.phone} subtitle="Call" onPress={() => void Linking.openURL(`tel:${f.phone.replace(/[^\d+]/g, '')}`)} /> : null}
        {f.whatsapp || f.phone ? (
          <ListRow
            icon={MessageCircle}
            title={f.whatsapp || f.phone}
            subtitle="WhatsApp"
            onPress={() => void Linking.openURL(`https://wa.me/${(f.whatsapp || f.phone).replace(/\D/g, '')}`)}
          />
        ) : null}
        {f.email ? <ListRow icon={Mail} title={f.email} subtitle="Email" onPress={() => void Linking.openURL(`mailto:${f.email}`)} /> : null}
        {f.website ? <ListRow icon={Globe} title={prettyUrl(f.website)} subtitle="Website" onPress={() => void WebBrowser.openBrowserAsync(websiteUrl(f.website))} /> : null}
        {f.address ? (
          <ListRow
            icon={MapPin}
            title={f.address}
            subtitle="Open in maps"
            numberOfLines={3}
            onPress={() => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(f.address)}`)}
          />
        ) : null}
        {f.links.map((l) => (
          <ListRow key={l.url} icon={Globe} title={l.label || prettyUrl(l.url)} subtitle={prettyUrl(l.url)} onPress={() => void WebBrowser.openBrowserAsync(websiteUrl(l.url))} />
        ))}
      </ListGroup>
      <Text variant="caption" color="textTertiary" align="center" style={styles.note}>
        Only the details this person chose to make public are shown.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  cardWrap: { alignItems: 'center', marginTop: 8 },
  bio: { marginTop: 20 },
  group: { marginTop: 20 },
  note: { marginTop: 16 },
});
