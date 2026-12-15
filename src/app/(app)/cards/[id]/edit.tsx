import { zodResolver } from '@hookform/resolvers/zod';
import { router, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { Link2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import {
  Button,
  Chip,
  EmptyState,
  Screen,
  ScreenHeader,
  SegmentedControl,
  Skeleton,
  TextField,
} from '@/components/ui';
import { cardsRepo } from '@/db';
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
import { CARD_KINDS } from '@/features/cards/model';
import { haptics } from '@/lib/haptics';
import { deleteFileQuietly } from '@/services/files';
import { confirm } from '@/stores/dialogStore';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';
import type { DigitalCard } from '@/types/models';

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
              photoUri={values ? (values.photoLocalUri ?? card.photoUrl) : card.photoUrl}
              logoUri={values ? (values.logoLocalUri ?? card.logoUrl) : card.logoUrl}
              onPick={(k) => void pick(k)}
              onRemove={(k) => setValue(k === 'photo' ? 'photoLocalUri' : 'logoLocalUri', null, { shouldDirty: true })}
            />

            <CardFieldGroups control={control} />

            <CardLinksSection control={control} />
          </>
        ) : (
          <>
            <CardDesignSection control={control} preview={preview} />
          </>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sticky: { paddingBottom: 12, gap: 14 },
  previewWrap: { alignItems: 'center', paddingTop: 4 },
  content: { gap: 26, paddingTop: 12 },
  chips: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
});
