import { Info, WifiOff } from 'lucide-react-native';
import { useMemo, type Ref } from 'react';
import { StyleSheet, View } from 'react-native';
import type Svg from 'react-native-svg';

import { SegmentedControl, Text } from '@/components/ui';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';
import type { DigitalCard } from '@/types/models';

import { cardDisplay, prettyUrl } from '../display';
import { publicCardUrl, vcardQrPayload } from '../payload';
import { LINK_STATUS_COPY, type LinkStatus } from '../service';
import { QRCode } from './QRCode';

export type QrMode = 'link' | 'vcard';

export function isLinkUsable(status: LinkStatus): boolean {
  return status === 'live' || status === 'pending';
}

export interface CardQrPanelProps {
  card: DigitalCard;
  status: LinkStatus;
  mode: QrMode;
  onModeChange: (mode: QrMode) => void;
  size: number;
  svgRef?: Ref<Svg>;
}

/**
 * QR code for a card with a Link / offline vCard switch. The QR is always dark
 * on white — inverted or low-contrast codes fail on many phone cameras.
 */
export function CardQrPanel({ card, status, mode, onModeChange, size, svgRef }: CardQrPanelProps) {
  const theme = useTheme();
  const linkOk = isLinkUsable(status);
  const effective: QrMode = linkOk ? mode : 'vcard';
  const url = publicCardUrl(card.slug);
  const vcard = useMemo(() => vcardQrPayload(card), [card]);
  const display = cardDisplay(card, { publicOnly: true });

  const value = effective === 'link' && url ? url : vcard.payload;
  const caption =
    effective === 'link' && url
      ? prettyUrl(url)
      : vcard.dropped.length
        ? `Offline vCard · left out to stay scannable: ${vcard.dropped.join(', ')}`
        : 'Offline vCard · scanning saves your contact directly';

  return (
    <View style={styles.root}>
      <SegmentedControl<QrMode>
        options={[
          { label: 'Link', value: 'link' },
          { label: 'vCard (offline)', value: 'vcard' },
        ]}
        value={effective}
        onChange={(m) => {
          if (m === 'link' && !linkOk) {
            toast.info(LINK_STATUS_COPY[status].detail);
            return;
          }
          onModeChange(m);
        }}
        style={styles.segment}
      />
      <View
        style={[
          styles.qrFrame,
          theme.shadows.sm,
          { borderRadius: theme.radii.xl, borderColor: theme.colors.border, padding: size * 0.06 },
        ]}
      >
        <QRCode
          ref={svgRef}
          value={value}
          size={size}
          quiet={1}
          ecc={effective === 'vcard' ? (vcard.bytes > 600 ? 'L' : 'M') : 'H'}
          badge={effective === 'link' ? { label: display.initials, color: card.theme.accentColor } : null}
          accessibilityLabel={
            effective === 'link' ? `QR code linking to your public card, ${prettyUrl(url ?? '')}` : 'QR code containing your contact details'
          }
        />
      </View>
      <Text variant="footnote" color="textSecondary" align="center" numberOfLines={2} style={styles.caption}>
        {caption}
      </Text>
      {!linkOk ? (
        <View style={[styles.note, { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radii.md }]}>
          {status === 'inactive' ? (
            <Info size={15} color={theme.colors.textSecondary} />
          ) : (
            <WifiOff size={15} color={theme.colors.textSecondary} />
          )}
          <View style={styles.flex}>
            <Text variant="footnote" weight="semibold">
              {LINK_STATUS_COPY[status].title}
            </Text>
            <Text variant="caption" color="textSecondary">
              {LINK_STATUS_COPY[status].detail}
            </Text>
          </View>
        </View>
      ) : status === 'pending' && effective === 'link' ? (
        <Text variant="caption" color="warning" align="center">
          {LINK_STATUS_COPY.pending.detail}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', gap: 14, alignSelf: 'stretch' },
  segment: { alignSelf: 'stretch' },
  qrFrame: { backgroundColor: '#FFFFFF', borderWidth: StyleSheet.hairlineWidth },
  caption: { paddingHorizontal: 12 },
  note: { flexDirection: 'row', gap: 10, padding: 12, alignSelf: 'stretch', alignItems: 'flex-start' },
  flex: { flex: 1, gap: 2 },
});
