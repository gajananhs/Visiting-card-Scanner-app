import { zodResolver } from '@hookform/resolvers/zod';
import { router, usePreventRemove } from 'expo-router';
import { Check, ChevronLeft, ChevronRight, EyeOff, Globe } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { Badge, Button, Chip, ListGroup, ListRow, ScalePressable, Screen, ScreenHeader, Text, TextField, ToggleRow } from '@/components/ui';
import { AccentPicker } from '@/features/cards/components/BuilderParts';
import {
  CardDesignSection,
  CardFieldGroups,
  CardImagesSection,
  CardLinksSection,
  FormSection,
} from '@/features/cards/components/CardFormParts';
import { DigitalCardView } from '@/features/cards/components/DigitalCardView';
import { applyFormValues, cardFormSchema, firstErrorMessage, toFormValues, type CardFormValues } from '@/features/cards/form';
import { pickCardImage } from '@/features/cards/images';
import { CARD_KINDS, FIELD_LABELS, TEMPLATES, visibilitySummary } from '@/features/cards/model';
import { createCardFromForm, draftCard } from '@/features/cards/service';
import { haptics } from '@/lib/haptics';
import { deleteFileQuietly } from '@/services/files';
import { confirm } from '@/stores/dialogStore';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';
import type { CardFields, DigitalCard } from '@/types/models';

type Step = 'template' | 'details' | 'preview';
const STEPS: { key: Step; label: string }[] = [
  { key: 'template', label: 'Template' },
  { key: 'details', label: 'Details' },
  { key: 'preview', label: 'Preview' },
];

/** Sample details so empty templates still show how a finished card looks. */
const SAMPLE: Partial<CardFields> = {
  fullName: 'Your Name',
  designation: 'Your role',
  company: 'Company',
  phone: '+91 98765 43210',
  email: 'name@company.com',
  website: 'company.com',
};

/**
 * Create New Card: choose a template, enter details (with photo, logo and
 * per-field privacy), then preview exactly what recipients see before saving.
 * Nothing is written until Save, and existing cards are never touched.
 */
