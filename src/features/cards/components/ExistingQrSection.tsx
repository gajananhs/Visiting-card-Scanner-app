import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { openBrowserAsync } from 'expo-web-browser';
import { ClipboardCopy, Download, ExternalLink, Eye, Image as ImageIcon, Link2, QrCode, Share2, Trash2 } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import type Svg from 'react-native-svg';

import { BottomSheet, Button, GroupLabel, ListGroup, ListRow, Text, TextField } from '@/components/ui';
import { cardsRepo } from '@/db';
import { classifyQr } from '@/features/scanner/qrClassify';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { formatDateTime } from '@/lib/dates';
import { haptics } from '@/lib/haptics';
import { pluralize } from '@/lib/strings';
import { confirm } from '@/stores/dialogStore';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';

import { prettyUrl } from '../display';
import { checkUrl, decodeQrFromImage, isOpenableUrl, useSavedLinks, type SavedLink } from '../savedLinks';
import { saveQrPngToGallery, shareLink, shareQrPng } from '../share';
import { QRCode } from './QRCode';

type View_ =
  | { step: 'closed' }
  | { step: 'choose' }
  | { step: 'link' }
  | { step: 'preview'; kind: SavedLink['kind']; data: string }
  | { step: 'detail'; id: string };

const TITLES: Record<Exclude<View_['step'], 'closed'>, string> = {
  choose: 'Add existing QR / link',
  link: 'Paste a link',
  preview: 'Save this?',
  detail: 'Saved QR / link',
};

/** The user's own card behind a saved link or QR (Tessera card URL), if any. */
export function ownCardFor<T extends { slug: string }>(data: string, cards: T[]): T | null {
  const q = classifyQr(data);
  return q.kind === 'card' ? (cards.find((c) => c.slug === q.slug) ?? null) : null;
}

const label = (data: string) => (isOpenableUrl(data) ? prettyUrl(data) : data.replace(/\s+/g, ' ').trim());

/**
 * "Add Existing QR / Link" for My Card: lets people keep a QR code or link they
 * already use, next to the cards Tessera generates. Entries are stored exactly
 * as imported and are never replaced by a generated code.
 */
