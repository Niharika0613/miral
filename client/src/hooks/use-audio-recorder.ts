// client/src/hooks/use-audio-recorder.ts
import { useState, useRef, useEffect, useCallback } from 'react';

export interface AudioDeviceOption {
  deviceId: string;
  label: string;
}

export interface RecordedAudioResult {
  blob: Blob;
  mimeType: string;
  extension: string;
}

const getSupportedAudioMimeType = (): string => {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
    'audio/aac',
    'audio/wav',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // Ignore and probe next
    }
  }
  return '';
};

const mimeToExtension = (mime: string): string => {
  const m = (mime || '').toLowerCase();
  if (m.includes('mp4') || m.includes('m4a') || m.includes('aac')) return 'mp4';
  if (m.includes('ogg')) return 'ogg';
  if (m.includes('wav')) return 'wav';
  return 'webm';
};

export function useAudioRecorder() {
  const [isRecording, setIsRecording] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [peakMicLevel, setPeakMicLevel] = useState(0);
  const [audioDevices, setAudioDevices] = useState<AudioDeviceOption[]>([]);
  const [selectedMicId, setSelectedMicId] = useState<string>(() => {
    try {
      return localStorage.getItem('vanidarpan_selected_mic') || '';
    } catch {
      return '';
    }
  });
  const [micError, setMicError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const mimeTypeRef = useRef<string>('audio/webm');
  const audioCtxRef = useRef<AudioContext | null>(null);
  const meterTimerRef = useRef<number | null>(null);

  // Tracks isolated vocalized hesitation bursts (like "umm" / "uhh" stripped by Chrome STT)
  const acousticHesitationsRef = useRef<number>(0);
  const onAcousticHesitationRef = useRef<(() => void) | null>(null);

  const refreshAudioDevices = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputs = devices
        .filter((d) => d.kind === 'audioinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Microphone ${idx + 1}`,
        }));
      setAudioDevices(inputs);
    } catch {
      // Permission might not be granted yet
    }
  }, []);

  useEffect(() => {
    refreshAudioDevices();
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.addEventListener) {
      navigator.mediaDevices.addEventListener('devicechange', refreshAudioDevices);
      return () => navigator.mediaDevices.removeEventListener('devicechange', refreshAudioDevices);
    }
  }, [refreshAudioDevices]);

  const updateSelectedMicId = useCallback((deviceId: string) => {
    setSelectedMicId(deviceId);
    try {
      localStorage.setItem('vanidarpan_selected_mic', deviceId);
    } catch {}
  }, []);

  const stopMeter = useCallback(() => {
    if (meterTimerRef.current !== null) {
      window.clearInterval(meterTimerRef.current);
      meterTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      try {
        audioCtxRef.current.close();
      } catch {}
      audioCtxRef.current = null;
    }
    setMicLevel(0);
  }, []);

  const startRecording = async (onAcousticHesitation?: () => void, overrideDeviceId?: string) => {
    setMicError(null);
    setPeakMicLevel(0);
    onAcousticHesitationRef.current = onAcousticHesitation || null;
    acousticHesitationsRef.current = 0;

    const preferredId = overrideDeviceId ?? selectedMicId;
    const baseConstraints: MediaTrackConstraints = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
    };

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: preferredId ? { ...baseConstraints, deviceId: { exact: preferredId } } : baseConstraints,
      });
    } catch {
      // Fallback cleanly if exact deviceId or advanced track constraints were rejected
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (err: any) {
        const msg = err?.name === 'NotAllowedError'
          ? 'Microphone permission blocked. Allow mic access in browser settings.'
          : 'Could not access microphone. Check headset or system mic input.';
        setMicError(msg);
        throw err;
      }
    }

    activeStreamRef.current = stream;
    refreshAudioDevices();

    const supportedMime = getSupportedAudioMimeType();
    mimeTypeRef.current = supportedMime || 'audio/webm';

    const options: MediaRecorderOptions = {};
    if (supportedMime) {
      options.mimeType = supportedMime;
    }

    const mediaRecorder = new MediaRecorder(stream, options);
    mediaRecorderRef.current = mediaRecorder;
    chunksRef.current = [];

    mediaRecorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        chunksRef.current.push(event.data);
      }
    };

    // Live Web Audio RMS meter & isolated voiced hesitation tracker
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        if (ctx.state === 'suspended') {
          try {
            await ctx.resume();
          } catch {}
        }
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);

        const dataArr = new Uint8Array(analyser.frequencyBinCount);
        let noiseFloor = 0.012;
        let calibrationSamples = 0;
        let inVoicedBurst = false;
        let burstStart = 0;
        let lastGapDuration = 0;
        let silenceStart = Date.now();

        meterTimerRef.current = window.setInterval(() => {
          analyser.getByteTimeDomainData(dataArr);
          let sumSq = 0;
          for (let i = 0; i < dataArr.length; i++) {
            const norm = (dataArr[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / dataArr.length);
          const scaledLevel = Math.min(100, Math.round(rms * 420));
          setMicLevel(scaledLevel);
          setPeakMicLevel((prev) => (scaledLevel > prev ? scaledLevel : prev));

          const now = Date.now();
          if (calibrationSamples < 10) {
            noiseFloor = Math.max(0.008, (noiseFloor * calibrationSamples + rms) / (calibrationSamples + 1));
            calibrationSamples++;
            return;
          }

          const threshold = Math.max(0.028, noiseFloor * 2.6);
          if (rms > threshold) {
            if (!inVoicedBurst) {
              lastGapDuration = now - silenceStart;
              inVoicedBurst = true;
              burstStart = now;
            }
          } else if (inVoicedBurst) {
            const burstDur = now - burstStart;
            inVoicedBurst = false;
            silenceStart = now;
            if (lastGapDuration >= 220 && burstDur >= 240 && burstDur <= 950) {
              if (onAcousticHesitationRef.current) {
                onAcousticHesitationRef.current();
              }
            }
          }
        }, 80);
      }
    } catch {
      // Optional meter
    }

    mediaRecorder.start(500);
    setIsRecording(true);
  };

  const stopRecordingWithMeta = (): Promise<RecordedAudioResult> => {
    stopMeter();
    return new Promise((resolve) => {
      const mediaRecorder = mediaRecorderRef.current;
      const fallbackMime = mimeTypeRef.current || 'audio/webm';

      if (!mediaRecorder || mediaRecorder.state === 'inactive') {
        const blob = new Blob(chunksRef.current, { type: fallbackMime });
        try {
          activeStreamRef.current?.getTracks().forEach((t) => t.stop());
        } catch {}
        activeStreamRef.current = null;
        setIsRecording(false);
        resolve({ blob, mimeType: fallbackMime, extension: mimeToExtension(fallbackMime) });
        return;
      }

      let resolved = false;
      const finalize = () => {
        if (resolved) return;
        resolved = true;
        const recordedType = mediaRecorder.mimeType || mimeTypeRef.current || 'audio/webm';
        const audioBlob = new Blob(chunksRef.current, { type: recordedType });
        try {
          mediaRecorder.stream.getTracks().forEach((track) => track.stop());
          activeStreamRef.current?.getTracks().forEach((t) => t.stop());
        } catch {}
        activeStreamRef.current = null;
        setIsRecording(false);
        resolve({
          blob: audioBlob,
          mimeType: recordedType,
          extension: mimeToExtension(recordedType),
        });
      };

      mediaRecorder.onstop = () => {
        // Give final chunk callback a tick to settle
        setTimeout(finalize, 50);
      };

      try {
        // Flush any buffered trailing audio before stopping
        if (typeof mediaRecorder.requestData === 'function') {
          try {
            mediaRecorder.requestData();
          } catch {}
        }
        mediaRecorder.stop();
        setTimeout(finalize, 900);
      } catch {
        finalize();
      }
    });
  };

  const stopRecording = async (): Promise<Blob> => {
    const res = await stopRecordingWithMeta();
    return res.blob;
  };

  return {
    isRecording,
    micLevel,
    peakMicLevel,
    micError,
    audioDevices,
    selectedMicId,
    setSelectedMicId: updateSelectedMicId,
    startRecording,
    stopRecording,
    stopRecordingWithMeta,
  };
}
