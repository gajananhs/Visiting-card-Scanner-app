import { FileText, Mail, MapPin, MessageCircle, Phone } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { IconButton, ListGroup, ListRow, SocialGlyph } from '@/components/ui';
import { socialUrl } from '@/features/vcard';
import type { Contact } from '@/types/models';

import { formatAddress } from '../draft';
import { EMAIL_KIND_LABELS, PHONE_KIND_LABELS, SOCIAL_KIND_LABELS } from '../labels';
import type { ContactActions } from '../useContactActions';

/** Every contact channel as tappable rows; long-press copies the value. */
export function ContactDetails({ contact: c, actions }: { contact: Contact; actions: ContactActions }) {
  const address = formatAddress(c.address, true);
  const rows = [
    ...c.phones
      .filter((p) => p.value.trim())
      .map((p, i) => (
        <ListRow
          key={`p${i}`}
          icon={Phone}
          title={p.value}
          subtitle={PHONE_KIND_LABELS[p.kind]}
          onPress={p.kind === 'fax' ? undefined : () => void actions.call(p)}
          onLongPress={() => void actions.copy(p.e164 ?? p.value, 'Number copied')}
          accessibilityHint="Calls this number. Long press to copy."
          trailing={
            p.kind === 'fax' ? null : (
              <IconButton
                icon={MessageCircle}
                accessibilityLabel={`WhatsApp ${p.value}`}
                onPress={() => void actions.whatsapp(p)}
                variant="filled"
                size={36}
              />
            )
          }
        />
      )),
    ...c.emails
      .filter((e) => e.value.trim())
      .map((e, i) => (
        <ListRow
          key={`e${i}`}
          icon={Mail}
          title={e.value}
          subtitle={EMAIL_KIND_LABELS[e.kind]}
          onPress={() => void actions.email(e.value)}
          onLongPress={() => void actions.copy(e.value, 'Email copied')}
          accessibilityHint="Writes an email. Long press to copy."
        />
      )),
    ...c.websites
      .filter((w) => w.value.trim())
      .map((w, i) => (
        <ListRow
          key={`w${i}`}
          leading={<SocialGlyph kind="website" size={32} />}
          title={w.value.replace(/^https?:\/\//i, '').replace(/\/$/, '')}
          subtitle="Website"
          onPress={() => void actions.website(w.value)}
          onLongPress={() => void actions.copy(w.value, 'Link copied')}
        />
      )),
    ...c.socials
      .filter((s) => s.value.trim())
      .map((s, i) => (
        <ListRow
          key={`s${i}`}
          leading={<SocialGlyph kind={s.kind} size={32} />}
          title={s.value.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')}
          subtitle={SOCIAL_KIND_LABELS[s.kind]}
          onPress={() => void actions.website(socialUrl(s.kind, s.value))}
          onLongPress={() => void actions.copy(socialUrl(s.kind, s.value), 'Link copied')}
        />
      )),
    ...(address
      ? [
          <ListRow
            key="addr"
            icon={MapPin}
            title={address}
            subtitle="Address"
            numberOfLines={4}
            onPress={() => void actions.map()}
            onLongPress={() => void actions.copy(formatAddress(c.address), 'Address copied')}
            accessibilityHint="Opens maps. Long press to copy."
          />,
        ]
      : []),
    ...c.customFields
      .filter((f) => f.value.trim())
      .map((f, i) => (
        <ListRow
          key={`c${i}`}
          icon={FileText}
          title={f.value}
          subtitle={f.label || 'Field'}
          numberOfLines={3}
          onLongPress={() => void actions.copy(f.value)}
        />
      )),
  ];

  if (!rows.length) return null;
  return (
    <View style={styles.root}>
      <ListGroup>{rows}</ListGroup>
    </View>
  );
}

const styles = StyleSheet.create({ root: { gap: 8 } });
