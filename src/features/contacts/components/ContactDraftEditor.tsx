import { Plus, X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import {
  Chip,
  ConfidenceDot,
  GroupLabel,
  ScalePressable,
  Text,
  TextField,
  type ConfidenceLevel,
} from '@/components/ui';
import type { ReviewField } from '@/features/ocr/parser/toDraft';
import { actionSheet } from '@/stores/dialogStore';
import { useTheme } from '@/theme';
import type { ContactDraft, EmailKind, PhoneKind, SocialKind } from '@/types/models';

import { EMAIL_KIND_LABELS, PHONE_KIND_LABELS, SOCIAL_KIND_LABELS } from '../labels';
import type { ContactDraftErrors } from '../validation';

export interface ContactDraftEditorProps {
  value: ContactDraft;
  onChange: (patch: Partial<ContactDraft>, field?: ReviewField) => void;
  errors?: ContactDraftErrors;
  /** OCR confidence per field (scan review only). */
  confidences?: Partial<Record<ReviewField, ConfidenceLevel>>;
  /** Fields the user already edited / confirmed. */
  confirmed?: Partial<Record<ReviewField, true>>;
  onConfirm?: (field: ReviewField) => void;
  /** Show the notes and "met at" fields. */
  showNotes?: boolean;
  autoFocusName?: boolean;
}

/**
 * Controlled editor for every contact field. Shared by manual entry, editing
 * and the scan review screen, where it also shows OCR confidence.
 */
export function ContactDraftEditor({
  value: d,
  onChange,
  errors = {},
  confidences,
  confirmed = {},
  onConfirm,
  showNotes = true,
  autoFocusName,
}: ContactDraftEditorProps) {
  const theme = useTheme();

  const accessory = (field: ReviewField): ReactNode => {
    const level = confidences?.[field];
    if (!level || confirmed[field]) return null;
    return (
      <View style={styles.accessory}>
        <ConfidenceDot level={level} />
        {level !== 'high' && onConfirm ? (
          <ScalePressable
            onPress={() => onConfirm(field)}
            haptic="selection"
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Mark as correct"
            style={[styles.confirm, { borderColor: theme.colors.border }]}
          >
            <Text variant="caption" weight="medium" color="textSecondary">
              Looks right
            </Text>
          </ScalePressable>
        ) : null}
      </View>
    );
  };

  const setName = (fullName: string) => onChange({ fullName, firstName: '', lastName: '' }, 'fullName');

  return (
    <View style={styles.root}>
      <Section title="Person">
        <TextField
          label="Full name"
          value={d.fullName}
          onChangeText={setName}
          autoFocus={autoFocusName}
          autoCapitalize="words"
          autoComplete="name"
          textContentType="name"
          placeholder="e.g. Priya Sharma"
          labelAccessory={accessory('fullName')}
          error={errors.fullName}
          returnKeyType="next"
        />
        <TextField
          label="Job title"
          value={d.jobTitle}
          onChangeText={(jobTitle) => onChange({ jobTitle }, 'jobTitle')}
          autoCapitalize="words"
          textContentType="jobTitle"
          placeholder="e.g. Head of Sales"
          labelAccessory={accessory('jobTitle')}
        />
        <TextField
          label="Company"
          value={d.company}
          onChangeText={(company) => onChange({ company }, 'company')}
          autoCapitalize="words"
          textContentType="organizationName"
          placeholder="e.g. Acme Pvt. Ltd."
          labelAccessory={accessory('company')}
        />
        <TextField
          label="Department"
          value={d.department}
          onChangeText={(department) => onChange({ department }, 'department')}
          autoCapitalize="words"
          placeholder="Optional"
          labelAccessory={accessory('department')}
        />
      </Section>

      <Section title="Phone" accessory={accessory('phones')}>
        {d.phones.map((p, i) => (
          <ListItemRow
            key={`phone-${i}`}
            kindLabel={PHONE_KIND_LABELS[p.kind]}
            onKind={async () => {
              const kind = (await actionSheet({
                title: 'Phone type',
                options: (Object.keys(PHONE_KIND_LABELS) as PhoneKind[]).map((k) => ({ label: PHONE_KIND_LABELS[k], value: k })),
              })) as PhoneKind | null;
              if (kind) onChange({ phones: d.phones.map((x, j) => (j === i ? { ...x, kind } : x)) }, 'phones');
            }}
            value={p.value}
            onChangeText={(value) =>
              onChange({ phones: d.phones.map((x, j) => (j === i ? { ...x, value, e164: undefined } : x)) }, 'phones')
            }
            onRemove={() => onChange({ phones: d.phones.filter((_, j) => j !== i) }, 'phones')}
            keyboardType="phone-pad"
            placeholder="+91 98765 43210"
            error={errors[`phones.${i}.value`]}
          />
        ))}
        <AddButton
          label="Add phone"
          onPress={() => onChange({ phones: [...d.phones, { kind: d.phones.length ? 'work' : 'mobile', value: '' }] })}
        />
      </Section>

      <Section title="Email" accessory={accessory('emails')}>
        {d.emails.map((e, i) => (
          <ListItemRow
            key={`email-${i}`}
            kindLabel={EMAIL_KIND_LABELS[e.kind]}
            onKind={async () => {
              const kind = (await actionSheet({
                title: 'Email type',
                options: (Object.keys(EMAIL_KIND_LABELS) as EmailKind[]).map((k) => ({ label: EMAIL_KIND_LABELS[k], value: k })),
              })) as EmailKind | null;
              if (kind) onChange({ emails: d.emails.map((x, j) => (j === i ? { ...x, kind } : x)) }, 'emails');
            }}
            value={e.value}
            onChangeText={(value) => onChange({ emails: d.emails.map((x, j) => (j === i ? { ...x, value } : x)) }, 'emails')}
            onRemove={() => onChange({ emails: d.emails.filter((_, j) => j !== i) }, 'emails')}
            keyboardType="email-address"
            autoCapitalize="none"
            placeholder="name@company.com"
            error={errors[`emails.${i}.value`]}
          />
        ))}
        <AddButton label="Add email" onPress={() => onChange({ emails: [...d.emails, { kind: 'work', value: '' }] })} />
      </Section>

      <Section title="Web & social" accessory={accessory('websites')}>
        {d.websites.map((w, i) => (
          <ListItemRow
            key={`web-${i}`}
            kindLabel="Website"
            value={w.value}
            onChangeText={(value) =>
              onChange({ websites: d.websites.map((x, j) => (j === i ? { value } : x)) }, 'websites')
            }
            onRemove={() => onChange({ websites: d.websites.filter((_, j) => j !== i) }, 'websites')}
            keyboardType="url"
            autoCapitalize="none"
            placeholder="www.company.com"
          />
        ))}
        {d.socials.map((s, i) => (
          <ListItemRow
            key={`social-${i}`}
            kindLabel={SOCIAL_KIND_LABELS[s.kind]}
            onKind={async () => {
              const kind = (await actionSheet({
                title: 'Profile type',
                options: (Object.keys(SOCIAL_KIND_LABELS) as SocialKind[]).map((k) => ({ label: SOCIAL_KIND_LABELS[k], value: k })),
              })) as SocialKind | null;
              if (kind) onChange({ socials: d.socials.map((x, j) => (j === i ? { ...x, kind } : x)) });
            }}
            value={s.value}
            onChangeText={(value) => onChange({ socials: d.socials.map((x, j) => (j === i ? { ...x, value } : x)) })}
            onRemove={() => onChange({ socials: d.socials.filter((_, j) => j !== i) })}
            autoCapitalize="none"
            placeholder="Profile URL or @handle"
          />
        ))}
        <View style={styles.addRow}>
          <AddButton label="Website" onPress={() => onChange({ websites: [...d.websites, { value: '' }] })} />
          <AddButton label="Social profile" onPress={() => onChange({ socials: [...d.socials, { kind: 'linkedin', value: '' }] })} />
        </View>
      </Section>

      <Section title="Address" accessory={accessory('address')}>
        <TextField
          label="Street"
          value={d.address.street}
          onChangeText={(street) => onChange({ address: { ...d.address, street } }, 'address')}
          multiline
          placeholder="Building, street, area"
          textContentType="fullStreetAddress"
        />
        <View style={styles.row2}>
          <TextField
            label="City"
            value={d.address.city}
            onChangeText={(city) => onChange({ address: { ...d.address, city } }, 'address')}
            containerStyle={styles.flex}
            textContentType="addressCity"
          />
          <TextField
            label="PIN / ZIP"
            value={d.address.postalCode}
            onChangeText={(postalCode) => onChange({ address: { ...d.address, postalCode } }, 'address')}
            containerStyle={styles.pin}
            keyboardType="number-pad"
            textContentType="postalCode"
          />
        </View>
        <View style={styles.row2}>
          <TextField
            label="State"
            value={d.address.state}
            onChangeText={(state) => onChange({ address: { ...d.address, state } }, 'address')}
            containerStyle={styles.flex}
            textContentType="addressState"
          />
          <TextField
            label="Country"
            value={d.address.country}
            onChangeText={(country) => onChange({ address: { ...d.address, country } }, 'address')}
            containerStyle={styles.flex}
            textContentType="countryName"
          />
        </View>
      </Section>

      <Section title="More fields">
        {d.customFields.map((f, i) => (
          <View key={`custom-${i}`} style={styles.customRow}>
            <TextField
              value={f.label}
              onChangeText={(label) =>
                onChange({ customFields: d.customFields.map((x, j) => (j === i ? { ...x, label } : x)) })
              }
              placeholder="Label"
              dense
              containerStyle={styles.customLabel}
            />
            <TextField
              value={f.value}
              onChangeText={(value) =>
                onChange({ customFields: d.customFields.map((x, j) => (j === i ? { ...x, value } : x)) })
              }
              placeholder="Value"
              dense
              containerStyle={styles.flex}
            />
            <RemoveButton onPress={() => onChange({ customFields: d.customFields.filter((_, j) => j !== i) })} />
          </View>
        ))}
        <AddButton
          label="Add field"
          onPress={() => onChange({ customFields: [...d.customFields, { label: '', value: '' }] })}
        />
      </Section>

      {showNotes ? (
        <Section title="Context">
          <TextField
            label="Where you met"
            value={d.metAt}
            onChangeText={(metAt) => onChange({ metAt })}
            placeholder="e.g. NASSCOM summit, Bengaluru"
            autoCapitalize="sentences"
          />
          <TextField
            label="Notes"
            value={d.notes}
            onChangeText={(notes) => onChange({ notes })}
            multiline
            placeholder="What did you talk about?"
            autoCapitalize="sentences"
          />
        </Section>
      ) : null}
    </View>
  );
}

function Section({ title, accessory, children }: { title: string; accessory?: ReactNode; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <GroupLabel title={title} style={styles.groupLabel} />
        {accessory}
      </View>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function ListItemRow({
  kindLabel,
  onKind,
  value,
  onChangeText,
  onRemove,
  error,
  ...input
}: {
  kindLabel: string;
  onKind?: () => void;
  value: string;
  onChangeText: (v: string) => void;
  onRemove: () => void;
  error?: string;
  keyboardType?: 'phone-pad' | 'email-address' | 'url' | 'default';
  autoCapitalize?: 'none' | 'words' | 'sentences';
  placeholder?: string;
}) {
  const theme = useTheme();
  return (
    <View style={styles.itemWrap}>
      <View
        style={[
          styles.item,
          {
            backgroundColor: theme.colors.surfaceMuted,
            borderRadius: theme.radii.md,
            borderColor: error ? theme.colors.danger : 'transparent',
          },
        ]}
      >
        {onKind ? (
          <Chip label={kindLabel} size="sm" onPress={onKind} accessibilityLabel={`Type: ${kindLabel}. Change`} />
        ) : (
          <Text variant="caption" color="textTertiary" style={styles.kindStatic}>
            {kindLabel}
          </Text>
        )}
        <TextInput
          value={value}
          onChangeText={onChangeText}
          style={[styles.itemInput, { color: theme.colors.text, fontFamily: theme.fontFamily.regular }]}
          placeholderTextColor={theme.colors.textTertiary}
          selectionColor={theme.colors.accent}
          cursorColor={theme.colors.accent}
          autoCorrect={false}
          accessibilityLabel={kindLabel}
          maxFontSizeMultiplier={1.5}
          {...input}
        />
        <RemoveButton onPress={onRemove} />
      </View>
      {error ? (
        <Text variant="caption" color="danger" style={styles.itemError}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function RemoveButton({ onPress }: { onPress: () => void }) {
  const theme = useTheme();
  return (
    <ScalePressable
      onPress={onPress}
      haptic="tap"
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel="Remove"
      style={[styles.remove, { backgroundColor: theme.colors.surfacePressed }]}
    >
      <X size={14} color={theme.colors.textSecondary} strokeWidth={2.4} />
    </ScalePressable>
  );
}

function AddButton({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <ScalePressable
      onPress={onPress}
      haptic="tap"
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.add}
    >
      <Plus size={16} color={theme.colors.accent} strokeWidth={2.4} />
      <Text variant="subhead" weight="semibold" color="accent">
        {label}
      </Text>
    </ScalePressable>
  );
}

const styles = StyleSheet.create({
  root: { gap: 22 },
  flex: { flex: 1 },
  section: { gap: 10 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  groupLabel: { marginBottom: 0, marginTop: 0 },
  sectionBody: { gap: 12 },
  accessory: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  confirm: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  itemWrap: { gap: 4 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 10, paddingRight: 8, minHeight: 50, borderWidth: 1 },
  kindStatic: { width: 56 },
  itemInput: { flex: 1, fontSize: 16, paddingVertical: 12 },
  itemError: { paddingHorizontal: 2 },
  remove: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  add: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, alignSelf: 'flex-start', minHeight: 36 },
  addRow: { flexDirection: 'row', gap: 20 },
  row2: { flexDirection: 'row', gap: 10 },
  pin: { width: 120 },
  customRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  customLabel: { width: 120 },
});
