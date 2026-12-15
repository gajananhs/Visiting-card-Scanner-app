import { zodResolver } from '@hookform/resolvers/zod';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import {
  AlertTriangle,
  Building,
  Clock,
  ExternalLink,
  Globe,
  Link2,
  Mail,
  MapPin,
  Phone,
  QrCode,
  ScanText,
  Trash2,
  User,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Controller, useForm, useWatch, type Control, type FieldPath } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';
import { z } from 'zod';

import {
  Badge,
  Button,
  Card,
  Chip,
  GroupLabel,
  ListGroup,
  Screen,
  ScreenHeader,
  Text,
  TextField,
  ToggleRow,
  type TextFieldProps,
} from '@/components/ui';
import { goBack } from '@/components/ui/ScreenHeader';
import { eventsRepo } from '@/db';
import { EventQrScanner } from '@/features/events/components/EventQrScanner';
import { dateOnlyIso } from '@/features/events/format';
import { confirmOpenLink, linkHost } from '@/features/events/links';
import {
  findTimes,
  isRegistrationUrl,
  missingFields,
  normalizeUrl,
  parseEventQr,
  type EventScan,
  type EventScanField,
} from '@/features/events/posterParse';
import { keepPoster, scanEventPoster } from '@/features/events/posterScan';
import { DateTimeField } from '@/features/reminders/components/DateTimeField';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { haptics } from '@/lib/haptics';
import { toDate } from '@/lib/dates';
import { deleteFileQuietly } from '@/services/files';
import { actionSheet } from '@/stores/dialogStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';

const optionalTime = z
  .string()
  .trim()
  .refine((v) => !v || Boolean(findTimes(v)), 'Use a time like 10:00 or 6:30 pm');
const optionalUrl = z
  .string()
  .trim()
  .max(2048)
  .refine((v) => !v || Boolean(normalizeUrl(v)), 'Enter a web address (https://…)');

const schema = z
  .object({
    name: z.string().trim().min(1, 'Give the event a name').max(120, 'Keep it under 120 characters'),
    organizer: z.string().trim().max(200),
    location: z.string().max(160),
    address: z.string().trim().max(500),
    city: z.string().trim().max(120),
    exhibition: z.string().max(160),
    category: z.string().trim().max(60),
    description: z.string().max(4000),
    notes: z.string().max(4000),
    startsOn: z.date().nullable(),
    endsOn: z.date().nullable(),
    startTime: optionalTime,
    endTime: optionalTime,
    website: optionalUrl,
    registrationUrl: optionalUrl,
    contactPhone: z.string().trim().max(64),
    contactEmail: z
      .string()
      .trim()
      .max(320)
      .refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Enter a valid email address'),
  })
  .refine((v) => !v.startsOn || !v.endsOn || v.endsOn.getTime() >= v.startsOn.getTime() - 12 * 3600_000, {
    message: 'The end date is before the start date',
    path: ['endsOn'],
  });
type FormValues = z.infer<typeof schema>;

const SUGGESTED_CATEGORIES = ['Trade show', 'Exhibition', 'Conference', 'Meetup', 'Seminar', 'Client visit'];

const FIELD_LABELS: Record<EventScanField, string> = {
  name: 'Event name',
  organizer: 'Organizer',
  startsOn: 'Date',
  endsOn: 'End date',
  startTime: 'Start time',
  endTime: 'End time',
  venue: 'Venue',
  address: 'Address',
  city: 'City',
  website: 'Website',
  registrationUrl: 'Registration link',
  contactPhone: 'Contact phone',
  contactEmail: 'Contact email',
  description: 'Description',
};

/** Scan field → form field. */
const FORM_FIELD: Record<EventScanField, keyof FormValues> = {
  name: 'name',
  organizer: 'organizer',
  startsOn: 'startsOn',
  endsOn: 'endsOn',
  startTime: 'startTime',
  endTime: 'endTime',
  venue: 'location',
  address: 'address',
  city: 'city',
  website: 'website',
  registrationUrl: 'registrationUrl',
  contactPhone: 'contactPhone',
  contactEmail: 'contactEmail',
  description: 'description',
};

interface ScanReview {
  source: 'poster' | 'qr';
  found: EventScanField[];
  missing: EventScanField[];
  notes: string[];
  links: string[];
}

