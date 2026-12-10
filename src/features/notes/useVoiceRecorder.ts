import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';

/** Voice notes are capped so a forgotten recording can't fill the device. */
export const MAX_VOICE_NOTE_MS = 10 * 60 * 1000;
const LEVEL_BARS = 36;

export type RecorderPhase = 'idle' | 'recording' | 'paused' | 'recorded';

export interface RecordedClip {
  uri: string;
  durationMs: number;
}

/** Maps metering (dBFS, about -60…0) to 0…1. */
export function levelFromMetering(db: number | undefined): number {
  if (db === undefined || !Number.isFinite(db)) return 0.08;
  const clamped = Math.max(-60, Math.min(0, db));
  return 0.08 + ((clamped + 60) / 60) * 0.92;
}

/**
 * Wraps expo-audio's recorder: permission, audio-session mode, live duration
 * and level history for a simple waveform, plus a hard length cap.
 */
export function useVoiceRecorder() {
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true });
  const state = useAudioRecorderState(recorder, 100);
  const [phase, setPhase] = useState<RecorderPhase>('idle');
  const [clip, setClip] = useState<RecordedClip | null>(null);
  const [levels, setLevels] = useState<number[]>(() => Array(LEVEL_BARS).fill(0.08));
  const durationRef = useRef(0);
  const phaseRef = useRef<RecorderPhase>('idle');
  const [pausedMs, setPausedMs] = useState(0);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const start = useCallback(async (): Promise<'started' | 'denied'> => {
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) return 'denied';
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    durationRef.current = 0;
    phaseRef.current = 'recording';
    setPausedMs(0);
    setClip(null);
    setLevels(Array(LEVEL_BARS).fill(0.08));
    setPhase('recording');
    return 'started';
  }, [recorder]);

  /** Pauses without ending the clip; resume() continues the same file. */
  const pause = useCallback(() => {
    if (phaseRef.current !== 'recording') return;
    durationRef.current = Math.max(durationRef.current, recorder.getStatus().durationMillis);
    recorder.pause();
    phaseRef.current = 'paused';
    setPausedMs(durationRef.current);
    setPhase('paused');
  }, [recorder]);

  const resume = useCallback(() => {
    if (phaseRef.current !== 'paused') return;
    recorder.record();
    phaseRef.current = 'recording';
    setPhase('recording');
  }, [recorder]);

  const stop = useCallback(async (): Promise<RecordedClip | null> => {
    const durationMs = Math.max(durationRef.current, recorder.currentTime * 1000);
    await recorder.stop();
    // Route playback back through the loudspeaker on iOS.
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    const uri = recorder.uri;
    if (!uri) {
      setPhase('idle');
      return null;
    }
    const recorded = { uri, durationMs };
    setClip(recorded);
    setPhase('recorded');
    return recorded;
  }, [recorder]);

  const reset = useCallback(() => {
    setClip(null);
    setPhase('idle');
    setLevels(Array(LEVEL_BARS).fill(0.08));
  }, []);

  // While recording, sample the level for the waveform and enforce the length cap.
  useEffect(() => {
    if (phase !== 'recording') return;
    const timer = setInterval(() => {
      const status = recorder.getStatus();
      if (!status.isRecording) return;
      durationRef.current = status.durationMillis;
      setLevels((prev) => [...prev.slice(1), levelFromMetering(status.metering)]);
      if (status.durationMillis >= MAX_VOICE_NOTE_MS) {
        clearInterval(timer);
        void stop();
      }
    }, 100);
    return () => clearInterval(timer);
  }, [phase, recorder, stop]);

  // Never leave the microphone running after the screen closes. (Releasing the
  // native recorder also stops it; this is a belt-and-braces guard.)
  useEffect(
    () => () => {
      try {
        if (recorder.isRecording || phaseRef.current === 'paused') void recorder.stop().catch(() => {});
      } catch {
        // Recorder already released.
      }
      void setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    },
    [recorder],
  );

  const live = phase === 'recording' || phase === 'paused';
  return {
    phase,
    clip,
    levels,
    durationMs: live ? Math.max(state.durationMillis, pausedMs) : (clip?.durationMs ?? 0),
    start,
    pause,
    resume,
    stop,
    reset,
  };
}
