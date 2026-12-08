import { zodResolver } from '@hookform/resolvers/zod';
import { router, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { Link2, Plus, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Controller, useFieldArray, useForm, useWatch, type Control } from 'react-hook-form';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import {
  Button,
  Chip,
  EmptyState,
  GroupLabel,
  ListGroup,
  ScalePressable,
  Screen,
  ScreenHeader,
  SegmentedControl,
  Skeleton,
  Text,
  TextField,
  ToggleRow,
} from '@/components/ui';
import { cardsRepo } from '@/db';
import { AccentPicker, FONT_OPTIONS, ImageTile, TemplatePicker, VisibilityPill } from '@/features/cards/components/BuilderParts';
import { DigitalCardView } from '@/features/cards/components/DigitalCardView';
import { applyFormValues, cardFormSchema, firstErrorMessage, toFormValues, type CardFormValues } from '@/features/cards/form';
import { pickCardImage } from '@/features/cards/images';
import { CARD_KINDS, FIELD_LABELS } from '@/features/cards/model';
import { haptics } from '@/lib/haptics';
import { deleteFileQuietly } from '@/services/files';
import { confirm } from '@/stores/dialogStore';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';
import type { CardFields, DigitalCard } from '@/types/models';

type TextFieldKey = Exclude<keyof CardFields, 'links'>;

interface FieldSpec {
  key: TextFieldKey;
  placeholder: string;
  keyboardType?: 'default' | 'phone-pad' | 'email-address' | 'url';
  autoCapitalize?: 'none' | 'words' | 'sentences';
  multiline?: boolean;
  helper?: string;
}

const GROUPS: { title: string; fields: FieldSpec[] }[] = [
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

type Tab = 'details' | 'design';

export default function CardBuilderScreen() {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [card, setCard] = useState<DigitalCard | null>(null);
  const [missing, setMissing] = useState(false);
  const [tab, setTab] = useState<Tab>('details');
  const [saving, setSaving] = useState(false);

  const form = useForm<CardFormValues>({ resolver: zodResolver(cardFormSchema), mode: 'onBlur' });
  const { control, reset, handleSubmit, setValue, formState } = form;
  const links = useFieldArray({ control, name: 'fields.links' });
  const values = useWatch({ control }) as CardFormValues | undefined;

  useEffect(() => {
    let alive = true;
    void cardsRepo.getCard(String(id)).then((c) => {
      if (!alive) return;
      if (!c) setMissing(true);
      else {
        setCard(c);
        reset(toFormValues(c));
      }
    });
    return () => {
      alive = false;
    };
  }, [id, reset]);

  const [leaving, setLeaving] = useState(false);
  const disablePrevention = usePreventRemove(formState.isDirty && !leaving, ({ repeat }) => {
    void confirm({
      title: 'Discard changes?',
      message: 'Your edits to this card have not been saved.',
      confirmLabel: 'Discard',
      cancelLabel: 'Keep editing',
      destructive: true,
    }).then((ok) => {
      if (ok) {
        setLeaving(true);
        repeat();
      }
    });
  });

  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/card');
  };

  const onSave = handleSubmit(
    async (values) => {
      if (!card) return;
      setSaving(true);
      try {
        const next = applyFormValues(card, values);
        await cardsRepo.saveCard(next);
        if (card.photoLocalUri && card.photoLocalUri !== next.photoLocalUri) deleteFileQuietly(card.photoLocalUri);
        if (card.logoLocalUri && card.logoLocalUri !== next.logoLocalUri) deleteFileQuietly(card.logoLocalUri);
        setLeaving(true);
        disablePrevention();
        haptics.success();
        toast.success('Card saved');
        leave();
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Could not save the card');
      } finally {
        setSaving(false);
      }
    },
    (errors) => {
      haptics.warning();
      setTab('details');
      toast.error(firstErrorMessage(errors) ?? 'Please check the highlighted fields');
    },
  );

  const pick = async (kind: 'photo' | 'logo') => {
    try {
      const uri = await pickCardImage(kind);
      if (uri) setValue(kind === 'photo' ? 'photoLocalUri' : 'logoLocalUri', uri, { shouldDirty: true });
    } catch {
      toast.error('Could not use that image');
    }
  };

  const header = (
    <ScreenHeader
      title="Edit card"
      right={<Button label="Save" size="sm" variant="accent" onPress={onSave} loading={saving} disabled={!card} />}
    />
  );

  if (missing) {
    return (
      <Screen header={header}>
        <EmptyState icon={Link2} title="Card not found" message="It may have been deleted on another device." actionLabel="Back to My Card" onAction={leave} />
      </Screen>
    );
  }

  if (!card) {
    return (
      <Screen header={header}>
        <Skeleton height={(width - 64) / 1.75} radius={14} style={{ alignSelf: 'center', width: width - 64 }} />
      </Screen>
    );
  }

  const preview = values?.theme ? applyFormValues(card, { ...toFormValues(card), ...values }) : card;
  const previewWidth = width - 64;
  const pad = theme.spacing.xl;

  return (
    <Screen header={header} padded={false} keyboard scrollProps={{ stickyHeaderIndices: [0] }}>
      <View style={[styles.sticky, { backgroundColor: theme.colors.background, paddingHorizontal: pad }]}>
        <View style={styles.previewWrap}>
          <DigitalCardView card={preview} width={previewWidth} placeholders />
        </View>
        <SegmentedControl<Tab>
          options={[
            { label: 'Details', value: 'details' },
            { label: 'Design', value: 'design' },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>

      <View style={[styles.content, { paddingHorizontal: pad }]}>
        {tab === 'details' ? (
          <>
            <Section title="Card">
              <Controller
                control={control}
                name="label"
                render={({ field, fieldState }) => (
                  <TextField
                    label="Card name (only you see this)"
                    value={field.value}
                    onChangeText={field.onChange}
                    onBlur={field.onBlur}
                    error={fieldState.error?.message}
                    placeholder="e.g. Work card"
                  />
                )}
              />
              <Controller
                control={control}
                name="kind"
                render={({ field }) => (
                  <View style={styles.chips}>
                    {CARD_KINDS.map((k) => (
                      <Chip key={k.kind} label={k.label} selected={field.value === k.kind} onPress={() => field.onChange(k.kind)} />
                    ))}
                  </View>
                )}
              />
            </Section>

            <Section title="Photo & logo">
              <View style={styles.images}>
                <View style={styles.imageCol}>
                  <ImageTile
                    label="Photo"
                    round
                    uri={values ? (values.photoLocalUri ?? card.photoUrl) : card.photoUrl}
                    onPick={() => void pick('photo')}
                    onRemove={() => setValue('photoLocalUri', null, { shouldDirty: true })}
                  />
                  <VisibilityToggle control={control} name="photo" label={FIELD_LABELS.photo} />
                </View>
                <View style={styles.imageCol}>
                  <ImageTile
                    label="Logo"
                    uri={values ? (values.logoLocalUri ?? card.logoUrl) : card.logoUrl}
                    onPick={() => void pick('logo')}
                    onRemove={() => setValue('logoLocalUri', null, { shouldDirty: true })}
                  />
                  <VisibilityToggle control={control} name="logo" label={FIELD_LABELS.logo} />
                </View>
              </View>
            </Section>

            {GROUPS.map((g) => (
              <Section key={g.title} title={g.title}>
                {g.fields.map((f) => (
                  <FieldInput key={f.key} control={control} spec={f} />
                ))}
              </Section>
            ))}

            <Section title="Links" accessory={<VisibilityToggle control={control} name="links" label={FIELD_LABELS.links} />}>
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
                <ScalePressable
                  onPress={() => links.append({ label: '', url: '' })}
                  accessibilityRole="button"
                  accessibilityLabel="Add link"
                  style={styles.add}
                >
                  <Plus size={16} color={theme.colors.accent} strokeWidth={2.4} />
                  <Text variant="subhead" weight="semibold" color="accent">
                    Add link
                  </Text>
                </ScalePressable>
              ) : null}
            </Section>
          </>
        ) : (
          <>
            <Section title="Template">
              <Controller
                control={control}
                name="theme.templateId"
                render={({ field }) => <TemplatePicker card={preview} value={field.value} onChange={field.onChange} />}
              />
            </Section>
            <Section title="Accent colour">
              <Controller
                control={control}
                name="theme.accentColor"
                render={({ field }) => <AccentPicker value={field.value} onChange={field.onChange} />}
              />
            </Section>
            <Section title="Typeface">
              <Controller
                control={control}
                name="theme.font"
                render={({ field }) => <SegmentedControl options={FONT_OPTIONS} value={field.value} onChange={field.onChange} />}
              />
            </Section>
            <Section title="Alignment">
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
            </Section>
            <ListGroup>
              <Controller
                control={control}
                name="theme.dark"
                render={({ field }) => (
                  <ToggleRow title="Dark card" subtitle="A darker surface for this template" value={field.value} onValueChange={field.onChange} />
                )}
              />
              <Controller
                control={control}
                name="isActive"
                render={({ field }) => (
                  <ToggleRow
                    title="Public link"
                    subtitle={
                      field.value
                        ? 'On — your link and QR show your public fields'
                        : 'Off — your link shows “card unavailable”'
                    }
                    value={field.value}
                    onValueChange={field.onChange}
                  />
                )}
              />
            </ListGroup>
          </>
        )}
      </View>
    </Screen>
  );
}

function Section({ title, accessory, children }: { title: string; accessory?: React.ReactNode; children: React.ReactNode }) {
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

function VisibilityToggle({ control, name, label }: { control: Control<CardFormValues>; name: string; label: string }) {
  return (
    <Controller
      control={control}
      name={`visibility.${name}`}
      render={({ field }) => <VisibilityPill value={Boolean(field.value)} onChange={field.onChange} label={label} />}
    />
  );
}

function FieldInput({ control, spec }: { control: Control<CardFormValues>; spec: FieldSpec }) {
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

const styles = StyleSheet.create({
  flex: { flex: 1 },
  sticky: { paddingBottom: 12, gap: 14 },
  previewWrap: { alignItems: 'center', paddingTop: 4 },
  content: { gap: 26, paddingTop: 12 },
  section: { gap: 10 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  groupLabel: { marginBottom: 0, marginTop: 0 },
  sectionBody: { gap: 12 },
  chips: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  images: { flexDirection: 'row', gap: 28 },
  imageCol: { gap: 8 },
  linkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  linkLabel: { width: 110 },
  remove: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, alignSelf: 'flex-start', minHeight: 36 },
});
