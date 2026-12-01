// client/src/pages/practice.tsx
import { useState, useEffect, useCallback, useRef } from 'react';
import { useLocation } from 'wouter';
import { 
  Video, 
  Square, 
  Loader2, 
  HelpCircle, 
  BookOpen, 
  Sparkles, 
  RotateCcw, 
  Wind, 
  Mic2, 
  Mic,
  Heart, 
  CheckCircle2,
  Play,
  X,
  AlertCircle,
  FileText,
  UserPlus,
  LogIn,
  Globe,
  BrainCircuit
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useWebcam } from '@/hooks/use-webcam';
import { useAudioRecorder } from '@/hooks/use-audio-recorder';
import { detectFaces, calculateEyeContact, analyzeFace, loadFaceDetector } from '@/lib/face-detection';
import { analyzePosture, loadPostureDetector, getPostureColor } from '@/lib/posture-detection';
import { useToast } from '@/hooks/use-toast';
import { queryClient } from '@/lib/queryClient';
import { isLoggedIn, getUserPlan, getDailyAnalysisUsage, getCurrentUser, getUserProfileMeta } from '@/utils/auth';


export default function Practice() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const userPlan = getUserPlan();
  const dailyUsage = getDailyAnalysisUsage();
  const { videoRef, isReady, error: webcamError } = useWebcam();
  const {
    isRecording,
    micLevel,
    peakMicLevel,
    micError,
    audioDevices,
    selectedMicId,
    setSelectedMicId,
    startRecording,
    stopRecording,
    stopRecordingWithMeta,
  } = useAudioRecorder();
  const [sttStatusNote, setSttStatusNote] = useState<string | null>(null);
  
  const [topic, setTopic] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const urlTopic = params.get('topic');
    return urlTopic || sessionStorage.getItem('preferredTopic') || '';
  });

  const [activeQuestion, setActiveQuestion] = useState<{ question: string; outline: string[] } | null>(() => {
    try {
      const stored = sessionStorage.getItem('practiceQuestion');
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });

  const [customScript, setCustomScript] = useState<string>(() => {
    return sessionStorage.getItem('practiceScript') || '';
  });

  const [prompterFontSize, setPrompterFontSize] = useState<number>(14);

  const hasSpeechRecognition = typeof window !== 'undefined' && (('webkitSpeechRecognition' in window) || ('SpeechRecognition' in window));

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [isModelLoading, setIsModelLoading] = useState(true);
  const [duration, setDuration] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [isAudioStreaming, setIsAudioStreaming] = useState(false);
  const [estimatedWPM, setEstimatedWPM] = useState(0);
  const [fillerWordsCount, setFillerWordsCount] = useState(0);
  const recognitionRef = useRef<any>(null);
  const isRecordingRef = useRef(false);
  const sessionStartTimeRef = useRef<number>(0);
  const [speechLang, setSpeechLang] = useState<'en-IN' | 'hi-IN' | 'en-US'>(() => {
    try {
      const saved = localStorage.getItem('vanidarpan_speech_lang');
      if (saved === 'en-IN' || saved === 'hi-IN' || saved === 'en-US') return saved;
      const nav = (navigator.language || 'en-IN').toLowerCase();
      if (nav.startsWith('hi')) return 'hi-IN';
      return nav.includes('in') ? 'en-IN' : 'en-US';
    } catch {
      return 'en-IN';
    }
  });
  const speechLangRef = useRef<'en-IN' | 'hi-IN' | 'en-US'>(speechLang);
  useEffect(() => {
    speechLangRef.current = speechLang;
    try { localStorage.setItem('vanidarpan_speech_lang', speechLang); } catch {}
  }, [speechLang]);

  const [liveCoachFeedback, setLiveCoachFeedback] = useState<{
    summary: string;
    score: number;
    tip: string;
    updatedAt: string;
  } | null>(null);
  const [isFetchingLiveCoach, setIsFetchingLiveCoach] = useState(false);

  // Micro-Warmup State
  const [isWarmupOpen, setIsWarmupOpen] = useState(false);
  const [warmupPhase, setWarmupPhase] = useState<'breathing' | 'vocal'>('breathing');
  const [breathingStep, setBreathingStep] = useState<'Inhale' | 'Hold' | 'Exhale' | 'Pause'>('Inhale');
  const [warmupTimer, setWarmupTimer] = useState(30);

  // Live Vision & Speech Data
  const [eyeContactData, setEyeContactData] = useState<{ timestamp: number; hasEyeContact: boolean }[]>([]);
  const [currentEyeContact, setCurrentEyeContact] = useState(false);
  const [liveEyeScore, setLiveEyeScore] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [sessionStartTime, setSessionStartTime] = useState<number>(0);
  const [postureScore, setPostureScore] = useState(0);
  const [currentPosture, setCurrentPosture] = useState('unknown');
  const [postureData, setPostureData] = useState<{ timestamp: number; posture: string; confidence: number }[]>([]);
  const [facePosition, setFacePosition] = useState<'center' | 'left' | 'right' | 'too-close' | 'too-far'>('center');
  const [headTilt, setHeadTilt] = useState<'straight' | 'left' | 'right' | 'up' | 'down'>('straight');
  const [isInFrame, setIsInFrame] = useState(true);
  const [showSuggestion, setShowSuggestion] = useState(false);
  const [suggestionMessage, setSuggestionMessage] = useState('');
  const [showLoginPrompt, setShowLoginPrompt] = useState(false);
  
  const lookAwayCountRef = useRef(0);
  const suggestionTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const persistedTranscriptRef = useRef('');
  const activeSessionTextRef = useRef('');
  // Active speech interval timestamps to calculate speaking-only WPM
  const speechIntervalsRef = useRef<{ start: number; end: number }[]>([]);
  const transcriptScrollRef = useRef<HTMLDivElement>(null);

  // Auto-scroll transcript container smoothly to bottom as new speech streams in
  useEffect(() => {
    if (transcriptScrollRef.current) {
      transcriptScrollRef.current.scrollTop = transcriptScrollRef.current.scrollHeight;
    }
  }, [liveTranscript]);

  const acousticHesitationsRef = useRef(0);
  const transcriptWordCountRef = useRef(0);
  const lastHesitationMarkRef = useRef(0);

  // Bilingual (English + Hindi) accurate filler counter (excludes idiomatic "would/looks/feel like")
  const countFillersAccurate = useCallback((text: string): number => {
    if (!text) return 0;
    const cleanedForLike = text.replace(
      /\b(would|could|should|will|looks|look|looked|seems|seem|feel|feels|felt|something|anything|nothing|just)\s+like\b/gi,
      '__VERB_LIKE__'
    );
    const fillerRules = [
      /\b(um+|uh+|uhm+|er+|erm+|ah+|ahm+|hmm+|huh+)\b/gi,
      /\b(you know|i mean|kind of|kinda|sort of|sorta|at the end of the day|to be honest|you see)\b/gi,
      /\b(basically|actually|literally|essentially|practically)\b/gi,
      /\b(matlab|yaani|aur kya|and all that|something like that|hai na|woh kya hai|samjhe|theek hai|achha|dekho|suniye|arey)\b/gi,
      /\b(so yeah|anyway|anyways)\b/gi,
      /\b([a-zA-Z]{2,})\s+\1\b/gi,
      /\bbecause\s+(good morning|my name|hello|hi)\b/gi,
      /\blike\b/gi,
      /(?:^|[.,!?]\s*|\s+)(so|well)(?=\s*,|\s*\.\.\.|\s+\1\b)/gi,
      /(?:^|\s)(मतलब|यानी|अच्छा|देखो|सुनिए|है ना|ठीक है|हूँ|उम|अरे)(?=$|\s|[।,.?!])/g
    ];
    let count = 0;
    fillerRules.forEach(pattern => {
      const targetStr = pattern.source === '\\blike\\b' ? cleanedForLike : text;
      const matches = targetStr.match(pattern);
      if (matches) count += matches.length;
    });
    return count;
  }, []);

  const recGenRef = useRef(0);
  const lastSpeechResultAtRef = useRef(0);
  const micStallStartedAtRef = useRef(0);
  const micLevelRef = useRef(0);
  useEffect(() => { micLevelRef.current = micLevel; }, [micLevel]);

  // Helper to update pace & filler counters cleanly from latest full transcript
  const updateLiveMetricsFromText = useCallback((combined: string) => {
    if (!combined) return;
    setLiveTranscript(combined);

    const now = Date.now();
    const intervals = speechIntervalsRef.current;
    if (intervals.length > 0 && (now - intervals[intervals.length - 1].end) < 2200) {
      intervals[intervals.length - 1].end = now;
    } else {
      intervals.push({ start: now, end: now + 800 });
    }

    const words = combined.split(/\s+/).filter(Boolean);
    const rawActiveSpeakingSecs = intervals.reduce(
      (sum, inv) => sum + Math.max(0.6, (inv.end - inv.start) / 1000),
      0
    );
    const activeSpeakingSeconds = Math.max(words.length * 0.31, rawActiveSpeakingSecs);

    if (words.length > 0 && activeSpeakingSeconds >= 1.5) {
      const rawWpm = Math.round(words.length / (activeSpeakingSeconds / 60));
      setEstimatedWPM(Math.min(210, Math.max(50, rawWpm)));
    } else if (words.length > 0) {
      setEstimatedWPM(135);
    }

    transcriptWordCountRef.current = words.length;
    setFillerWordsCount(countFillersAccurate(combined) + acousticHesitationsRef.current);
  }, [countFillersAccurate]);

  // Safe transcript combiner preventing tail-head overlap duplicates when SpeechRecognition restarts
  const mergeTranscriptSegment = useCallback((existing: string, incoming: string): string => {
    const base = (existing || '').trim();
    const next = (incoming || '').trim();
    if (!base) return next;
    if (!next) return base;
    const baseWords = base.split(/\s+/);
    const nextWords = next.split(/\s+/);
    const maxOverlap = Math.min(8, baseWords.length, nextWords.length);
    for (let k = maxOverlap; k >= 1; k--) {
      const tail = baseWords.slice(-k).join(' ').toLowerCase();
      const head = nextWords.slice(0, k).join(' ').toLowerCase();
      if (tail === head) {
        const remainder = nextWords.slice(k).join(' ').trim();
        return remainder ? `${base} ${remainder}` : base;
      }
    }
    return `${base} ${next}`;
  }, []);

  // Speech Recognition Stream: non-destructive cycling + clean 320ms restart + audio-level aware watchdog
  const startAudioStream = useCallback(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setIsAudioStreaming(false);
      setSttStatusNote('Live text unavailable in this browser — your voice is still recording cleanly for AI report.');
      return;
    }

    const initRecognitionSession = (delayMs = 0) => {
      if (!isRecordingRef.current) {
        setIsAudioStreaming(false);
        return;
      }

      const myGen = ++recGenRef.current;

      if (recognitionRef.current) {
        if (activeSessionTextRef.current) {
          persistedTranscriptRef.current = mergeTranscriptSegment(
            persistedTranscriptRef.current,
            activeSessionTextRef.current
          );
          activeSessionTextRef.current = '';
          setLiveTranscript(persistedTranscriptRef.current);
        }
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.stop();
        } catch {
          try { recognitionRef.current.abort(); } catch {}
        }
        recognitionRef.current = null;
      }

      const launch = () => {
        if (!isRecordingRef.current || myGen !== recGenRef.current) return;
        try {
          const recognition = new SpeechRecognition();
          recognition.continuous = true;
          recognition.interimResults = true;
          recognition.maxAlternatives = 1;
          recognition.lang = speechLangRef.current || 'en-IN';

          let flushedResultIdx = 0;

          recognition.onstart = () => {
            if (myGen !== recGenRef.current || !isRecordingRef.current) return;
            lastSpeechResultAtRef.current = Date.now();
            setIsAudioStreaming(true);
            setSttStatusNote(null);
          };

          recognition.onresult = (event: any) => {
            if (myGen !== recGenRef.current) return;
            lastSpeechResultAtRef.current = Date.now();
            micStallStartedAtRef.current = 0;

            let newlyFinalized = '';
            let currentInterim = '';

            for (let i = flushedResultIdx; i < event.results.length; i++) {
              const res = event.results[i];
              const txt = (res[0]?.transcript || '').trim();
              if (res.isFinal) {
                if (txt) {
                  newlyFinalized = mergeTranscriptSegment(newlyFinalized, txt);
                }
                flushedResultIdx = i + 1;
              } else if (txt) {
                currentInterim = mergeTranscriptSegment(currentInterim, txt);
              }
            }

            if (newlyFinalized) {
              persistedTranscriptRef.current = mergeTranscriptSegment(
                persistedTranscriptRef.current,
                newlyFinalized
              );
            }
            activeSessionTextRef.current = currentInterim;

            const combined = currentInterim
              ? mergeTranscriptSegment(persistedTranscriptRef.current, currentInterim)
              : persistedTranscriptRef.current;
            if (combined) {
              updateLiveMetricsFromText(combined);
            }
          };

          recognition.onerror = (e: any) => {
            if (myGen !== recGenRef.current) return;
            const errType = e?.error;
            if (errType === 'not-allowed' || errType === 'service-not-allowed') {
              setIsAudioStreaming(false);
              setSttStatusNote('Speech recognition blocked — microphone audio still saved for server AI.');
            } else if (errType === 'audio-capture') {
              setSttStatusNote('Mic busy or silent — check selected microphone input.');
            } else if (errType === 'network') {
              setSttStatusNote('Browser live text network blip — full audio recording stays safe.');
            }
          };

          recognition.onend = () => {
            if (myGen !== recGenRef.current) return;
            if (activeSessionTextRef.current) {
              persistedTranscriptRef.current = mergeTranscriptSegment(
                persistedTranscriptRef.current,
                activeSessionTextRef.current
              );
              activeSessionTextRef.current = '';
              setLiveTranscript(persistedTranscriptRef.current);
            }

            if (isRecordingRef.current) {
              setTimeout(() => {
                if (isRecordingRef.current && myGen === recGenRef.current) {
                  initRecognitionSession(0);
                }
              }, 260);
            } else {
              setIsAudioStreaming(false);
            }
          };

          recognitionRef.current = recognition;
          recognition.start();
        } catch (err) {
          console.warn('Speech recognition initialization caught:', err);
          if (isRecordingRef.current && myGen === recGenRef.current) {
            setTimeout(() => {
              if (isRecordingRef.current && myGen === recGenRef.current) initRecognitionSession(0);
            }, 400);
          }
        }
      };

      if (delayMs > 0) {
        setTimeout(launch, delayMs);
      } else {
        launch();
      }
    };

    lastSpeechResultAtRef.current = Date.now();
    initRecognitionSession(recognitionRef.current ? 320 : 0);
  }, [mergeTranscriptSegment, updateLiveMetricsFromText]);

  // Gentle watchdog: ONLY cycles SpeechRecognition if continuous voice (>12% level) produced zero results for ~10s
  useEffect(() => {
    if (!isRecording) {
      micStallStartedAtRef.current = 0;
      return;
    }
    const wd = setInterval(() => {
      if (!isRecordingRef.current) return;
      const now = Date.now();
      if (micLevelRef.current > 12 && now - lastSpeechResultAtRef.current > 9500) {
        if (!micStallStartedAtRef.current) {
          micStallStartedAtRef.current = now;
        } else if (now - micStallStartedAtRef.current > 1500) {
          micStallStartedAtRef.current = 0;
          lastSpeechResultAtRef.current = now;
          startAudioStream();
        }
      } else {
        micStallStartedAtRef.current = 0;
      }
    }, 2000);
    return () => clearInterval(wd);
  }, [isRecording, startAudioStream]);

  const stopAudioStream = useCallback(() => {
    isRecordingRef.current = false;
    recGenRef.current += 1;
    if (activeSessionTextRef.current) {
      persistedTranscriptRef.current = mergeTranscriptSegment(
        persistedTranscriptRef.current,
        activeSessionTextRef.current
      );
      activeSessionTextRef.current = '';
      setLiveTranscript(persistedTranscriptRef.current);
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        try { recognitionRef.current.abort(); } catch {}
      }
      recognitionRef.current = null;
      setIsAudioStreaming(false);
    }
  }, [mergeTranscriptSegment]);

  // Micro-Warmup Interval
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isWarmupOpen) {
      interval = setInterval(() => {
        setWarmupTimer((prev) => {
          if (prev <= 1) {
            if (warmupPhase === 'breathing') {
              setWarmupPhase('vocal');
              return 30;
            } else {
              setIsWarmupOpen(false);
              return 30;
            }
          }
          if (warmupPhase === 'breathing') {
            const mod = prev % 16;
            if (mod > 12) setBreathingStep('Inhale');
            else if (mod > 8) setBreathingStep('Hold');
            else if (mod > 4) setBreathingStep('Exhale');
            else setBreathingStep('Pause');
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isWarmupOpen, warmupPhase]);

  // Load Vision & Posture Models
  useEffect(() => {
    let isMounted = true;
    async function loadModels() {
      try {
        await loadFaceDetector();
        await loadPostureDetector();
        if (isMounted) setIsModelLoading(false);
      } catch {
        if (isMounted) setIsModelLoading(false);
      }
    }
    loadModels();
    return () => { isMounted = false; };
  }, []);

  // Frame-by-Frame Detection Loop
  useEffect(() => {
    let animationId: number;
    let lastTime = 0;

    async function processFrame(timestamp: number) {
      if (timestamp - lastTime > 200 && videoRef.current && isReady && !isModelLoading) {
        lastTime = timestamp;
        try {
          const faces = await detectFaces(videoRef.current);
          const faceAnalysis = analyzeFace(faces, videoRef.current);
          const posture = await analyzePosture(videoRef.current, faces);

          const hasEyeContact = faceAnalysis.hasEyeContact && faceAnalysis.isInFrame;
          setCurrentEyeContact(hasEyeContact);
          
          // Direct Real-Time Iris & Gaze Tracking
          const realGaze = faceAnalysis.isInFrame ? (faceAnalysis.gazeScore || 0) : 0;
          setLiveEyeScore((prev) => {
            if (!faceAnalysis.isInFrame) return 0;
            return Math.round(prev * 0.25 + realGaze * 0.75);
          });

          setFacePosition(faceAnalysis.position);
          setHeadTilt(faceAnalysis.headTilt);
          setIsInFrame(faceAnalysis.isInFrame);

          if (isRecording) {
            setEyeContactData((prev) => [...prev.slice(-180), { timestamp: Date.now(), gazeScore: faceAnalysis.isInFrame ? Math.round(realGaze) : 0, hasEyeContact }]);
            setPostureData((prev) => [...prev.slice(-180), { timestamp: Date.now(), posture: faceAnalysis.isInFrame ? posture.posture : 'unknown', confidence: faceAnalysis.isInFrame ? posture.confidence : 0 }]);
          }

          setCurrentPosture(faceAnalysis.isInFrame ? posture.posture : 'unknown');
          setPostureScore(faceAnalysis.isInFrame ? posture.confidence : 0);

          // Real-time On-Screen Visual Coaching Cues (Active during practice session)
          if (isRecording) {
            let activeHint = '';
            if (!faceAnalysis.isInFrame) {
              activeHint = 'Position your face inside the camera view';
            } else if (!hasEyeContact) {
              if (faceAnalysis.headTilt === 'down') {
                activeHint = 'Elevate chin slightly & look at the camera lens';
              } else if (faceAnalysis.headTilt === 'up') {
                activeHint = 'Level your head & look directly into the camera';
              } else if (faceAnalysis.position === 'left' || faceAnalysis.position === 'right') {
                activeHint = 'Center your face in front of the camera';
              } else {
                activeHint = 'Direct your gaze towards the camera lens';
              }
            } else if (posture.posture === 'slouching') {
              activeHint = 'Sit upright & roll your shoulders back';
            } else if (posture.posture === 'leaning') {
              activeHint = 'Align posture centered with camera';
            }

            if (!activeHint) {
              if (estimatedWPMRef.current > 170) {
                activeHint = speechLangRef.current === 'hi-IN'
                  ? `बोलने की गति तेज़ है (${estimatedWPMRef.current} WPM) — थोड़ा रुककर बोलें`
                  : `Speaking too fast (${estimatedWPMRef.current} WPM) — pause briefly between points`;
              } else if (estimatedWPMRef.current > 0 && estimatedWPMRef.current < 105) {
                activeHint = speechLangRef.current === 'hi-IN'
                  ? `गति थोड़ी बढ़ाएं (${estimatedWPMRef.current} WPM) — आत्मविश्वास से बोलें`
                  : `Pick up pace slightly (${estimatedWPMRef.current} WPM) for stronger energy`;
              }
            }

            if (activeHint) {
              setSuggestionMessage(activeHint);
              setShowSuggestion(true);
            } else {
              setShowSuggestion(false);
            }
          } else {
            setShowSuggestion(false);
            setSuggestionMessage('');
          }
        } catch {}
      }
      animationId = requestAnimationFrame(processFrame);
    }

    if (isReady && !isModelLoading) {
      animationId = requestAnimationFrame(processFrame);
    }
    return () => cancelAnimationFrame(animationId);
  }, [isReady, isModelLoading, isRecording, videoRef]);

  // Refs for real-time AI overall coaching loop
  const estimatedWPMRef = useRef(0);
  useEffect(() => { estimatedWPMRef.current = estimatedWPM; }, [estimatedWPM]);

  const liveSnapshotRef = useRef({
    eyeContactPercentage: 85,
    postureScore: 85,
    wordsPerMinute: 0,
    fillerWordsCount: 0,
    duration: 0,
    topic: '',
    transcript: '',
    facePosition: 'center',
    headTilt: 'straight',
    isInFrame: true,
    language: 'en-IN',
    userId: undefined as string | undefined,
    targetRole: undefined as string | undefined,
    accountTrack: undefined as string | undefined,
  });

  useEffect(() => {
    const cu = getCurrentUser();
    const meta = getUserProfileMeta(cu?.id);
    liveSnapshotRef.current = {
      eyeContactPercentage: liveEyeScore,
      postureScore,
      wordsPerMinute: estimatedWPM,
      fillerWordsCount,
      duration,
      topic: topic || 'General Practice Session',
      transcript: liveTranscript,
      facePosition,
      headTilt,
      isInFrame,
      language: speechLang,
      userId: cu?.id || undefined,
      targetRole: meta?.targetRole || undefined,
      accountTrack: meta?.accountTrack || undefined,
    };
  }, [liveEyeScore, postureScore, estimatedWPM, fillerWordsCount, duration, topic, liveTranscript, facePosition, headTilt, isInFrame, speechLang]);

  // Periodic Real-Time Overall AI Feedback (every 18s during active practice)
  useEffect(() => {
    if (!isRecording) {
      return;
    }
    const fetchLiveCoach = async () => {
      const snap = liveSnapshotRef.current;
      if (snap.duration < 8) return;
      setIsFetchingLiveCoach(true);
      try {
        const resp = await fetch('/api/feedback/live', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(snap),
        });
        if (resp.ok) {
          const data = await resp.json();
          const tip = (data.improvements && data.improvements[0]) || (data.role_specific_tips && data.role_specific_tips[0]) || (data.strengths && data.strengths[0]) || '';
          setLiveCoachFeedback({
            summary: data.summary || 'Maintain steady eye contact and clear vocal pacing.',
            score: data.confidence_score || Math.round((snap.eyeContactPercentage * 0.4) + (snap.postureScore * 0.35) + 20),
            tip,
            updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          });
        }
      } catch {
        // Silent local fallback if network hiccups
      } finally {
        setIsFetchingLiveCoach(false);
      }
    };

    const initialTimer = setTimeout(fetchLiveCoach, 10000);
    const interval = setInterval(fetchLiveCoach, 18000);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [isRecording]);

  // Session Duration Timer
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isRecording) {
      interval = setInterval(() => setDuration((prev) => prev + 1), 1000);
    }
    return () => clearInterval(interval);
  }, [isRecording]);

  const sessionIdRef = useRef<string>('');

  const handleStart = async () => {
    if (!isReady || isModelLoading) return;
    // Gate: user must be logged in to start a session (saves results)
    if (!isLoggedIn()) {
      setShowLoginPrompt(true);
      return;
    }
    try {
      setDuration(0);
      setEyeContactData([]);
      setPostureData([]);
      setLiveTranscript('');
      setSttStatusNote(null);
      setFillerWordsCount(0);
      setEstimatedWPM(0);
      setLiveCoachFeedback(null);
      persistedTranscriptRef.current = '';
      activeSessionTextRef.current = '';
      speechIntervalsRef.current = [];
      acousticHesitationsRef.current = 0;
      transcriptWordCountRef.current = 0;

      const startTime = Date.now();
      sessionStartTimeRef.current = startTime;
      isRecordingRef.current = true;

      const newSessionId = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `miral-${Date.now()}`;
      sessionIdRef.current = newSessionId;
      setSessionId(newSessionId);

      await startRecording(() => {
        if (!isRecordingRef.current) return;
        const now = Date.now();
        if (now - lastHesitationMarkRef.current < 1600) return;
        const baselineWords = transcriptWordCountRef.current;
        // Wait 1.1s to verify Chrome STT dropped a vocal hesitation ("um"/"uh") rather than recognizing real words
        setTimeout(() => {
          if (!isRecordingRef.current) return;
          if (transcriptWordCountRef.current <= baselineWords && transcriptWordCountRef.current >= 1) {
            lastHesitationMarkRef.current = Date.now();
            acousticHesitationsRef.current += 1;
            const latest = [persistedTranscriptRef.current, activeSessionTextRef.current].filter(Boolean).join(' ').trim();
            setFillerWordsCount(countFillersAccurate(latest) + acousticHesitationsRef.current);
          }
        }, 1100);
      });
      const userId = sessionStorage.getItem('userId') || localStorage.getItem('userId');
      
      fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: newSessionId, topic: topic || 'General Practice Session', userId }),
      }).catch(() => {});

      setSessionStartTime(startTime);
      startAudioStream();

      toast({
        title: "Practice Initialized",
        description: "Maintain calm breathing and speak naturally.",
      });
    } catch {
      toast({
        title: "Camera/Mic Error",
        description: "Please allow microphone and webcam access.",
        variant: "destructive",
      });
    }
  };

  const handleRetake = async () => {
    try {
      isRecordingRef.current = false;
      await stopRecording();
      stopAudioStream();
      persistedTranscriptRef.current = '';
      activeSessionTextRef.current = '';
      setDuration(0);
      setEyeContactData([]);
      setPostureData([]);
      setLiveTranscript('');
      setSttStatusNote(null);
      setFillerWordsCount(0);
      setEstimatedWPM(0);
      setLiveCoachFeedback(null);
      speechIntervalsRef.current = [];
      acousticHesitationsRef.current = 0;
      transcriptWordCountRef.current = 0;

      toast({
        title: "Session Reset",
        description: "Take a deep breath and start fresh whenever you are ready.",
      });
    } catch {}
  };

  const handleStop = async () => {
    const targetSessionId = sessionIdRef.current || sessionId || `miral-${Date.now()}`;
    setIsSaving(true);
    try {
      isRecordingRef.current = false;
      if (recognitionRef.current) {
        await new Promise<void>((resolve) => {
          const rec = recognitionRef.current;
          const timer = setTimeout(resolve, 550);
          try {
            const prevOnEnd = rec.onend;
            rec.onend = () => {
              clearTimeout(timer);
              if (typeof prevOnEnd === 'function') {
                try { prevOnEnd(); } catch {}
              }
              resolve();
            };
            rec.stop();
          } catch {
            clearTimeout(timer);
            resolve();
          }
        });
      }
      const { blob: audioBlob, extension } = await stopRecordingWithMeta();
      stopAudioStream();

      const actualDuration = Math.max(duration, sessionStartTimeRef.current > 0 ? Math.round((Date.now() - sessionStartTimeRef.current) / 1000) : (sessionStartTime > 0 ? Math.round((Date.now() - sessionStartTime) / 1000) : 1));

      const rawEyeContact = eyeContactData.length > 0
        ? Math.round(eyeContactData.reduce((sum, d: any) => sum + (d.gazeScore ?? (d.hasEyeContact ? 80 : 20)), 0) / eyeContactData.length)
        : (isInFrame ? Math.round(liveEyeScore) : 0);
      const finalEyeContact = Math.max(0, Math.min(100, rawEyeContact));

      const rawPosture = postureData.length > 0
        ? Math.round(postureData.reduce((sum, p) => sum + p.confidence, 0) / postureData.length)
        : (isInFrame ? Math.round(postureScore) : 0);
      const finalPosture = Math.max(0, Math.min(100, rawPosture));

      let resolvedTranscript = mergeTranscriptSegment(persistedTranscriptRef.current, activeSessionTextRef.current).trim() || liveTranscript.trim();
      
      // Fallback: only use custom script if user explicitly set it; NEVER inject fake text
      if (!resolvedTranscript && customScript) {
        resolvedTranscript = customScript;
      }
      // If still empty — user's mic/speech recognition didn't capture anything — keep it empty.
      // The report will show "No audio recorded" which is the honest truth.

      const wordsCount = resolvedTranscript.split(/\s+/).filter(Boolean).length;
      let finalWPM = 0;

      if (wordsCount > 0) {
        const intervals = speechIntervalsRef.current;
        const rawActiveSpeakingSecs = intervals.reduce(
          (sum, inv) => sum + Math.max(0.6, (inv.end - inv.start) / 1000), 
          0
        );
        // Active speaking seconds calculation measures pace ONLY while speaking, not silent periods
        const activeSpeakingSeconds = Math.max(wordsCount * 0.31, rawActiveSpeakingSecs);

        const computedWpm = activeSpeakingSeconds > 0
          ? Math.round(wordsCount / (activeSpeakingSeconds / 60))
          : (estimatedWPM || 135);

        finalWPM = Math.min(210, Math.max(50, computedWpm));
      } else {
        finalWPM = 0;
      }

      // Record daily transcript analysis usage
      getDailyAnalysisUsage().recordAnalysis();

      const activeTopic = topic || 'General Practice Session';
      
      // Unified bilingual filler count + acoustic hesitations dropped by browser STT
      const lexicalFillers = countFillersAccurate(resolvedTranscript);
      const finalFillerCount = Math.max(fillerWordsCount, lexicalFillers + acousticHesitationsRef.current);

      const visualComp = finalPosture > 0 ? (finalEyeContact * 0.55) + (finalPosture * 0.45) : finalEyeContact;
      let confidenceCalc = 0;
      if (wordsCount < 5 || finalWPM <= 0) {
        const vocalSilentComp = wordsCount > 0 ? 15 : 0;
        confidenceCalc = Math.max(5, Math.min(55, Math.round((visualComp * 0.55) + (vocalSilentComp * 0.45))));
      } else {
        const pacingSub = (finalWPM >= 125 && finalWPM <= 160)
          ? 100
          : (finalWPM < 125 ? Math.max(25, 100 - (125 - finalWPM) * 1.4) : Math.max(25, 100 - (finalWPM - 160) * 1.3));
        const activeMins = Math.max(actualDuration / 60, 0.5);
        const fillerSub = Math.max(10, 100 - (finalFillerCount / activeMins) * 15);
        const vocalComp = (pacingSub * 0.55) + (fillerSub * 0.45);
        confidenceCalc = Math.min(99, Math.max(10, Math.round((visualComp * 0.55) + (vocalComp * 0.45))));
      }

      const userId = sessionStorage.getItem('userId') || localStorage.getItem('userId');
      const currentMeta = getUserProfileMeta(userId);
      const currentUserObj = getCurrentUser();

      const detectLocalRoleSpec = (topicStr: string, targetStr?: string, trackStr?: string) => {
        const candidates = [topicStr, `${targetStr || ''} ${trackStr || ''}`];
        for (const text of candidates) {
          const low = (text || '').toLowerCase();
          if (!low.trim()) continue;
          if (/\b(professor|faculty|lecturer|teacher|teaching|classroom|pedagogy|academic|convocation|hod|dean|seminar|welcome address)\b/.test(low)) {
            return {
              category: 'educator',
              trackLabel: 'Faculty Lecture & Academic Seminar',
              wpmMin: 115, wpmMax: 142, targetEye: 75, targetPosture: 78,
              strength: 'Measured instructional framing oriented toward student clarity and concept comprehension.',
              improvement: 'Introduce a quick intuition analogy or check-in question before moving into formal definitions.',
              tips: [
                'Open each core concept with a 1-sentence everyday analogy before technical notation.',
                'Pause 1-2 seconds after key formulas or definitions so students retain core steps.',
              ],
            };
          }
          if (/\b(debate|motion|mun|gd|group discussion|roundtable|rebuttal|extempore|panel discussion)\b/.test(low)) {
            return {
              category: 'debate',
              trackLabel: 'Debate, MUN & Group Discussion',
              wpmMin: 135, wpmMax: 162, targetEye: 75, targetPosture: 80,
              strength: 'Assertive vocal energy suited for structured debate and panel rebuttals.',
              improvement: 'Declare a sharp opening stance, support it with evidence, and preempt the strongest counter-view.',
              tips: [
                'Declare your contention frame upfront and anchor claims with one concrete policy or market example.',
                'Swap tentative hedging ("I think") for crisp bridges ("Empirical reality shows…").',
              ],
            };
          }
          if (/\b(viva|capstone|system design|coding|software engineering|architecture|backend|frontend|technical interview|technical round|sde|algorithm|devops|database)\b/.test(low)) {
            return {
              category: 'technical',
              trackLabel: 'Technical Viva & Engineering Interview',
              wpmMin: 122, wpmMax: 150, targetEye: 70, targetPosture: 75,
              strength: 'Focused walkthrough of technical flow and engineering concepts.',
              improvement: 'State explicit engineering trade-offs (latency, consistency, privacy, or scale) for core choices.',
              tips: [
                'Walk through answers with PREP: Point, Engineering Reason, Concrete Trade-off, and Outcome.',
                'Explain WHY each component was chosen over alternatives instead of naming tools sequentially.',
              ],
            };
          }
          if (/\b(pitch|startup|investor|founder|hackathon|venture|demo day|fundraising|sales|client|negotiation)\b/.test(low)) {
            return {
              category: 'pitch',
              trackLabel: 'Startup Pitch & Persuasion',
              wpmMin: 138, wpmMax: 165, targetEye: 80, targetPosture: 80,
              strength: 'Forward-leaning energy suited for pitch and persuasion settings.',
              improvement: 'Lead the first 15 seconds with the acute user pain-point and close with concrete validation.',
              tips: [
                'Anchor who faces the urgent friction before explaining product features.',
                'Hold direct lens gaze across your final milestone ask — avoid trailing off.',
              ],
            };
          }
          if (/\b(leadership|management|manager|product manager|pm case|executive brief|townhall|stakeholder|strategy|director|team lead)\b/.test(low)) {
            return {
              category: 'leadership',
              trackLabel: 'Leadership, Management & Product Strategy',
              wpmMin: 125, wpmMax: 150, targetEye: 78, targetPosture: 80,
              strength: 'Composed decision-oriented presence aligned with stakeholder alignment.',
              improvement: 'State the bottom-line priority upfront, then align constraints and clear action owners.',
              tips: [
                'Open executive briefings with BLUF (Bottom Line Up Front) before detailing supporting rationale.',
                'Assign explicit constraints, timeline milestones, and owners clearly.',
              ],
            };
          }
          if (/\b(hr|placement|interview|behavioral|behavioural|self[- ]?introduction|self[- ]?intro|recruiter)\b/.test(low)) {
            return {
              category: 'interview',
              trackLabel: 'HR & Placement Interview',
              wpmMin: 130, wpmMax: 155, targetEye: 75, targetPosture: 75,
              strength: 'Composed conversational delivery suited for placement evaluation.',
              improvement: 'Frame experience using STAR (Situation -> Action -> Measurable Outcome) focusing on YOUR role.',
              tips: [
                'Spend 55%+ of STAR answers on the specific actions you personally drove and the measurable result.',
                'Lead with active ownership verbs ("Built", "Resolved", "Led") over passive phrasing.',
              ],
            };
          }
          if (/\b(public speaking|keynote|speech|welcoming|farewell|assembly|storytelling|elocution|anchoring|emcee|toast)\b/.test(low)) {
            return {
              category: 'speaking',
              trackLabel: 'Public Speaking & Stage Address',
              wpmMin: 120, wpmMax: 145, targetEye: 75, targetPosture: 80,
              strength: 'Engaging stage orientation focused on listener connection.',
              improvement: 'Pause one full second before core takeaways and hold lens gaze through your closing sentence.',
              tips: [
                'Open with a vivid contrast or question for the room instead of generic greetings.',
                'Group ideas into three clean takeaways and slow down slightly before your final line.',
              ],
            };
          }
        }
        return {
          category: 'general',
          trackLabel: 'Structured Communication & Fluency',
          wpmMin: 125, wpmMax: 155, targetEye: 75, targetPosture: 75,
          strength: 'Consistent vocal engagement focused on clear everyday expression.',
          improvement: 'Lead with your core takeaway upfront and illustrate ideas with one concrete example.',
          tips: [
            'Lead with one crisp takeaway sentence before adding background context.',
            'Trade reflexive fillers for a calm 1-second silent breath between points.',
          ],
        };
      };

      const roleSpec = detectLocalRoleSpec(activeTopic, currentMeta?.targetRole, currentMeta?.accountTrack);
      const localStrengths: string[] = [];
      const localImprovements: string[] = [];

      if (finalEyeContact >= roleSpec.targetEye) {
        localStrengths.push(`Camera focus at ${finalEyeContact}% met the ${roleSpec.targetEye}%+ target for ${roleSpec.trackLabel}.`);
      } else {
        localImprovements.push(`Raise camera lens focus toward ${roleSpec.targetEye}%+ for ${roleSpec.trackLabel} (recorded ${finalEyeContact}%).`);
      }

      if (finalPosture >= roleSpec.targetPosture) {
        localStrengths.push(`Upright posture alignment (${finalPosture}%) projected physical poise for ${roleSpec.trackLabel}.`);
      } else {
        localImprovements.push(`Square shoulders upright (posture ${finalPosture}% vs ${roleSpec.targetPosture}%+ goal for ${roleSpec.trackLabel}).`);
      }

      if (finalWPM >= roleSpec.wpmMin && finalWPM <= roleSpec.wpmMax) {
        localStrengths.push(`Speaking cadence (${finalWPM} WPM) landed directly inside the ${roleSpec.wpmMin}-${roleSpec.wpmMax} WPM sweet spot for ${roleSpec.trackLabel}.`);
      } else if (finalWPM > 0 && finalWPM < roleSpec.wpmMin) {
        localImprovements.push(`Gentle pacing boost needed (${finalWPM} WPM vs ${roleSpec.wpmMin}-${roleSpec.wpmMax} WPM target for ${roleSpec.trackLabel}).`);
      } else if (finalWPM > roleSpec.wpmMax) {
        localImprovements.push(`Cadence ran brisk at ${finalWPM} WPM vs ${roleSpec.wpmMin}-${roleSpec.wpmMax} WPM ideal for ${roleSpec.trackLabel}; add 1s pauses.`);
      }

      if (wordsCount < 8 || finalWPM <= 0) {
        localImprovements.push(`Only ${wordsCount} spoken word(s) transcribed on "${activeTopic}" — speak 20+ seconds near the mic for full audio scoring.`);
      } else if (finalFillerCount === 0 && wordsCount >= 12) {
        localStrengths.push(`Zero filler crutches across ${wordsCount} spoken words on "${activeTopic}".`);
      } else if (finalFillerCount <= 2) {
        localStrengths.push(`Clean verbal discipline (${finalFillerCount} minor filler noted on "${activeTopic}").`);
      } else {
        localImprovements.push(`Replace ${finalFillerCount} hesitation crutches detected on "${activeTopic}" with a calm silent breath.`);
      }

      if (localStrengths.length < 2) {
        localStrengths.push(roleSpec.strength);
      }
      if (localImprovements.length < 2) {
        localImprovements.push(roleSpec.improvement);
      }

      const localBackup = {
        id: targetSessionId,
        topic: activeTopic,
        language: speechLang,
        userId: userId || undefined,
        duration: actualDuration,
        eyeContactPercentage: finalEyeContact,
        postureScore: finalPosture,
        wordsPerMinute: finalWPM,
        fillerWordsCount: finalFillerCount,
        confidenceScore: confidenceCalc,
        transcript: resolvedTranscript || '',
        eyeContactData,
        postureData,
        createdAt: new Date().toISOString(),
        strengths: localStrengths.slice(0, 3),
        improvements: localImprovements.slice(0, 3),
        progressInsights: {
          candidateName: currentUserObj?.name || 'Speaker',
          trackLabel: roleSpec.trackLabel,
          roleSpecificTips: roleSpec.tips,
        },
      };

      sessionStorage.setItem(`session_data_${targetSessionId}`, JSON.stringify(localBackup));
      sessionStorage.setItem('last_completed_session', JSON.stringify(localBackup));

      try {
        const userStorageKey = userId ? `miral_completed_sessions_${userId}` : 'miral_completed_sessions_guest';
        const storedStr = localStorage.getItem(userStorageKey);
        const existingList = storedStr ? JSON.parse(storedStr) : [];
        const filtered = Array.isArray(existingList) ? existingList.filter((s: any) => s && s.id !== targetSessionId) : [];
        localStorage.setItem(userStorageKey, JSON.stringify([localBackup, ...filtered]));
      } catch (cacheErr) {
        console.warn("Local storage cache notice:", cacheErr);
      }

      const formData = new FormData();
      formData.append('audio', audioBlob, `recording.${extension || 'webm'}`);
      formData.append('duration', actualDuration.toString());
      formData.append('eyeContactPercentage', finalEyeContact.toString());
      formData.append('postureScore', finalPosture.toString());
      formData.append('wordsPerMinute', finalWPM.toString());
      formData.append('fillerWordsCount', finalFillerCount.toString());
      formData.append('confidenceScore', confidenceCalc.toString());
      formData.append('transcript', resolvedTranscript || '');
      formData.append('eyeContactData', JSON.stringify(eyeContactData));
      formData.append('postureData', JSON.stringify(postureData));
      formData.append('language', speechLang);

      try {
        const resp = await fetch(`/api/sessions/${targetSessionId}/complete`, {
          method: 'POST',
          body: formData,
        });
        if (resp.ok) {
          const data = await resp.json();
          const serverTranscript = (data.session?.transcript || '').trim();
          const localTx = (localBackup.transcript || '').trim();
          const bestTranscript = serverTranscript.length >= localTx.length * 0.7 && serverTranscript.length > 0
            ? serverTranscript
            : (localTx || serverTranscript);
          const mergedSession = {
            ...localBackup,
            ...(data.session || {}),
            transcript: bestTranscript,
            strengths: (data.session?.strengths && data.session.strengths.length > 0) ? data.session.strengths : localBackup.strengths,
            improvements: (data.session?.improvements && data.session.improvements.length > 0) ? data.session.improvements : localBackup.improvements,
            aiSummary: data.aiSummary || undefined,
            progressInsights: data.progressInsights || undefined,
          };
          sessionStorage.setItem(`session_data_${targetSessionId}`, JSON.stringify(mergedSession));
          sessionStorage.setItem('last_completed_session', JSON.stringify(mergedSession));
          try {
            const userStorageKey = userId ? `miral_completed_sessions_${userId}` : 'miral_completed_sessions_guest';
            const storedStr = localStorage.getItem(userStorageKey);
            const existingList = storedStr ? JSON.parse(storedStr) : [];
            const filtered = Array.isArray(existingList) ? existingList.filter((s: any) => s && s.id !== targetSessionId) : [];
            localStorage.setItem(userStorageKey, JSON.stringify([mergedSession, ...filtered]));
          } catch {}
        }
      } catch (postErr) {
        console.warn("Backend sync notice:", postErr);
      }

      await queryClient.invalidateQueries({ queryKey: ['/api/sessions'] });
      await queryClient.invalidateQueries({ queryKey: ['/api/sessions', userId] });
      await queryClient.invalidateQueries({ queryKey: ['/api/sessions', targetSessionId] });

      toast({
        title: "Session Saved",
        description: "Your detailed speech & vision performance report is ready.",
      });
      setLocation(`/report/${targetSessionId}`);
    } catch {
      setIsSaving(false);
      toast({
        title: "Session Ready",
        description: "Opening your practice performance report...",
      });
      setLocation(`/report/${targetSessionId}`);
    }
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const eyePercentage = liveEyeScore;

  const hasPrompterOrQuestion = Boolean(customScript || activeQuestion);

  const renderMetricsCard = () => (
    <Card className="border border-border/60 bg-card shadow-xs">
      <CardHeader className="pb-3 border-b border-border/40">
        <CardTitle className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center justify-between">
          <span>Live Vision Metrics</span>
          <span className="h-2 w-2 rounded-full bg-green-500 animate-pulse" />
        </CardTitle>
      </CardHeader>

      <CardContent className="p-4 space-y-4 text-xs">
        {/* Eye Engagement */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground font-medium">Eye Gaze Focus</span>
            {!isInFrame ? (
              <Badge variant="outline" className="text-[10px] text-amber-500 border-amber-500/30">
                Out of Frame
              </Badge>
            ) : (
              <Badge variant={eyePercentage >= 60 ? "default" : "secondary"} className="text-[10px]">
                {eyePercentage >= 60 ? 'Direct Focus' : 'Looking Away'}
              </Badge>
            )}
          </div>
          <div className="text-lg font-bold text-foreground">
            {isInFrame ? eyePercentage : 0}% <span className="text-[11px] font-normal text-muted-foreground">real-time gaze tracking</span>
          </div>
        </div>

        {/* Posture */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground font-medium">Posture Alignment</span>
            {!isInFrame ? (
              <Badge variant="outline" className="text-[10px] text-amber-500 border-amber-500/30">
                Adjust Camera
              </Badge>
            ) : (
              <Badge variant={currentPosture === 'good' ? "default" : "secondary"} className="text-[10px]">
                {currentPosture === 'good' ? 'Upright' : currentPosture === 'slouching' ? 'Slouching' : currentPosture === 'leaning' ? 'Leaning' : 'Calibrating'}
              </Badge>
            )}
          </div>
          <div className="text-lg font-bold text-foreground">
            {isInFrame ? Math.round(postureScore) : 0}% <span className="text-[11px] font-normal text-muted-foreground">stability</span>
          </div>
        </div>

        {/* Speech Pacing WPM */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground font-medium">Speaking Pace</span>
            <Badge variant="outline" className="text-[10px]">
              {estimatedWPM >= 125 && estimatedWPM <= 165 ? 'Optimal' : 'Adjusting'}
            </Badge>
          </div>
          <div className="text-lg font-bold text-foreground">
            {estimatedWPM} <span className="text-[11px] font-normal text-muted-foreground">WPM</span>
          </div>
        </div>

        {/* Filler Words */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground font-medium">Hesitation Count</span>
            <Badge variant="secondary" className="text-[10px]">
              {fillerWordsCount} detected
            </Badge>
          </div>
        </div>

        {/* Real-Time Overall AI Coach Nudge */}
        <div className="pt-3 border-t border-border/50 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
              <BrainCircuit className="h-3.5 w-3.5" />
              Real-Time Overall Feedback
            </span>
            {liveCoachFeedback ? (
              <Badge variant="default" className="text-[10px] font-bold">
                Live Score: {liveCoachFeedback.score}%
              </Badge>
            ) : isFetchingLiveCoach ? (
              <Badge variant="outline" className="text-[10px]">Analyzing...</Badge>
            ) : (
              <Badge variant="outline" className="text-[10px] text-muted-foreground">
                {isRecording ? 'Calibrating (10s)' : 'Ready'}
              </Badge>
            )}
          </div>
          {liveCoachFeedback ? (
            <div className="p-2.5 rounded-lg bg-primary/5 border border-primary/20 space-y-1">
              <p className="text-[11px] font-medium text-foreground leading-relaxed">
                {liveCoachFeedback.summary}
              </p>
              {liveCoachFeedback.tip && (
                <p className="text-[10px] text-primary font-semibold leading-snug">
                  Tip: {liveCoachFeedback.tip}
                </p>
              )}
            </div>
          ) : (
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              {isRecording
                ? 'Listening to your speech and tracking gaze & posture to generate live coaching...'
                : 'Start practice to receive live AI feedback on your delivery every 18 seconds.'}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );

  const renderTranscriptCard = () => {
    const liveWordCount = liveTranscript ? liveTranscript.split(/\s+/).filter(Boolean).length : 0;

    return (
      <Card className="border border-border/60 bg-card shadow-xs">
        <CardHeader className="pb-2 border-b border-border/40 flex flex-row items-center justify-between">
          <div className="flex items-center gap-2">
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Live Spoken Transcript
            </CardTitle>
            {isAudioStreaming ? (
              <Badge variant="secondary" className="text-[10px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 py-0 gap-1.5 flex items-center">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-ping inline-block" />
                <span>Listening ({micLevel > 8 ? 'Voice Active' : 'Mic Ready'})</span>
              </Badge>
            ) : (
              <Badge variant="outline" className="text-[10px] text-muted-foreground border-border/40 py-0">
                Mic Idle
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <Badge variant="secondary" className="text-[10px] font-mono font-medium">
              {liveWordCount} words
            </Badge>
            <Badge variant="outline" className="text-[10px] text-emerald-600 dark:text-emerald-400 border-emerald-500/30 bg-emerald-500/5">
              4-Week Launch Pilot
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="p-3 space-y-2">
          {/* Real-Time Mic Input Signal Bar */}
          <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
            <Mic className={`h-3 w-3 shrink-0 ${micLevel > 8 ? 'text-emerald-500' : 'text-muted-foreground'}`} />
            <span className="shrink-0 font-medium">Mic Signal</span>
            <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-75 rounded-full ${
                  micLevel > 15 ? 'bg-emerald-500' : micLevel > 4 ? 'bg-amber-400' : 'bg-slate-400/50'
                }`}
                style={{ width: `${Math.min(100, micLevel)}%` }}
              />
            </div>
            <span className="font-mono w-7 text-right">{micLevel}%</span>
          </div>

          {(micError || sttStatusNote || (isRecording && duration >= 6 && peakMicLevel < 3)) && (
            <div className="px-2.5 py-1.5 rounded bg-amber-500/10 border border-amber-500/30 text-[10px] text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>
                {micError ||
                  (isRecording && duration >= 6 && peakMicLevel < 3
                    ? 'Mic looks quiet or muted — check your microphone selection below or speak closer to the mic.'
                    : sttStatusNote)}
              </span>
            </div>
          )}

          <div 
            ref={transcriptScrollRef}
            className="h-36 overflow-y-auto font-mono text-[11px] text-foreground/90 leading-relaxed bg-muted/20 p-2.5 rounded border border-border/30 scroll-smooth"
          >
            {liveTranscript ? (
              <p className="whitespace-pre-wrap break-words">
                {liveTranscript}
                <span className="inline-block w-1.5 h-3.5 bg-primary ml-1 animate-pulse align-middle" />
              </p>
            ) : (
              <span className="text-muted-foreground italic flex items-center gap-1.5">
                <Mic className="h-3.5 w-3.5 text-primary animate-pulse shrink-0" />
                Start speaking into your microphone. Transcription will stream and auto-scroll here in real-time...
              </span>
            )}
          </div>
        </CardContent>
      </Card>
    );
  };

  const renderPrompterAndPrompt = () => (
    <>
      {/* Custom Teleprompter Box - Compact Studio Bar */}
      {customScript && (
        <div className="p-3 rounded-xl border border-primary/40 bg-card shadow-xs space-y-1.5 animate-in fade-in duration-200">
          <div className="flex items-center justify-between gap-2 border-b border-border/40 pb-1.5">
            <div className="flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5 text-primary" />
              <span className="font-bold text-[11px] uppercase tracking-wider text-foreground">
                Live Teleprompter Notes
              </span>
              <Badge variant="secondary" className="text-[9px] text-primary bg-primary/10 border-primary/20">
                Pro • {userPlan.badgeText}
              </Badge>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="flex items-center border border-border/60 rounded-md overflow-hidden bg-muted/40 h-6">
                <button
                  type="button"
                  onClick={() => setPrompterFontSize(prev => Math.max(prev - 1, 11))}
                  className="px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground hover:text-foreground hover:bg-muted"
                  title="Smaller Font"
                >
                  A-
                </button>
                <span className="text-[10px] px-1 font-mono text-muted-foreground border-x border-border/40">
                  {prompterFontSize}px
                </span>
                <button
                  type="button"
                  onClick={() => setPrompterFontSize(prev => Math.min(prev + 1, 20))}
                  className="px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground hover:text-foreground hover:bg-muted"
                  title="Larger Font"
                >
                  A+
                </button>
              </div>
              <button
                type="button"
                onClick={() => setCustomScript('')}
                className="text-muted-foreground hover:text-foreground p-1 rounded"
                title="Hide Teleprompter"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div 
            className="max-h-24 overflow-y-auto leading-relaxed text-foreground whitespace-pre-line font-medium p-2 rounded bg-muted/30 border border-border/30 select-text"
            style={{ fontSize: `${prompterFontSize}px` }}
          >
            {customScript}
          </div>
        </div>
      )}

      {/* Active Question Bar */}
      {activeQuestion && (
        <div className="p-3 rounded-xl border border-primary/30 bg-primary/5 space-y-1.5 text-xs relative animate-in fade-in duration-200">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-0.5 min-w-0 flex-1">
              <span className="font-semibold text-primary block text-[10px] uppercase tracking-wider">
                Target Scenario Prompt
              </span>
              <p className="text-foreground font-semibold text-xs sm:text-sm leading-snug">
                "{activeQuestion.question}"
              </p>
            </div>
            <button 
              type="button" 
              onClick={() => setActiveQuestion(null)}
              className="text-muted-foreground hover:text-foreground p-1 rounded transition-colors"
              title="Dismiss prompt"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {activeQuestion.outline && activeQuestion.outline.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-primary/15">
              <span className="text-[10px] font-bold text-primary/80 uppercase">Key Points:</span>
              {activeQuestion.outline.map((point, pIdx) => (
                <Badge 
                  key={pIdx} 
                  variant="outline" 
                  className="text-[10px] font-medium border-primary/20 bg-background/60 text-foreground py-0.5 px-2"
                >
                  {point}
                </Badge>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );

  const renderVideoAndControls = () => (
    <div className="space-y-3">
      {/* Responsive Studio Camera Feed */}
      <Card className="border border-border/60 bg-card shadow-xs overflow-hidden">
        <CardContent className="p-2">
          <div className="relative aspect-video max-h-[50vh] sm:max-h-[55vh] w-full bg-black/95 rounded-lg overflow-hidden shadow-inner flex items-center justify-center">
            {webcamError && (
              <div className="p-6 text-center text-xs text-muted-foreground space-y-2">
                <p className="font-semibold text-destructive">Camera Access Required</p>
                <p>Please check browser permissions and allow webcam access.</p>
              </div>
            )}
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-contain"
            />

            {/* Real-Time Live Visual Coaching Banner (Only while recording) */}
            {showSuggestion && isRecording && suggestionMessage && (
              <div className="absolute bottom-4 left-1/2 transform -translate-x-1/2 animate-in slide-in-from-bottom duration-150 z-20 pointer-events-none max-w-[90%]">
                <div className="bg-slate-900/95 text-white border border-white/20 text-xs font-semibold px-4 py-2 rounded-full shadow-2xl flex items-center gap-2 backdrop-blur-md">
                  <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
                  <span>{suggestionMessage}</span>
                </div>
              </div>
            )}

            {isRecording && (
              <div className="absolute top-3 right-3 flex items-center gap-1.5 px-2.5 py-1 bg-destructive text-destructive-foreground rounded-full text-[11px] font-medium shadow-sm z-10">
                <div className="h-2 w-2 rounded-full bg-white animate-pulse" />
                <span>Recording</span>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Practice Control Deck */}
      <Card className="border border-border/60 bg-card shadow-xs">
        <CardContent className="p-3 sm:p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          {!isRecording ? (
            <div className="flex-1 w-full flex flex-col sm:flex-row gap-2.5">
              <div className="flex-1 space-y-1">
                <Label htmlFor="topic-input" className="text-xs font-semibold text-foreground">Practice Topic / Question</Label>
                <Input
                  id="topic-input"
                  placeholder="e.g., Campus Placement HR, System Design, Debate on AI"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="text-xs h-8 sm:h-9"
                />
              </div>
              <div className="w-full sm:w-44 space-y-1">
                <Label htmlFor="speech-lang-select" className="text-xs font-semibold text-foreground flex items-center gap-1">
                  <Globe className="h-3 w-3 text-primary" />
                  <span>Speech Language</span>
                </Label>
                <select
                  id="speech-lang-select"
                  value={speechLang}
                  onChange={(e) => setSpeechLang(e.target.value as 'en-IN' | 'hi-IN' | 'en-US')}
                  className="w-full h-8 sm:h-9 rounded-md border border-input bg-background px-2.5 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="en-IN">English (India)</option>
                  <option value="hi-IN">हिन्दी (Hindi)</option>
                  <option value="en-US">English (US)</option>
                </select>
              </div>
              {audioDevices.length > 0 && (
                <div className="w-full sm:w-44 space-y-1">
                  <Label htmlFor="mic-device-select" className="text-xs font-semibold text-foreground flex items-center gap-1">
                    <Mic className="h-3 w-3 text-primary" />
                    <span>Microphone</span>
                  </Label>
                  <select
                    id="mic-device-select"
                    value={selectedMicId}
                    onChange={(e) => setSelectedMicId(e.target.value)}
                    className="w-full h-8 sm:h-9 rounded-md border border-input bg-background px-2.5 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring truncate"
                  >
                    <option value="">System Default Mic</option>
                    {audioDevices.map((dev) => (
                      <option key={dev.deviceId} value={dev.deviceId}>
                        {dev.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <div className="font-mono text-xl sm:text-2xl font-bold text-foreground">
                {formatTime(duration)}
              </div>
              <div className="text-xs text-muted-foreground truncate max-w-xs">
                Active: <span className="font-semibold text-foreground">{topic || 'Practice Session'}</span>
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
            {!isRecording ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-xs font-semibold gap-1.5 h-8 sm:h-9 flex-1 sm:flex-none"
                  onClick={() => {
                    setWarmupTimer(30);
                    setWarmupPhase('breathing');
                    setIsWarmupOpen(true);
                  }}
                >
                  <Wind className="h-3.5 w-3.5 text-primary" />
                  <span>Warmup (60s)</span>
                </Button>

                <Button
                  size="sm"
                  onClick={handleStart}
                  disabled={!isReady || isModelLoading}
                  className="text-xs font-semibold gap-1.5 min-w-28 h-8 sm:h-9 flex-1 sm:flex-none"
                >
                  <Video className="h-3.5 w-3.5" />
                  <span>Start Practice</span>
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleRetake}
                  className="text-xs font-semibold gap-1.5 h-8 sm:h-9 flex-1 sm:flex-none"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-muted-foreground" />
                  <span>Re-Take</span>
                </Button>

                <Button
                  size="sm"
                  variant="destructive"
                  onClick={handleStop}
                  className="text-xs font-semibold gap-1.5 min-w-28 h-8 sm:h-9 flex-1 sm:flex-none"
                >
                  <Square className="h-3.5 w-3.5" />
                  <span>Complete & Audit</span>
                </Button>
              </>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      
      {/* Login Gate Modal — shown when unauthenticated user clicks Start */}
      {showLoginPrompt && (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <Card className="max-w-md w-full border-2 border-primary/30 shadow-2xl bg-card">
            <CardHeader className="border-b border-border/40 pb-4 text-center">
              <div className="h-14 w-14 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-3">
                <UserPlus className="h-7 w-7 text-primary" />
              </div>
              <CardTitle className="text-lg font-bold text-foreground">Create a Free Account to Practice</CardTitle>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                Your session metrics, progress trajectory, and AI coaching report are saved to your account — so your growth is always tracked.
              </p>
            </CardHeader>
            <CardContent className="p-5 space-y-3">
              <div className="space-y-1.5 text-xs text-muted-foreground">
                {['Eye contact & posture analytics saved', 'Session-by-session progress chart', 'AI coaching report & learning resources', 'Downloadable Communication Certificate'].map((f) => (
                  <div key={f} className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 text-primary shrink-0" />
                    <span>{f}</span>
                  </div>
                ))}
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <Button
                  className="flex-1 text-xs font-semibold h-9 gap-1.5"
                  onClick={() => setLocation('/login?mode=signup')}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Create Free Account
                </Button>
                <Button
                  variant="outline"
                  className="flex-1 text-xs font-semibold h-9 gap-1.5 border-border/60"
                  onClick={() => setLocation('/login')}
                >
                  <LogIn className="h-3.5 w-3.5" />
                  I Already Have an Account
                </Button>
              </div>
              <button
                type="button"
                onClick={() => setShowLoginPrompt(false)}
                className="w-full text-center text-[11px] text-muted-foreground hover:text-foreground pt-1 transition-colors"
              >
                Maybe later — just explore the studio
              </button>
            </CardContent>
          </Card>
        </div>
      )}

      {/* 60-Second Micro-Warmup Modal */}
      {isWarmupOpen && (
        <div className="fixed inset-0 bg-background/85 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <Card className="max-w-lg w-full border-2 border-primary/30 shadow-2xl bg-card">
            <CardHeader className="border-b border-border/40 pb-3 flex flex-row items-center justify-between">
              <div className="flex items-center gap-2">
                <Wind className="h-5 w-5 text-primary" />
                <CardTitle className="text-base font-bold text-foreground">
                  60-Second Anti-Anxiety Warmup
                </CardTitle>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setIsWarmupOpen(false)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="p-6 text-center space-y-6">
              
              {warmupPhase === 'breathing' ? (
                <div className="space-y-4">
                  <Badge variant="outline" className="text-xs border-primary/40 text-primary">
                    Phase 1 of 2: Box Breathing Calibration ({warmupTimer}s)
                  </Badge>
                  <div className="py-6 flex flex-col items-center justify-center">
                    <div className="h-32 w-32 rounded-full border-4 border-primary/40 flex items-center justify-center bg-primary/5 animate-pulse">
                      <span className="text-xl font-bold text-primary">{breathingStep}</span>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Follow the pulse: Inhale (4s) → Hold (4s) → Exhale (4s) → Pause (4s). This actively lowers stage cortisol and slows rapid heart rate.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <Badge variant="outline" className="text-xs border-green-500/40 text-green-600 font-medium">
                    Phase 2 of 2: Vocal Articulation Drills ({warmupTimer}s)
                  </Badge>
                  <div className="p-4 rounded-xl bg-muted/40 border border-border/40 text-left space-y-2">
                    <span className="text-xs font-semibold text-foreground block">Repeat aloud clearly 3 times:</span>
                    <p className="text-sm font-mono text-primary font-bold">1. "Red leather, yellow leather, red leather, yellow leather."</p>
                    <p className="text-sm font-mono text-foreground font-semibold">2. "Specific statistics and strategic solutions."</p>
                    <p className="text-sm font-mono text-muted-foreground font-semibold">3. "Unique New York, unique New York."</p>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Enunciating these phonetic pairs stretches jaw muscles and eliminates speech stutter before speaking.
                  </p>
                </div>
              )}

              <div className="flex gap-2">
                <Button 
                  className="w-full text-xs font-semibold"
                  onClick={() => {
                    setIsWarmupOpen(false);
                    handleStart();
                  }}
                >
                  <Play className="h-3.5 w-3.5 mr-1.5" />
                  <span>I'm Ready — Launch Practice</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Saving Overlay */}
      {isSaving && (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-sm z-50 flex items-center justify-center">
          <div className="bg-card border border-border/80 rounded-xl p-8 shadow-2xl flex flex-col items-center gap-3">
            <Loader2 className="h-10 w-10 animate-spin text-primary" />
            <h3 className="text-base font-semibold text-foreground">Analyzing Performance Data</h3>
            <p className="text-xs text-muted-foreground">Generating comprehensive speech and gaze diagnostics...</p>
          </div>
        </div>
      )}

      <div className="container max-w-7xl mx-auto px-4 py-4 sm:py-6 space-y-3">
        
        {/* Browser Compatibility Alert Banner */}
        {!hasSpeechRecognition && (
          <div className="p-3 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200 flex items-center gap-2.5 text-xs">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Your browser does not natively support continuous speech recognition. For optimal real-time transcription and WPM pacing metrics, we recommend opening VaniDarpan in <strong>Google Chrome</strong>, <strong>Microsoft Edge</strong>, or <strong>Safari</strong>.
            </span>
          </div>
        )}

        {/* Studio Side-by-Side Grid: Video + Controls on Left, Sticky HUD on Right */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
          <div className="lg:col-span-8 space-y-3">
            {renderPrompterAndPrompt()}
            {renderVideoAndControls()}
          </div>

          <div className="lg:col-span-4 space-y-3 lg:sticky lg:top-16">
            {renderMetricsCard()}
            {renderTranscriptCard()}
          </div>
        </div>

      </div>
    </div>
  );
}
