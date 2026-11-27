// client/src/hooks/use-audio-recorder.ts
import { useState, useRef } from 'react';

const getSupportedAudioMimeType = (): string => {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/aac',
    'audio/ogg;codecs=opus',
    'audio/wav'
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // Ignore and test next
    }
  }
  return '';
};

export function useAudioRecorder() {
  const [isRecording, setIsRecording] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const mimeTypeRef = useRef<string>('audio/webm');
  const audioCtxRef = useRef<AudioContext | null>(null);
  const meterTimerRef = useRef<number | null>(null);

  // Tracks isolated vocalized hesitation bursts (like "umm" / "uhh" stripped by Chrome STT)
  const acousticHesitationsRef = useRef<number>(0);
  const onAcousticHesitationRef = useRef<(() => void) | null>(null);

  const stopMeter = () => {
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
  };

  const startRecording = async (onAcousticHesitation?: () => void) => {
    try {
      onAcousticHesitationRef.current = onAcousticHesitation || null;
      acousticHesitationsRef.current = 0;

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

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
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 512;
          source.connect(analyser);

          const dataArr = new Uint8Array(analyser.frequencyBinCount);
          let noiseFloor = 0.015;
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
            setMicLevel(Math.min(100, Math.round(rms * 350)));

            const now = Date.now();
            if (calibrationSamples < 10) {
              noiseFloor = Math.max(0.01, (noiseFloor * calibrationSamples + rms) / (calibrationSamples + 1));
              calibrationSamples++;
              return;
            }

            const threshold = Math.max(0.032, noiseFloor * 2.8);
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
              // Isolated short vocal sound preceded by a pause (>= 220ms), lasting 240ms..950ms
              if (lastGapDuration >= 220 && burstDur >= 240 && burstDur <= 950) {
                if (onAcousticHesitationRef.current) {
                  onAcousticHesitationRef.current();
                }
              }
            }
          }, 80);
        }
      } catch {
        // Audio metering optional
      }

      mediaRecorder.start(1000);
      setIsRecording(true);
    } catch (error) {
      console.error('Error starting audio recording:', error);
      throw error;
    }
  };

  const stopRecording = (): Promise<Blob> => {
    stopMeter();
    return new Promise((resolve) => {
      const mediaRecorder = mediaRecorderRef.current;
      if (!mediaRecorder || mediaRecorder.state === 'inactive') {
        const fallbackBlob = new Blob(chunksRef.current, { type: mimeTypeRef.current || 'audio/webm' });
        setIsRecording(false);
        resolve(fallbackBlob);
        return;
      }

      mediaRecorder.onstop = () => {
        const recordedType = mediaRecorder.mimeType || mimeTypeRef.current || 'audio/webm';
        const audioBlob = new Blob(chunksRef.current, { type: recordedType });
        try {
          mediaRecorder.stream.getTracks().forEach((track) => track.stop());
        } catch {}
        setIsRecording(false);
        resolve(audioBlob);
      };

      try {
        mediaRecorder.stop();
      } catch {
        const audioBlob = new Blob(chunksRef.current, { type: mimeTypeRef.current || 'audio/webm' });
        setIsRecording(false);
        resolve(audioBlob);
      }
    });
  };

  return { isRecording, micLevel, startRecording, stopRecording };
}
