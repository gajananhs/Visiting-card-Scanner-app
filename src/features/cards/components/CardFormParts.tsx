import { Plus, X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Controller, useFieldArray, type Control } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';

import { GroupLabel, ListGroup, ScalePressable, SegmentedControl, Text, TextField, ToggleRow } from '@/components/ui';
import { useTheme } from '@/theme';
import type { CardFields } from '@/types/models';

import type { CardLike } from '../display';
import type { CardFormValues } from '../form';
import { FIELD_LABELS } from '../model';
import { AccentPicker, FONT_OPTIONS, ImageTile, TemplatePicker, VisibilityPill } from './BuilderParts';

/** Form building blocks shared by the card editor and the Create New Card flow. */

type TextFieldKey = Exclude<keyof CardFields, 'links'>;

export interface FieldSpec {
  key: TextFieldKey;
  placeholder: string;
  keyboardType?: 'default' | 'phone-pad' | 'email-address' | 'url';
  autoCapitalize?: 'none' | 'words' | 'sentences';
  multiline?: boolean;
  helper?: string;
}

export const FIELD_GROUPS: { title: string; fields: FieldSpec[] }[] = [
  {
    title: 'About you',
    fields: [
      { key: 'fullName', placeholder: 'e.g. Priya Sharma', autoCapitalize: 'words' },
      { key: 'designation', placeholder: 'e.g. Founder & CEO', autoCapitalize: 'words' },
      { key: 'company', placeholder: 'e.g. Acme Pvt. Ltd.', autoCapitalize: 'words' },
      { key: 'bio', placeholder: 'One or two lines about what you do', autoCapitalize: 'sentences', multiline: true },
    ],
  },
  {
    title: 'Contact',
    fields: [
      { key: 'phone', placeholder: '+91 98765 43210', keyboardType: 'phone-pad' },
      { key: 'whatsapp', placeholder: 'Leave empty if same as phone', keyboardType: 'phone-pad' },
      { key: 'email', placeholder: 'name@company.com', keyboardType: 'email-address', autoCapitalize: 'none' },
      { key: 'website', placeholder: 'company.com', keyboardType: 'url', autoCapitalize: 'none' },
      {
        key: 'address',
        placeholder: 'Office address',
        autoCapitalize: 'words',
        multiline: true,
        helper: 'Hidden by default — only shown if you make it public.',
      },
    ],
  },
  {
    title: 'Social',
    fields: [
      { key: 'linkedin', placeholder: 'linkedin.com/in/you or handle', autoCapitalize: 'none', keyboardType: 'url' },
      { key: 'instagram', placeholder: '@handle', autoCapitalize: 'none' },
      { key: 'facebook', placeholder: 'Profile URL or username', autoCapitalize: 'none' },
      { key: 'twitter', placeholder: '@handle', autoCapitalize: 'none' },
    ],
  },
];

