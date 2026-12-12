import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Copy, Download, ExternalLink, Eye, EyeOff, Globe, Image as ImageIcon, ImageDown, Lock, MessageCircle, Share2 } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import type Svg from 'react-native-svg';

import { Card, EmptyState, GroupLabel, IconButton, ListGroup, ListRow, Screen, ScreenHeader, Text } from '@/components/ui';
import { cardsRepo } from '@/db';
import { CardQrPanel, isLinkUsable, type QrMode } from '@/features/cards/components/CardQrPanel';
import { prettyUrl } from '@/features/cards/display';
import { FIELD_LABELS } from '@/features/cards/model';
import { publicCardUrl, saveQrPngToGallery, shareCardLink, shareQrPng, shareVcfFile, shareViaWhatsApp } from '@/features/cards/share';
import { useCardLinkStatus } from '@/features/cards/useCardLinkStatus';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { haptics } from '@/lib/haptics';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';
import type { CardFieldKey, DigitalCard } from '@/types/models';

function fieldSummary(card: DigitalCard): { publicKeys: CardFieldKey[]; privateKeys: CardFieldKey[] } {
  const keys = Object.keys(FIELD_LABELS) as CardFieldKey[];
  const has = (k: CardFieldKey) => {
    if (k === 'photo') return Boolean(card.photoLocalUri || card.photoUrl);
    if (k === 'logo') return Boolean(card.logoLocalUri || card.logoUrl);
    if (k === 'links') return card.fields.links.length > 0;
    return Boolean(String(card.fields[k] ?? '').trim());
  };
  const filled = keys.filter(has);
  return {
    publicKeys: filled.filter((k) => card.visibility[k]),
    privateKeys: filled.filter((k) => !card.visibility[k]),
  };
}

export default function ShareCardScreen() {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: card, loading } = useLiveQuery(() => cardsRepo.getCard(String(id)), [id], ['digital_cards']);
  const status = useCardLinkStatus(card ?? null);
  const [mode, setMode] = useState<QrMode>('link');
  const svgRef = useRef<Svg>(null);

  const header = <ScreenHeader title="Share card" back="close" />;

  if (!loading && !card) {
    return (
      <Screen header={header}>
        <EmptyState icon={EyeOff} title="Card not found" message="It may have been deleted." actionLabel="Close" onAction={() => router.back()} />
      </Screen>
    );
  }
  if (!card) return <Screen header={header}>{null}</Screen>;

  const url = publicCardUrl(card.slug);
  const linkOk = isLinkUsable(status);
  const { publicKeys, privateKeys } = fieldSummary(card);
  const name = card.fields.fullName || card.label || 'card';

  const run = (fn: () => Promise<unknown>, failure: string) => () => {
    void fn().catch(() => toast.error(failure));
  };

  const copyLink = async () => {
    if (!url) return;
    await Clipboard.setStringAsync(url);
    haptics.success();
    toast.success('Link copied');
  };

  const shareQr = () => {
    const svg = svgRef.current;
    if (!svg) return;
    svg.toDataURL((base64) => {
      void shareQrPng(base64, name).catch(() => toast.error('Could not share the QR image'));
    }, { width: 1024, height: 1024 });
  };

  const saveQr = () => {
    const svg = svgRef.current;
    if (!svg) return;
    svg.toDataURL((base64) => {
      void saveQrPngToGallery(base64, name).then((res) => {
        if (res.ok) {
          haptics.success();
          toast.success('QR code saved to your gallery');
        } else toast.error(res.message);
      });
    }, { width: 1024, height: 1024 });
  };

  return (
    <Screen header={header}>
      <Card padded style={styles.qrCard}>
        <CardQrPanel card={card} status={status} mode={mode} onModeChange={setMode} size={Math.min(260, width - 120)} svgRef={svgRef} />
      </Card>

      {url && linkOk ? (
        <View style={[styles.linkRow, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radii.md }]}>
          <Globe size={16} color={theme.colors.textTertiary} />
          <Text variant="subhead" numberOfLines={1} style={styles.flex} selectable>
            {prettyUrl(url)}
          </Text>
          <IconButton icon={Copy} accessibilityLabel="Copy link" variant="filled" size={36} onPress={() => void copyLink()} />
        </View>
      ) : null}

      <GroupLabel title="Send" style={styles.label} />
      <ListGroup>
        <ListRow icon={MessageCircle} iconTint="#FFFFFF" iconBackground="#25D366" title="WhatsApp" subtitle={linkOk ? 'Send your card link' : 'Send an intro message'} chevron onPress={run(() => shareViaWhatsApp(card), 'WhatsApp is not available')} />
        <ListRow icon={Share2} title="Share link" subtitle="Messages, email, LinkedIn…" chevron onPress={run(() => shareCardLink(card), 'Could not open the share sheet')} />
        <ListRow icon={Download} title="Send contact file (.vcf)" subtitle="Works everywhere, no internet needed to open" chevron onPress={run(() => shareVcfFile(card), 'Could not create the contact file')} />
        <ListRow icon={ImageIcon} title="Share QR image" subtitle="For email signatures, slides and print" chevron onPress={shareQr} />
        <ListRow icon={ImageDown} title="Save QR to gallery" subtitle="Keep the QR code in your photos" chevron onPress={saveQr} />
        {url && linkOk ? (
          <ListRow icon={ExternalLink} title="Preview public page" subtitle="See exactly what others see" chevron onPress={() => void WebBrowser.openBrowserAsync(url)} />
        ) : null}
      </ListGroup>

      <GroupLabel title="Views" style={styles.label} />
      <ListGroup>
        <ListRow
          icon={Eye}
          title="Card views"
          value={String(card.viewCount)}
          subtitle={linkOk ? 'People who opened your link (refreshes count once a day)' : 'Counted once your public link is live'}
          chevron
          onPress={() => router.push({ pathname: '/cards/analytics', params: { card: card.id } })}
        />
      </ListGroup>

      <GroupLabel title="Privacy" style={styles.label} />
      <Card padded style={styles.privacy}>
        <View style={styles.privacyHead}>
          <Globe size={16} color={theme.colors.success} />
          <Text variant="subhead" weight="semibold">
            Visible to anyone you share with
          </Text>
        </View>
        <Text variant="footnote" color="textSecondary">
          {publicKeys.length ? publicKeys.map((k) => FIELD_LABELS[k]).join(' · ') : 'Nothing yet — make some fields public in the editor.'}
        </Text>
        <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />
        <View style={styles.privacyHead}>
          <Lock size={16} color={theme.colors.textSecondary} />
          <Text variant="subhead" weight="semibold">
            Private — stays on your phone
          </Text>
        </View>
        <Text variant="footnote" color="textSecondary">
          {privateKeys.length ? privateKeys.map((k) => FIELD_LABELS[k]).join(' · ') : 'No private fields.'}
        </Text>
        <Text variant="caption" color="textTertiary" style={styles.privacyNote}>
          The link, QR code and contact file include only public fields.
        </Text>
      </Card>
      <ListGroup style={styles.editRow}>
        <ListRow title="Change what's public" chevron onPress={() => router.push({ pathname: '/cards/[id]/edit', params: { id: card.id } })} />
      </ListGroup>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  qrCard: { alignItems: 'center', marginTop: 4 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14, paddingRight: 6, height: 50, marginTop: 14, borderWidth: StyleSheet.hairlineWidth },
  label: { marginTop: 22 },
  privacy: { gap: 8 },
  privacyHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 6 },
  privacyNote: { marginTop: 4 },
  editRow: { marginTop: 12 },
});