export function ExistingQrSection() {
  const theme = useTheme();
  const items = useSavedLinks((s) => s.items);
  const add = useSavedLinks((s) => s.add);
  const remove = useSavedLinks((s) => s.remove);
  const [view, setView] = useState<View_>({ step: 'closed' });
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const qrRef = useRef<Svg>(null);
  const { data: cards } = useLiveQuery(() => cardsRepo.listCards(), [], ['digital_cards']);
  const viewsFor = (data: string) => {
    const own = ownCardFor(data, cards ?? []);
    return own ? own.viewCount : null;
  };

  const open = (next: View_) => {
    setError(null);
    setView(next);
  };
  const close = () => {
    setView({ step: 'closed' });
    setText('');
    setError(null);
  };

  const importFromGallery = async () => {
    setError(null);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError('Photo access is off. Enable it in Settings to import a QR code.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (res.canceled || !res.assets[0]) return;
    setBusy(true);
    const result = await decodeQrFromImage(res.assets[0].uri);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setView({ step: 'preview', kind: 'qr', data: result.data });
  };

  const previewLink = () => {
    const check = checkUrl(text);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError(null);
    setView({ step: 'preview', kind: 'link', data: check.url });
  };

  const save = (kind: SavedLink['kind'], data: string) => {
    if (add(kind, data)) toast.success('Saved to My Card');
    else toast.info('You’ve already saved this.');
    close();
  };

  const detail = view.step === 'detail' ? items.find((i) => i.id === view.id) : undefined;

  const copy = async (data: string) => {
    await Clipboard.setStringAsync(data);
    toast.success(isOpenableUrl(data) ? 'Link copied' : 'Copied');
  };
  const withQrPng = (fn: (base64: string) => Promise<void>) => {
    const svg = qrRef.current;
    if (!svg) {
      toast.error('The QR code is not ready yet');
      return;
    }
    svg.toDataURL((base64) => void fn(base64), { width: 1024, height: 1024 });
  };
  const shareQrImage = (data: string) =>
    withQrPng(async (b64) => {
      try {
        await shareQrPng(b64, label(data).slice(0, 40));
      } catch {
        toast.error('Could not share the QR image');
      }
    });
  const saveQrImage = (data: string) =>
    withQrPng(async (b64) => {
      const res = await saveQrPngToGallery(b64, label(data).slice(0, 40));
      if (res.ok) {
        haptics.success();
        toast.success('QR code saved to your gallery');
      } else toast.error(res.message);
    });
  const shareItem = async (data: string) => {
    try {
      await shareLink(data, 'Share link');
    } catch {
      toast.error('Could not open the share sheet');
    }
  };
  const openLink = async (data: string) => {
    try {
      await openBrowserAsync(data);
    } catch {
      toast.error('Couldn’t open the link');
    }
  };
  const removeItem = async (item: SavedLink) => {
    const ok = await confirm({
      title: 'Remove this QR / link?',
      message: 'It is only removed from this list. The link itself and any printed copies keep working.',
      confirmLabel: 'Remove',
      destructive: true,
    });
    if (!ok) return;
    remove(item.id);
    close();
    toast.show('Removed');
  };

  const qrFrame = (data: string, size: number, ref?: React.Ref<Svg>) => (
    <View style={[styles.qrFrame, { borderRadius: theme.radii.xl, borderColor: theme.colors.border, padding: size * 0.06 }]}>
      <QRCode ref={ref} value={data} size={size} quiet={1} ecc="M" accessibilityLabel={`QR code for ${label(data)}`} />
    </View>
  );

  return (
    <View style={styles.root}>
      <ListGroup>
        <ListRow
          icon={QrCode}
          title="Add Existing QR / Link"
          subtitle="Already have a QR code or card link? Save it here"
          chevron
          onPress={() => open({ step: 'choose' })}
        />
      </ListGroup>

      {items.length ? (
        <View>
          <GroupLabel title="Saved QR codes & links" />
          <ListGroup>
            {items.map((item) => (
              <ListRow
                key={item.id}
                icon={item.kind === 'qr' ? QrCode : Link2}
                title={label(item.data)}
                subtitle={[
                  item.kind === 'qr' ? 'Imported QR code' : 'Saved link',
                  viewsFor(item.data) !== null ? pluralize(viewsFor(item.data) ?? 0, 'view') : formatDateTime(item.createdAt),
                ].join(' · ')}
                chevron
                onPress={() => open({ step: 'detail', id: item.id })}
              />
            ))}
          </ListGroup>
        </View>
      ) : null}

      <BottomSheet
        visible={view.step !== 'closed' && !(view.step === 'detail' && !detail)}
        onClose={close}
        title={view.step === 'closed' ? undefined : TITLES[view.step]}
      >
        <KeyboardAvoidingView behavior="padding">
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {view.step === 'choose' ? (
              <View style={styles.stack}>
                <ListGroup>
                  <ListRow
                    icon={ImageIcon}
                    title="Import QR code from gallery"
                    subtitle={busy ? 'Reading the image…' : 'Choose a picture of the QR code'}
                    chevron
                    onPress={busy ? undefined : () => void importFromGallery()}
                  />
                  <ListRow icon={Link2} title="Paste a link" subtitle="Type or paste your existing card link" chevron onPress={() => open({ step: 'link' })} />
                </ListGroup>
                {error ? (
                  <Text variant="footnote" color="danger" accessibilityRole="alert">
                    {error}
                  </Text>
                ) : null}
                <Button label="Cancel" variant="ghost" onPress={close} fullWidth />
              </View>
            ) : null}

            {view.step === 'link' ? (
              <View style={styles.stack}>
                <TextField
                  label="Link"
                  value={text}
                  onChangeText={(t) => {
                    setText(t);
                    setError(null);
                  }}
                  placeholder="https://example.com/your-card"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  autoFocus
                  error={error ?? undefined}
                  returnKeyType="go"
                  onSubmitEditing={previewLink}
                />
                <Button label="Preview" onPress={previewLink} disabled={!text.trim()} fullWidth />
                <Button label="Back" variant="ghost" onPress={() => open({ step: 'choose' })} fullWidth />
              </View>
            ) : null}

            {view.step === 'preview' ? (
              <View style={styles.stack}>
                <View style={styles.center}>{qrFrame(view.data, 168)}</View>
                <View style={[styles.box, { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radii.md }]}>
                  <Text variant="caption" color="textSecondary">
                    {view.kind === 'qr' ? 'Found in the QR code' : 'Link'}
                    {isOpenableUrl(view.data) ? '' : ' · not a web link'}
                  </Text>
                  <Text variant="subhead" selectable numberOfLines={6}>
                    {view.data}
                  </Text>
                </View>
                <Button label="Save to My Card" onPress={() => save(view.kind, view.data)} fullWidth />
                <Button label="Cancel" variant="ghost" onPress={close} fullWidth />
              </View>
            ) : null}

            {detail ? (
              <View style={styles.stack}>
                <View style={styles.center}>{qrFrame(detail.data, 220, qrRef)}</View>
                <View style={[styles.box, { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radii.md }]}>
                  <Text variant="caption" color="textSecondary">
                    {detail.kind === 'qr' ? 'Imported QR code' : 'Saved link'}
                  </Text>
                  <Text variant="subhead" selectable numberOfLines={6}>
                    {detail.data}
                  </Text>
                </View>
                <ListGroup>
                  {viewsFor(detail.data) !== null ? (
                    <ListRow icon={Eye} title="Card views" value={String(viewsFor(detail.data))} subtitle="Your Tessera card behind this link" />
                  ) : null}
                  {isOpenableUrl(detail.data) ? (
                    <ListRow icon={Share2} title="Share link" subtitle="WhatsApp, email, messages…" chevron onPress={() => void shareItem(detail.data)} />
                  ) : null}
                  <ListRow
                    icon={ClipboardCopy}
                    title={isOpenableUrl(detail.data) ? 'Copy link' : 'Copy'}
                    chevron
                    onPress={() => void copy(detail.data)}
                  />
                  <ListRow icon={ImageIcon} title="Share QR image" subtitle="Send the QR code as a picture" chevron onPress={() => shareQrImage(detail.data)} />
                  <ListRow icon={Download} title="Save QR to gallery" subtitle="Keep a copy in your photos" chevron onPress={() => saveQrImage(detail.data)} />
                  {isOpenableUrl(detail.data) ? (
                    <ListRow icon={ExternalLink} title="Open link" subtitle={prettyUrl(detail.data)} chevron onPress={() => void openLink(detail.data)} />
                  ) : null}
                </ListGroup>
                <Button label="Remove" icon={Trash2} variant="ghost" onPress={() => void removeItem(detail)} fullWidth />
              </View>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 18 },
  stack: { gap: 14, paddingBottom: 4 },
  center: { alignItems: 'center' },
  qrFrame: { backgroundColor: '#FFFFFF', borderWidth: StyleSheet.hairlineWidth },
  box: { padding: 12, gap: 4 },
});