export default function NewCardScreen() {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const base = useMemo(() => draftCard('personal'), []);
  const [step, setStep] = useState<Step>('template');
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  const form = useForm<CardFormValues>({ resolver: zodResolver(cardFormSchema), mode: 'onBlur', defaultValues: toFormValues(base) });
  const { control, handleSubmit, setValue, trigger, getValues, formState } = form;
  const values = (useWatch({ control }) as CardFormValues | undefined) ?? toFormValues(base);
  const preview: DigitalCard = applyFormValues(base, { ...toFormValues(base), ...values });

  const cleanupImages = () => {
    const v = getValues();
    if (v.photoLocalUri) deleteFileQuietly(v.photoLocalUri);
    if (v.logoLocalUri) deleteFileQuietly(v.logoLocalUri);
  };

  const disablePrevention = usePreventRemove((formState.isDirty || step !== 'template') && !done, ({ repeat }) => {
    void confirm({
      title: 'Discard this card?',
      message: 'The new card has not been saved. Your existing cards are not affected.',
      confirmLabel: 'Discard',
      cancelLabel: 'Keep editing',
      destructive: true,
    }).then((ok) => {
      if (ok) {
        cleanupImages();
        setDone(true);
        repeat();
      }
    });
  });

  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/card');
  };

  const pick = async (kind: 'photo' | 'logo') => {
    try {
      const uri = await pickCardImage(kind);
      if (!uri) return;
      const key = kind === 'photo' ? 'photoLocalUri' : 'logoLocalUri';
      const prev = getValues(key);
      if (prev) deleteFileQuietly(prev);
      setValue(key, uri, { shouldDirty: true });
    } catch {
      toast.error('Could not use that image');
    }
  };

  const removeImage = (kind: 'photo' | 'logo') => {
    const key = kind === 'photo' ? 'photoLocalUri' : 'logoLocalUri';
    const prev = getValues(key);
    if (prev) deleteFileQuietly(prev);
    setValue(key, null, { shouldDirty: true });
  };

  const next = async () => {
    if (step === 'template') {
      setStep('details');
      return;
    }
    if (step === 'details') {
      const ok = await trigger();
      if (!ok) {
        haptics.warning();
        toast.error(firstErrorMessage(form.formState.errors) ?? 'Please check the highlighted fields');
        return;
      }
      setStep('preview');
    }
  };

  const back = () => setStep(step === 'preview' ? 'details' : 'template');

  const save = handleSubmit(
    async (v) => {
      setSaving(true);
      try {
        await createCardFromForm(v);
        setDone(true);
        disablePrevention();
        haptics.success();
        toast.success('Card created');
        leave();
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Could not save the card');
      } finally {
        setSaving(false);
      }
    },
    (errors) => {
      haptics.warning();
      setStep('details');
      toast.error(firstErrorMessage(errors) ?? 'Please check the highlighted fields');
    },
  );

  const header = <ScreenHeader title="Create new card" />;
  const pad = theme.spacing.xl;
  const fullWidth = width - pad * 2;
  const stepIndex = STEPS.findIndex((s) => s.key === step);

  const footer = (
    <View style={styles.footer}>
      {step !== 'template' ? <Button label="Back" variant="secondary" icon={ChevronLeft} onPress={back} style={styles.footerBtn} /> : null}
      {step === 'preview' ? (
        <Button label="Save card" variant="accent" icon={Check} onPress={save} loading={saving} style={styles.footerBtn} testID="save-card" />
      ) : (
        <Button label="Next" variant="accent" iconRight={ChevronRight} onPress={() => void next()} style={styles.footerBtn} testID="next-step" />
      )}
    </View>
  );

  return (
    <Screen header={header} padded={false} keyboard footer={footer}>
      <View style={[styles.stepper, { paddingHorizontal: pad }]} accessibilityLabel={`Step ${stepIndex + 1} of 3: ${STEPS[stepIndex].label}`}>
        {STEPS.map((s, i) => {
          const active = i === stepIndex;
          const complete = i < stepIndex;
          return (
            <View key={s.key} style={styles.stepItem}>
              <View
                style={[
                  styles.stepDot,
                  { backgroundColor: active || complete ? theme.colors.accent : theme.colors.surfacePressed },
                ]}
              >
                {complete ? (
                  <Check size={12} color={theme.colors.onAccent} strokeWidth={3} />
                ) : (
                  <Text variant="caption" weight="semibold" style={{ color: active ? theme.colors.onAccent : theme.colors.textSecondary }}>
                    {i + 1}
                  </Text>
                )}
              </View>
              <Text variant="footnote" weight={active ? 'semibold' : 'medium'} color={active ? 'text' : 'textSecondary'}>
                {s.label}
              </Text>
            </View>
          );
        })}
      </View>

      {step === 'template' ? (
        <View style={[styles.content, { paddingHorizontal: pad }]}>
          <Text variant="subhead" color="textSecondary">
            Pick a design. You can change the template, colour and typeface any time.
          </Text>
          <FormSection title="Accent colour">
            <Controller control={control} name="theme.accentColor" render={({ field }) => <AccentPicker value={field.value} onChange={field.onChange} />} />
          </FormSection>
          <ListGroup>
            <Controller
              control={control}
              name="theme.dark"
              render={({ field }) => <ToggleRow title="Dark card" subtitle="A darker surface for this template" value={field.value} onValueChange={field.onChange} />}
            />
          </ListGroup>
          <View style={styles.gallery} accessibilityRole="radiogroup">
            {TEMPLATES.map((t) => {
              const selected = values.theme.templateId === t.id;
              const sample = { ...preview, theme: { ...preview.theme, templateId: t.id }, fields: withSample(preview.fields) };
              return (
                <ScalePressable
                  key={t.id}
                  onPress={() => setValue('theme.templateId', t.id, { shouldDirty: true })}
                  haptic="selection"
                  scaleTo={0.98}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${t.name} template. ${t.description}`}
                  testID={`template-${t.id}`}
                  style={styles.galleryItem}
                >
                  <View style={[styles.galleryFrame, { borderColor: selected ? theme.colors.accent : 'transparent' }]}>
                    <DigitalCardView card={sample} width={fullWidth - 8} />
                  </View>
                  <View style={styles.galleryMeta}>
                    <View style={styles.flex}>
                      <Text variant="bodyStrong">{t.name}</Text>
                      <Text variant="footnote" color="textSecondary">
                        {t.description}
                      </Text>
                    </View>
                    {selected ? <Badge label="Selected" tone="accent" /> : null}
                  </View>
                </ScalePressable>
              );
            })}
          </View>
        </View>
      ) : null}

      {step === 'details' ? (
        <View style={[styles.content, { paddingHorizontal: pad }]}>
          <View style={styles.previewWrap}>
            <DigitalCardView card={preview} width={fullWidth - 24} placeholders />
          </View>
          <FormSection title="Card">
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
          </FormSection>
          <CardImagesSection
            control={control}
            photoUri={values.photoLocalUri}
            logoUri={values.logoLocalUri}
            onPick={(k) => void pick(k)}
            onRemove={removeImage}
          />
          <Text variant="footnote" color="textSecondary">
            Use the Public / Private switch next to each field to choose what people see.
          </Text>
          <CardFieldGroups control={control} />
          <CardLinksSection control={control} />
          <CardDesignSection control={control} preview={preview} showTemplates={false} />
        </View>
      ) : null}

      {step === 'preview' ? (
        <View style={[styles.content, { paddingHorizontal: pad }]}>
          <FormSection title="Your card">
            <View style={styles.previewWrap}>
              <DigitalCardView card={preview} width={fullWidth - 8} />
            </View>
          </FormSection>
          <FormSection title="What people see">
            <View style={styles.previewWrap}>
              <DigitalCardView card={preview} width={fullWidth - 8} publicOnly />
            </View>
            <Text variant="footnote" color="textSecondary">
              {values.isActive
                ? 'Shown at your public link and QR code. Private fields never leave your phone.'
                : 'Public link is off: the link and QR will show “card unavailable” until you turn it on.'}
            </Text>
          </FormSection>
          <ListGroup>
            {visibilitySummary(preview).map((r) => (
              <ListRow
                key={r.key}
                icon={r.isPublic ? Globe : EyeOff}
                title={FIELD_LABELS[r.key]}
                subtitle={r.value}
                numberOfLines={1}
                trailing={<Badge label={r.isPublic ? 'Public' : 'Private'} tone={r.isPublic ? 'success' : 'neutral'} />}
              />
            ))}
          </ListGroup>
          <Text variant="footnote" color="textTertiary">
            Template: {TEMPLATES.find((t) => t.id === values.theme.templateId)?.name}
          </Text>
        </View>
      ) : null}
    </Screen>
  );
}

function withSample(fields: CardFields): CardFields {
  const out = { ...fields };
  (Object.keys(SAMPLE) as (keyof typeof SAMPLE)[]).forEach((k) => {
    if (!String(out[k] ?? '').trim()) (out as Record<string, unknown>)[k] = SAMPLE[k];
  });
  return out;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  stepper: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12 },
  stepItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepDot: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  content: { gap: 22, paddingTop: 4, paddingBottom: 24 },
  gallery: { gap: 18 },
  galleryItem: { gap: 8 },
  galleryFrame: { borderWidth: 2, borderRadius: 18, padding: 2, alignItems: 'center' },
  galleryMeta: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4 },
  previewWrap: { alignItems: 'center' },
  chips: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  footer: { flexDirection: 'row', gap: 12 },
  footerBtn: { flex: 1 },
});
