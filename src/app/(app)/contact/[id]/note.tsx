import { router, useLocalSearchParams } from 'expo-router';
import { CalendarDays, Mic, Pause, Play, Square, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { Button, Card, Chip, GroupLabel, Screen, ScreenHeader, ScalePressable, SegmentedControl, Text, TextField } from '@/components/ui';
import { eventsRepo, notesRepo } from '@/db';
import { MODAL_EDGES, useContact } from '@/features/contacts/hooks';
import { VoiceNotePlayer, formatDuration } from '@/features/notes/VoiceNotePlayer';
import { MAX_VOICE_NOTE_MS, useVoiceRecorder } from '@/features/notes/useVoiceRecorder';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { haptics } from '@/lib/haptics';
import { uuid } from '@/lib/ids';
import { displayName } from '@/lib/strings';
import { deleteFileQuietly, persistFile } from '@/services/files';
import { confirm } from '@/stores/dialogStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';

type Mode = 'text' | 'meeting' | 'voice';

const PLACEHOLDERS: Record<Exclude<Mode, 'voice'>, string> = {
  text: 'What should you remember about them?',
  meeting: 'Agenda, what was discussed, next steps…',
};

export default function NoteComposerScreen() {
  const theme = useTheme();
  const { id, kind, eventId: eventParam } = useLocalSearchParams<{ id: string; kind?: string; eventId?: string }>();
  const { data: contact } = useContact(id);
  const aiEnabled = useSettingsStore((s) => s.aiEnabled);
  const activeEventId = useSettingsStore((s) => s.activeEventId);
  const { data: contactEvents = [] } = useLiveQuery(
    () => eventsRepo.eventsForContact(id),
    [id],
    ['event_contacts', 'networking_events'],
  );
  // Link to the event the note was opened from, else the active event if this contact is in it.
  const [chosenEvent, setChosenEvent] = useState<string | null | undefined>(undefined);
  const defaultEvent =
    (typeof eventParam === 'string' && contactEvents.some((e) => e.id === eventParam) ? eventParam : null) ??
    (activeEventId && contactEvents.some((e) => e.id === activeEventId) ? activeEventId : null);
  const eventId = chosenEvent === undefined ? defaultEvent : chosenEvent;
  const [mode, setMode] = useState<Mode>(kind === 'voice' || kind === 'meeting' ? kind : 'text');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const voice = useVoiceRecorder();

  const busyRecording = voice.phase === 'recording' || voice.phase === 'paused';
  const paused = voice.phase === 'paused';
  const hasUnsaved = body.trim().length > 0 || voice.phase !== 'idle';

  const close = async () => {
    if (hasUnsaved) {
      const discard = await confirm({ title: 'Discard this note?', confirmLabel: 'Discard', destructive: true });
      if (!discard) return;
    }
    const clip = busyRecording ? await voice.stop().catch(() => null) : voice.clip;
    if (clip) deleteFileQuietly(clip.uri);
    router.back();
  };

  const togglePause = () => {
    haptics.tap();
    if (paused) voice.resume();
    else voice.pause();
  };

  const toggleRecording = async () => {
    if (busyRecording) {
      haptics.tap();
      await voice.stop();
      return;
    }
    const res = await voice.start().catch(() => 'error' as const);
    if (res === 'denied') toast.error('Microphone access is off. Enable it in Settings to record voice notes.');
    else if (res === 'error') toast.error('Could not start recording');
    else haptics.press();
  };

  const discardClip = () => {
    if (voice.clip) deleteFileQuietly(voice.clip.uri);
    voice.reset();
  };

  const save = async () => {
    setSaving(true);
    try {
      if (mode === 'voice') {
        let clip = voice.clip;
        if (busyRecording) clip = await voice.stop();
        if (!clip) {
          toast.error('Record something first');
          return;
        }
        const audioLocalUri = await persistFile(clip.uri, 'audio', `voice-${uuid()}`, 'm4a');
        deleteFileQuietly(clip.uri);
        await notesRepo.addNote({
          contactId: id,
          kind: 'voice',
          body: body.trim(),
          audioLocalUri,
          durationMs: Math.round(clip.durationMs),
          eventId,
        });
      } else {
        if (!body.trim()) {
          toast.error('Write a note first');
          return;
        }
        await notesRepo.addNote({ contactId: id, kind: mode, body, eventId });
      }
      haptics.success();
      router.back();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save the note');
    } finally {
      setSaving(false);
    }
  };

  const canSave = mode === 'voice' ? voice.phase !== 'idle' : body.trim().length > 0;

  return (
    <Screen
      edges={MODAL_EDGES}
      keyboard
      header={
        <ScreenHeader
          title={mode === 'voice' ? 'Voice note' : mode === 'meeting' ? 'Meeting notes' : 'Note'}
          subtitle={contact ? displayName(contact) : undefined}
          back="close"
          onBack={close}
        />
      }
      footer={<Button label="Save" onPress={save} loading={saving} disabled={!canSave} fullWidth size="lg" />}
    >
      <SegmentedControl<Mode>
        options={[
          { label: 'Note', value: 'text' },
          { label: 'Meeting', value: 'meeting' },
          { label: 'Voice', value: 'voice' },
        ]}
        value={mode}
        onChange={(m) => {
          if (busyRecording) return;
          setMode(m);
        }}
        style={styles.segment}
      />

      {contactEvents.length ? (
        <View style={styles.eventPicker}>
          <GroupLabel title="Taken at" style={styles.noMargin} />
          <View style={styles.chips}>
            <Chip label="No event" size="sm" selected={!eventId} onPress={() => setChosenEvent(null)} />
            {contactEvents.slice(0, 6).map((e) => (
              <Chip
                key={e.id}
                label={e.name}
                icon={CalendarDays}
                size="sm"
                selected={eventId === e.id}
                onPress={() => setChosenEvent(e.id)}
              />
            ))}
          </View>
        </View>
      ) : null}

      {mode === 'voice' ? (
        <Animated.View entering={FadeIn.duration(180)} style={styles.voice}>
          <Card style={styles.recorderCard}>
            <Text variant="display" tabular align="center" accessibilityLiveRegion="polite">
              {formatDuration(voice.durationMs)}
            </Text>
            <Text variant="footnote" color="textTertiary" align="center">
              {paused
                ? 'Paused · resume or stop'
                : busyRecording
                ? 'Recording… pause or stop'
                : voice.phase === 'recorded'
                  ? 'Recorded. Listen back, then save.'
                  : `Tap to record · up to ${MAX_VOICE_NOTE_MS / 60000} minutes`}
            </Text>

            <View style={styles.levels} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {voice.levels.map((l, i) => (
                <View
                  key={i}
                  style={[
                    styles.bar,
                    {
                      height: 4 + l * 40,
                      backgroundColor: busyRecording ? theme.colors.accent : theme.colors.borderStrong,
                    },
                  ]}
                />
              ))}
            </View>

            {voice.phase === 'recorded' && voice.clip ? (
              <View style={styles.playback}>
                <View style={styles.flex}>
                  <VoiceNotePlayer uri={voice.clip.uri} durationMs={voice.clip.durationMs} />
                </View>
                <ScalePressable
                  onPress={discardClip}
                  accessibilityRole="button"
                  accessibilityLabel="Delete recording and start again"
                  style={[styles.trash, { backgroundColor: theme.colors.dangerSoft }]}
                >
                  <Trash2 size={18} color={theme.colors.danger} />
                </ScalePressable>
              </View>
            ) : (
              <View style={styles.controls}>
                {busyRecording ? (
                  <ScalePressable
                    onPress={togglePause}
                    haptic={false}
                    accessibilityRole="button"
                    accessibilityLabel={paused ? 'Resume recording' : 'Pause recording'}
                    style={[styles.smallButton, { backgroundColor: theme.colors.surfaceMuted }]}
                  >
                    {paused ? <Play size={22} color={theme.colors.text} /> : <Pause size={22} color={theme.colors.text} />}
                  </ScalePressable>
                ) : null}
                <ScalePressable
                  onPress={toggleRecording}
                  haptic={false}
                  scaleTo={0.92}
                  accessibilityRole="button"
                  accessibilityLabel={busyRecording ? 'Stop recording' : 'Start recording'}
                  style={[
                    styles.recordButton,
                    { backgroundColor: busyRecording ? theme.colors.danger : theme.colors.accent },
                    theme.shadows.md,
                  ]}
                >
                  {busyRecording ? (
                    <Square size={26} color="#fff" fill="#fff" />
                  ) : (
                    <Mic size={30} color={theme.colors.onAccent} strokeWidth={2.2} />
                  )}
                </ScalePressable>
                {busyRecording ? <View style={styles.smallButton} /> : null}
              </View>
            )}
          </Card>

          <TextField
            label="Caption"
            value={body}
            onChangeText={setBody}
            placeholder="Optional — what is this about?"
            autoCapitalize="sentences"
          />
          {!aiEnabled ? (
            <Text variant="caption" color="textTertiary">
              Voice notes stay on your device and sync to your account. Automatic transcription requires the optional AI
              service — see docs/AI.md.
            </Text>
          ) : null}
        </Animated.View>
      ) : (
        <Animated.View entering={FadeIn.duration(180)}>
          <TextField
            value={body}
            onChangeText={setBody}
            placeholder={PLACEHOLDERS[mode]}
            multiline
            autoFocus
            autoCapitalize="sentences"
            containerStyle={styles.textArea}
            accessibilityLabel="Note text"
          />
        </Animated.View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  segment: { marginBottom: 20 },
  voice: { gap: 16 },
  recorderCard: { alignItems: 'center', gap: 6, paddingVertical: 28 },
  levels: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, height: 52, marginVertical: 16 },
  bar: { width: 4, borderRadius: 2 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 22 },
  smallButton: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  eventPicker: { gap: 8, marginBottom: 18 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  noMargin: { marginTop: 0, marginBottom: 0 },
  recordButton: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center' },
  playback: { flexDirection: 'row', alignItems: 'center', gap: 12, alignSelf: 'stretch' },
  trash: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  textArea: { minHeight: 220 },
});