export function FormSection({ title, accessory, children }: { title: string; accessory?: ReactNode; children: ReactNode }) {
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

export function VisibilityToggle({ control, name, label }: { control: Control<CardFormValues>; name: string; label: string }) {
  return (
    <Controller
      control={control}
      name={`visibility.${name}`}
      render={({ field }) => <VisibilityPill value={Boolean(field.value)} onChange={field.onChange} label={label} />}
    />
  );
}

export function FieldInput({ control, spec }: { control: Control<CardFormValues>; spec: FieldSpec }) {
  return (
    <Controller
      control={control}
      name={`fields.${spec.key}`}
      render={({ field, fieldState }) => (
        <TextField
          label={FIELD_LABELS[spec.key]}
          value={field.value}
          onChangeText={field.onChange}
          onBlur={field.onBlur}
          error={fieldState.error?.message}
          helper={spec.helper}
          placeholder={spec.placeholder}
          keyboardType={spec.keyboardType}
          autoCapitalize={spec.autoCapitalize ?? 'sentences'}
          autoCorrect={false}
          multiline={spec.multiline}
          labelAccessory={<VisibilityToggle control={control} name={spec.key} label={FIELD_LABELS[spec.key]} />}
        />
      )}
    />
  );
}

/** Every text field group (About you, Contact, Social) with per-field visibility. */
export function CardFieldGroups({ control }: { control: Control<CardFormValues> }) {
  return (
    <>
      {FIELD_GROUPS.map((g) => (
        <FormSection key={g.title} title={g.title}>
          {g.fields.map((f) => (
            <FieldInput key={f.key} control={control} spec={f} />
          ))}
        </FormSection>
      ))}
    </>
  );
}

export function CardImagesSection({
  control,
  photoUri,
  logoUri,
  onPick,
  onRemove,
}: {
  control: Control<CardFormValues>;
  photoUri: string | null;
  logoUri: string | null;
  onPick: (kind: 'photo' | 'logo') => void;
  onRemove: (kind: 'photo' | 'logo') => void;
}) {
  return (
    <FormSection title="Photo & logo">
      <View style={styles.images}>
        <View style={styles.imageCol}>
          <ImageTile label="Photo" round uri={photoUri} onPick={() => onPick('photo')} onRemove={() => onRemove('photo')} />
          <VisibilityToggle control={control} name="photo" label={FIELD_LABELS.photo} />
        </View>
        <View style={styles.imageCol}>
          <ImageTile label="Logo" uri={logoUri} onPick={() => onPick('logo')} onRemove={() => onRemove('logo')} />
          <VisibilityToggle control={control} name="logo" label={FIELD_LABELS.logo} />
        </View>
      </View>
    </FormSection>
  );
}

export function CardLinksSection({ control }: { control: Control<CardFormValues> }) {
  const theme = useTheme();
  const links = useFieldArray({ control, name: 'fields.links' });
  return (
    <FormSection title="Links" accessory={<VisibilityToggle control={control} name="links" label={FIELD_LABELS.links} />}>
      {links.fields.map((l, i) => (
        <View key={l.id} style={styles.linkRow}>
          <Controller
            control={control}
            name={`fields.links.${i}.label`}
            render={({ field }) => (
              <TextField value={field.value} onChangeText={field.onChange} placeholder="Label" dense containerStyle={styles.linkLabel} />
            )}
          />
          <Controller
            control={control}
            name={`fields.links.${i}.url`}
            render={({ field, fieldState }) => (
              <TextField
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                placeholder="https://"
                autoCapitalize="none"
                keyboardType="url"
                dense
                error={fieldState.error?.message}
                containerStyle={styles.flex}
              />
            )}
          />
          <ScalePressable
            onPress={() => links.remove(i)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Remove link"
            style={[styles.remove, { backgroundColor: theme.colors.surfacePressed }]}
          >
            <X size={14} color={theme.colors.textSecondary} strokeWidth={2.4} />
          </ScalePressable>
        </View>
      ))}
      {links.fields.length < 8 ? (
        <ScalePressable onPress={() => links.append({ label: '', url: '' })} accessibilityRole="button" accessibilityLabel="Add link" style={styles.add}>
          <Plus size={16} color={theme.colors.accent} strokeWidth={2.4} />
          <Text variant="subhead" weight="semibold" color="accent">
            Add link
          </Text>
        </ScalePressable>
      ) : null}
    </FormSection>
  );
}

/** Template, accent, typeface, alignment, dark surface and (optionally) the public-link switch. */
export function CardDesignSection({
  control,
  preview,
  showTemplates = true,
  showPublicToggle = true,
}: {
  control: Control<CardFormValues>;
  preview: CardLike;
  showTemplates?: boolean;
  showPublicToggle?: boolean;
}) {
  return (
    <>
      {showTemplates ? (
        <FormSection title="Template">
          <Controller
            control={control}
            name="theme.templateId"
            render={({ field }) => <TemplatePicker card={preview} value={field.value} onChange={field.onChange} />}
          />
        </FormSection>
      ) : null}
      <FormSection title="Accent colour">
        <Controller control={control} name="theme.accentColor" render={({ field }) => <AccentPicker value={field.value} onChange={field.onChange} />} />
      </FormSection>
      <FormSection title="Typeface">
        <Controller
          control={control}
          name="theme.font"
          render={({ field }) => <SegmentedControl options={FONT_OPTIONS} value={field.value} onChange={field.onChange} />}
        />
      </FormSection>
      <FormSection title="Alignment">
        <Controller
          control={control}
          name="theme.align"
          render={({ field }) => (
            <SegmentedControl
              options={[
                { label: 'Left', value: 'left' },
                { label: 'Centre', value: 'center' },
              ]}
              value={field.value}
              onChange={field.onChange}
            />
          )}
        />
      </FormSection>
      <ListGroup>
        <Controller
          control={control}
          name="theme.dark"
          render={({ field }) => (
            <ToggleRow title="Dark card" subtitle="A darker surface for this template" value={field.value} onValueChange={field.onChange} />
          )}
        />
        {showPublicToggle ? <PublicLinkToggle control={control} /> : null}
      </ListGroup>
    </>
  );
}

export function PublicLinkToggle({ control }: { control: Control<CardFormValues> }) {
  return (
    <Controller
      control={control}
      name="isActive"
      render={({ field }) => (
        <ToggleRow
          title="Public link"
          subtitle={field.value ? 'On — your link and QR show your public fields' : 'Off — your link shows “card unavailable”'}
          value={field.value}
          onValueChange={field.onChange}
        />
      )}
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  section: { gap: 10 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  groupLabel: { marginBottom: 0, marginTop: 0 },
  sectionBody: { gap: 12 },
  images: { flexDirection: 'row', gap: 28 },
  imageCol: { gap: 8 },
  linkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  linkLabel: { width: 110 },
  remove: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, alignSelf: 'flex-start', minHeight: 36 },
});