const localDate = (isoDay: string) => {
  const [y, m, d] = isoDay.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};

export default function EditEventScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ id?: string }>();
  const editingId = typeof params.id === 'string' ? params.id : undefined;
  const setSetting = useSettingsStore((s) => s.set);
  const [activate, setActivate] = useState(!editingId);
  const [loaded, setLoaded] = useState(!editingId);
  const [scanning, setScanning] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [review, setReview] = useState<ScanReview | null>(null);
  /** Poster image: the saved one, a new one from a scan (not yet kept), or removed. */
  const [poster, setPoster] = useState<{ uri: string | null; changed: boolean }>({ uri: null, changed: false });

  const {
    control,
    handleSubmit,
    reset,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '',
      organizer: '',
      location: '',
      address: '',
      city: '',
      exhibition: '',
      category: '',
      description: '',
      notes: '',
      startsOn: new Date(),
      endsOn: null,
      startTime: '',
      endTime: '',
      website: '',
      registrationUrl: '',
      contactPhone: '',
      contactEmail: '',
    },
  });

  const category = useWatch({ control, name: 'category' });
  const { data: usedCategories = [] } = useLiveQuery(() => eventsRepo.listEventCategories(), [], ['networking_events']);
  const categories = [...new Set([...usedCategories, ...SUGGESTED_CATEGORIES])].slice(0, 12);

  useEffect(() => {
    if (!editingId) return;
    void eventsRepo.getEvent(editingId).then((e) => {
      if (!e) {
        toast.error('This event no longer exists');
        goBack('/events');
        return;
      }
      reset({
        name: e.name,
        organizer: e.organizer,
        location: e.location,
        address: e.address,
        city: e.city,
        exhibition: e.exhibition,
        category: e.category,
        description: e.description,
        notes: e.notes,
        startsOn: toDate(e.startsOn),
        endsOn: toDate(e.endsOn),
        startTime: e.startTime,
        endTime: e.endTime,
        website: e.website,
        registrationUrl: e.registrationUrl,
        contactPhone: e.contactPhone,
        contactEmail: e.contactEmail,
      });
      setPoster({ uri: e.posterLocalUri, changed: false });
      setLoaded(true);
    });
  }, [editingId, reset]);

  /** Fills the form with what the scan found. Fields it did not find are left as they are. */
  const applyScan = (scan: EventScan, source: ScanReview['source']) => {
    const found: EventScanField[] = [];
    for (const [key, formKey] of Object.entries(FORM_FIELD) as [EventScanField, keyof FormValues][]) {
      const v = scan[key];
      if (!v) continue;
      found.push(key);
      if (formKey === 'startsOn' || formKey === 'endsOn') setValue(formKey, localDate(v), { shouldDirty: true });
      else if (formKey === 'startTime' || formKey === 'endTime') setValue(formKey, v, { shouldDirty: true });
      else setValue(formKey, v, { shouldDirty: true });
    }
    // When a scan finds a date but no end date, the event is a single day.
    if (scan.startsOn && !scan.endsOn) setValue('endsOn', null);
    const current = getValues();
    const missing = missingFields(scan).filter((k) => {
      const v = current[FORM_FIELD[k]];
      return v === '' || v === null;
    });
    setReview({ source, found, missing, notes: scan.notes, links: scan.links });
    return found.length;
  };

  const scanPoster = async (source: 'camera' | 'library') => {
    setScanning(true);
    try {
      const res = await scanEventPoster(source);
      if (!res.ok) {
        if (res.reason !== 'cancelled') toast.error(res.message ?? "Couldn't read the poster.");
        return;
      }
      if (poster.changed && poster.uri) deleteFileQuietly(poster.uri);
      setPoster({ uri: res.imageUri, changed: true });
      const n = applyScan(res.scan, 'poster');
      if (n) {
        haptics.success();
        toast.success(`Read ${n} detail${n === 1 ? '' : 's'} from the poster — please check them`);
      } else {
        toast.info(res.textFound ? 'No event details recognised. Fill them in below.' : 'No text found on the image. Try a sharper, well-lit photo.');
      }
    } finally {
      setScanning(false);
    }
  };

  const onQr = (data: string) => {
    setQrOpen(false);
    const scan = parseEventQr(data);
    const n = applyScan(scan, 'qr');
    if (n) toast.success(scan.links.length && n === 1 ? 'Link found — review it below before opening' : 'Event details read from the QR code');
    else toast.info('This QR code has no event details or link.');
  };

  const openScanMenu = async () => {
    const choice = await actionSheet({
      title: 'Scan event poster or QR',
      message: 'Read on your device. You can review and edit everything before saving.',
      options: [
        { label: 'Take photo of poster', value: 'camera' },
        { label: 'Choose poster from gallery', value: 'library' },
        { label: 'Scan event QR code', value: 'qr' },
      ],
    });
    if (choice === 'camera' || choice === 'library') await scanPoster(choice);
    if (choice === 'qr') setQrOpen(true);
  };

  const removePoster = () => {
    if (poster.changed && poster.uri) deleteFileQuietly(poster.uri);
    setPoster({ uri: null, changed: true });
  };

  const onSubmit = handleSubmit(async (v) => {
    let posterLocalUri: string | null | undefined;
    if (poster.changed) {
      try {
        posterLocalUri = poster.uri ? await keepPoster(poster.uri) : null;
      } catch {
        toast.error("Couldn't keep the poster image. The event is saved without it.");
        posterLocalUri = null;
      }
    }
    const input = {
      name: v.name,
      organizer: v.organizer,
      location: v.location,
      address: v.address,
      city: v.city,
      exhibition: v.exhibition,
      category: v.category,
      description: v.description,
      notes: v.notes,
      startsOn: dateOnlyIso(v.startsOn),
      endsOn: dateOnlyIso(v.endsOn),
      startTime: v.startTime ? (findTimes(v.startTime)?.start ?? '') : '',
      endTime: v.endTime ? (findTimes(v.endTime)?.start ?? '') : '',
      website: v.website ? (normalizeUrl(v.website) ?? '') : '',
      registrationUrl: v.registrationUrl ? (normalizeUrl(v.registrationUrl) ?? '') : '',
      contactPhone: v.contactPhone,
      contactEmail: v.contactEmail,
      posterLocalUri,
    };
    try {
      if (editingId) {
        const before = poster.changed ? await eventsRepo.getEvent(editingId) : null;
        await eventsRepo.updateEvent(editingId, input);
        if (before?.posterLocalUri && before.posterLocalUri !== posterLocalUri) deleteFileQuietly(before.posterLocalUri);
        toast.success('Event updated');
        goBack('/events');
      } else {
        const id = await eventsRepo.createEvent(input);
        if (activate) setSetting('activeEventId', id);
        haptics.success();
        toast.success(activate ? 'Event created — event mode is on' : 'Event created');
        router.replace({ pathname: '/events/[id]', params: { id } });
      }
    } catch (e) {
      if (posterLocalUri) deleteFileQuietly(posterLocalUri);
      toast.error(e instanceof Error ? e.message : 'Could not save the event');
    }
  });

  const missing = (k: EventScanField) => (review?.missing.includes(k) ? <Badge label="Not found" tone="warning" /> : null);
  const applyRegistrationLink = (url: string) => {
    setValue('registrationUrl', url, { shouldDirty: true, shouldValidate: true });
    setReview((r) => (r ? { ...r, missing: r.missing.filter((m) => m !== 'registrationUrl') } : r));
  };

  return (
    <Screen
      keyboard
      edges={[]}
      header={<ScreenHeader title={editingId ? 'Edit event' : 'New event'} back="close" />}
      footer={
        <Button
          label={editingId ? 'Save changes' : 'Create event'}
          onPress={() => void onSubmit()}
          loading={isSubmitting}
          disabled={!loaded || scanning}
          fullWidth
          size="lg"
        />
      }
    >
      <View style={styles.form}>
        <Card style={[styles.scanCard, { backgroundColor: theme.colors.accentSoft }]}>
          <View style={styles.scanRow}>
            <ScanText size={22} color={theme.colors.accent} />
            <View style={styles.flex}>
              <Text variant="bodyStrong">Scan Event Poster / QR</Text>
              <Text variant="footnote" color="textSecondary">
                Fill this form from a poster photo or the event&apos;s QR code. Read on your device — nothing is uploaded or opened.
              </Text>
            </View>
          </View>
          <View style={styles.scanButtons}>
            <Button
              label={scanning ? 'Reading…' : 'Scan poster'}
              icon={ScanText}
              size="sm"
              loading={scanning}
              onPress={() => void openScanMenu()}
              testID="scan-event-poster"
            />
            <Button label="Scan QR" icon={QrCode} size="sm" variant="secondary" onPress={() => setQrOpen(true)} disabled={scanning} testID="scan-event-qr" />
          </View>
        </Card>

        {review ? (
          <Card style={[styles.review, { borderColor: theme.colors.warning }]} testID="scan-review">
            <View style={styles.scanRow}>
              <AlertTriangle size={18} color={theme.colors.warning} />
              <Text variant="bodyStrong" style={styles.flex}>
                Check the details read from the {review.source === 'qr' ? 'QR code' : 'poster'}
              </Text>
            </View>
            <Text variant="footnote" color="textSecondary">
              {review.found.length
                ? `Filled: ${review.found.map((k) => FIELD_LABELS[k]).join(', ')}.`
                : 'Nothing could be filled in automatically.'}{' '}
              Fields marked “Not found” were not on the {review.source === 'qr' ? 'code' : 'poster'} — add them if you know them.
            </Text>
            {review.missing.length ? (
              <Text variant="footnote" weight="semibold" color="warning">
                Missing: {review.missing.map((k) => FIELD_LABELS[k]).join(', ')}
              </Text>
            ) : null}
            {review.notes.map((n) => (
              <Text key={n} variant="footnote" color="warning">
                {n}
              </Text>
            ))}
            {review.links.length ? (
              <View style={styles.links}>
                <GroupLabel title="Links found" />
                {review.links.map((url) => (
                  <View key={url} style={styles.linkRow}>
                    <Link2 size={16} color={theme.colors.textSecondary} />
                    <View style={styles.flex}>
                      <Text variant="callout" weight="semibold" numberOfLines={1}>
                        {linkHost(url)}
                      </Text>
                      <Text variant="caption" color="textSecondary" numberOfLines={2} selectable>
                        {url}
                      </Text>
                    </View>
                    <View style={styles.linkActions}>
                      {getValues('registrationUrl') !== url ? (
                        <Chip label={isRegistrationUrl(url) ? 'Use for registration' : 'Use as registration'} onPress={() => applyRegistrationLink(url)} />
                      ) : null}
                      <Chip label="Preview" icon={ExternalLink} onPress={() => void confirmOpenLink(url)} />
                    </View>
                  </View>
                ))}
              </View>
            ) : null}
          </Card>
        ) : null}

        {poster.uri ? (
          <View style={styles.posterRow}>
            <Image source={{ uri: poster.uri }} style={[styles.poster, { borderRadius: theme.radii.md }]} contentFit="cover" accessibilityLabel="Event poster" />
            <View style={styles.flex}>
              <Text variant="callout" weight="semibold">
                Event poster
              </Text>
              <Text variant="footnote" color="textSecondary">
                Saved with the event{poster.changed ? ' when you save' : ''}.
              </Text>
            </View>
            <Button label="Remove" icon={Trash2} size="sm" variant="ghost" onPress={removePoster} />
          </View>
        ) : null}

        <Controller
          control={control}
          name="name"
          render={({ field }) => (
            <TextField
              label="Event name"
              labelAccessory={missing('name')}
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              placeholder="e.g. Bengaluru Tech Summit 2026"
              autoFocus={!editingId && !review}
              autoCapitalize="words"
              error={errors.name?.message}
            />
          )}
        />
        <Field control={control} name="organizer" label="Organizer" icon={User} placeholder="Who runs the event" autoCapitalize="words" />
        <View>
          <GroupLabel title="Category" />
          <View style={styles.chips}>
            {categories.map((c) => (
              <Chip
                key={c}
                label={c}
                selected={category.toLowerCase() === c.toLowerCase()}
                onPress={() => setValue('category', category.toLowerCase() === c.toLowerCase() ? '' : c)}
              />
            ))}
          </View>
          <Controller
            control={control}
            name="category"
            render={({ field }) => (
              <TextField value={field.value} onChangeText={field.onChange} placeholder="Or type your own" autoCapitalize="sentences" />
            )}
          />
        </View>

        <View style={styles.dates}>
          <Controller
            control={control}
            name="startsOn"
            render={({ field }) => (
              <View>
                <DateTimeField label="Starts" mode="date" value={field.value} onChange={field.onChange} clearable />
                {review?.missing.includes('startsOn') ? <Badge label="Date not found" tone="warning" /> : null}
              </View>
            )}
          />
          <Controller
            control={control}
            name="endsOn"
            render={({ field }) => (
              <View>
                <DateTimeField label="Ends" mode="date" value={field.value} onChange={field.onChange} clearable placeholder="Same day" />
                {errors.endsOn?.message ? (
                  <Text variant="caption" color="danger" style={styles.error}>
                    {errors.endsOn.message}
                  </Text>
                ) : null}
              </View>
            )}
          />
          <View style={styles.row}>
            <View style={styles.flex}>
              <Field control={control} name="startTime" label="Start time" icon={Clock} placeholder="e.g. 10:00 am" accessory={missing('startTime')} error={errors.startTime?.message} />
            </View>
            <View style={styles.flex}>
              <Field control={control} name="endTime" label="End time" icon={Clock} placeholder="e.g. 6:00 pm" error={errors.endTime?.message} />
            </View>
          </View>
        </View>

        <Field control={control} name="location" label="Venue" icon={MapPin} placeholder="Venue name" autoCapitalize="words" accessory={missing('venue')} />
        <Field control={control} name="address" label="Address" placeholder="Street, area, PIN" autoCapitalize="words" multiline />
        <Field control={control} name="city" label="City" placeholder="City" autoCapitalize="words" accessory={missing('city')} />
        <Field control={control} name="exhibition" label="Exhibition or conference" icon={Building} placeholder="e.g. IMTEX 2026, Hall 3" autoCapitalize="words" />

        <Field
          control={control}
          name="registrationUrl"
          label="Registration link"
          icon={Link2}
          placeholder="https://…"
          keyboardType="url"
          autoCapitalize="none"
          autoCorrect={false}
          accessory={missing('registrationUrl')}
          error={errors.registrationUrl?.message}
        />
        <Field control={control} name="website" label="Website" icon={Globe} placeholder="https://…" keyboardType="url" autoCapitalize="none" autoCorrect={false} error={errors.website?.message} />
        <Field control={control} name="contactPhone" label="Contact phone" icon={Phone} placeholder="+91…" keyboardType="phone-pad" />
        <Field control={control} name="contactEmail" label="Contact email" icon={Mail} placeholder="name@example.com" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} error={errors.contactEmail?.message} />

        <Field control={control} name="description" label="Description" placeholder="What the event is about" multiline />
        <Field control={control} name="notes" label="Personal notes" placeholder="Booth number, goals, who to meet…" multiline />
        {!editingId ? (
          <ListGroup>
            <ToggleRow
              title="Turn on event mode"
              subtitle="Cards you scan next are added to this event automatically"
              value={activate}
              onValueChange={setActivate}
            />
          </ListGroup>
        ) : null}
      </View>
      <EventQrScanner visible={qrOpen} onClose={() => setQrOpen(false)} onScanned={onQr} />
    </Screen>
  );
}

type TextKey = Exclude<FieldPath<FormValues>, 'startsOn' | 'endsOn'>;

function Field({
  control,
  name,
  accessory,
  ...rest
}: { control: Control<FormValues>; name: TextKey; accessory?: React.ReactNode } & Omit<TextFieldProps, 'value' | 'onChangeText'>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <TextField {...rest} labelAccessory={accessory} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} />
      )}
    />
  );
}

const styles = StyleSheet.create({
  form: { gap: 20, paddingTop: 8 },
  dates: { gap: 16 },
  row: { flexDirection: 'row', gap: 12 },
  flex: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  error: { marginTop: 6, paddingHorizontal: 2 },
  scanCard: { gap: 12 },
  scanRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  scanButtons: { flexDirection: 'row', gap: 10 },
  review: { gap: 8, borderWidth: 1 },
  links: { gap: 8, marginTop: 4 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  linkActions: { gap: 6, alignItems: 'flex-end' },
  posterRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  poster: { width: 64, height: 88 },
});
