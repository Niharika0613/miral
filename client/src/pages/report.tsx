
import React, { Component, ErrorInfo, ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error?: Error;
}

export class ReportErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Report page error boundary caught error:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="container max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
          <div className="inline-flex items-center justify-center h-12 w-12 rounded-full bg-rose-500/10 text-rose-600 mb-2">
            <Activity className="h-6 w-6" />
          </div>
          <h2 className="text-xl font-bold text-foreground">Session Report Recovery</h2>
          <p className="text-sm text-muted-foreground">
            A temporary issue occurred while rendering this session report. Your recorded session data is safe.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <Button onClick={() => window.location.reload()} size="sm">
              Reload Report
            </Button>
            <Button variant="outline" onClick={() => window.location.href = '/dashboard'} size="sm">
              Return to Dashboard
            </Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// client/src/pages/report.tsx
import { useState, useMemo, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRoute, useLocation, Link } from 'wouter';
import { 
  ArrowLeft, 
  Eye, 
  Clock, 
  MessageSquare, 
  TrendingUp, 
  CheckCircle2, 
  AlertCircle, 
  Activity, 
  Zap, 
  Sparkles, 
  Loader2,
  Printer,
  Shield,
  Download,
  Share2,
  Volume2,
  FileText,
  BookOpen,
  ArrowRight,
  Star,
  X,
  Play,
  Award,
  ExternalLink,
  GraduationCap,
  Check,
  QrCode,
  Copy,
  Lock,
  Edit3,
  Target,
  Lightbulb,
  Compass,
  Flame,
  BarChart3
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { getCurrentUser, getUserProfileMeta } from '@/utils/auth';
import type { Session } from '@shared/schema';

// Safe metric extraction helper
const getConfidence = (s: any): number => Math.round(s?.confidenceScore ?? s?.confidence_score ?? 0);
const getEyeContact = (s: any): number => Math.round(s?.eyeContactPercentage ?? s?.eye_contact_percentage ?? 0);
const getPosture = (s: any): number => Math.round(s?.postureScore ?? s?.posture_score ?? 0);
const getWpm = (s: any): number => Math.round(s?.wordsPerMinute ?? s?.words_per_minute ?? 0);
const getFillers = (s: any): number => Number(s?.fillerWordsCount ?? s?.filler_words_count ?? 0);
const getDuration = (s: any): number => Number(s?.duration ?? 0);

// Intelligent Speech Disfluency, Repetition & Hesitation Detector
export function detectFillersAndHesitations(transcript: string): {
  totalCount: number;
  detectedWords: Array<{ word: string; count: number; type: 'filler' | 'repetition' | 'hesitation' }>;
  highlightPhrases: string[];
} {
  if (!transcript || typeof transcript !== 'string') {
    return { totalCount: 0, detectedWords: [], highlightPhrases: [] };
  }

  const lower = transcript.toLowerCase();
  const detectedMap = new Map<string, { count: number; type: 'filler' | 'repetition' | 'hesitation' }>();

  // 1. Standard English + Hinglish filler crutches
  const standardFillers = [
    'um', 'uh', 'uhm', 'umm', 'uhh', 'er', 'erm', 'ah', 'ahm', 'hmm', 'huh',
    'you know', 'i mean', 'kind of', 'kinda', 'sort of', 'sorta',
    'basically', 'actually', 'literally', 'essentially', 'practically',
    'at the end of the day', 'you see', 'to be honest',
    'so yeah', 'and all that', 'something like that',
    'matlab', 'yaani', 'aur kya', 'hai na', 'achha', 'arey', 'samjhe', 'dekho', 'theek hai',
    'anyway', 'anyways'
  ];

  standardFillers.forEach(filler => {
    const regex = new RegExp(`\\b${filler}\\b`, 'gi');
    const matches = lower.match(regex);
    if (matches && matches.length > 0) {
      detectedMap.set(filler, { count: matches.length, type: 'filler' });
    }
  });

  // 2. Conversational "like" excluding valid idioms ("would like", "looks like", "feel like", etc.)
  const cleanedLike = lower.replace(
    /\b(would|could|should|will|looks|look|looked|seems|seem|feel|feels|felt|something|anything|nothing|just)\s+like\b/gi,
    '__VERB_LIKE__'
  );
  const likeMatches = cleanedLike.match(/\blike\b/gi);
  if (likeMatches && likeMatches.length > 0) {
    detectedMap.set('like', { count: likeMatches.length, type: 'hesitation' });
  }

  // 3. Hesitant "so" / "well" before pauses or repeated
  const soMatches = lower.match(/(?:^|[.,!?]\s*|\s+)(so|well)(?=\s*,|\s*\.\.\.|\s+\1\b)/gi);
  if (soMatches && soMatches.length > 0) {
    detectedMap.set('so/well pause', { count: soMatches.length, type: 'hesitation' });
  }

  // 4. Hindi Devanagari fillers
  const hindiFillers = ['मतलब', 'यानी', 'अच्छा', 'देखो', 'सुनिए', 'ठीक है', 'हूँ', 'उम', 'अरे'];
  hindiFillers.forEach(hf => {
    const hMatches = transcript.match(new RegExp(`(?:^|\\s)${hf}(?=$|\\s|[।,.?!])`, 'g'));
    if (hMatches && hMatches.length > 0) {
      detectedMap.set(hf, { count: hMatches.length, type: 'filler' });
    }
  });

  // 5. Stutter / Word Repetition disfluency: e.g. "I I", "and and"
  const wordRepetitionRegex = /\b([a-zA-Z]{2,}|i)\s+\1\b/gi;
  let repMatch: RegExpExecArray | null;
  while ((repMatch = wordRepetitionRegex.exec(lower)) !== null) {
    const repWord = `${repMatch[1]} ${repMatch[1]}`;
    const existing = detectedMap.get(repWord)?.count || 0;
    detectedMap.set(repWord, { count: existing + 1, type: 'repetition' });
  }

  let totalCount = 0;
  const detectedWords: Array<{ word: string; count: number; type: 'filler' | 'repetition' | 'hesitation' }> = [];
  const highlightPhrases: string[] = [];

  detectedMap.forEach((val, word) => {
    totalCount += val.count;
    detectedWords.push({ word, count: val.count, type: val.type });
    highlightPhrases.push(`"${word}"`);
  });

  return { totalCount, detectedWords, highlightPhrases };
}

interface PolishResponse {
  polished_version: string;
  enhanced_response?: string;
  key_upgrades: string[];
  detected_phrases: DetectedPhraseItem[];
  alternative_words?: AlternativeWordItem[];
  scenario_power_words?: ScenarioPowerWordItem[];
  tactical_model_phrase?: string;
  tactical_steps?: Array<{ label: string; detail: string }>;
  scenario_category?: ScenarioCategory;
  ai_powered?: boolean;
  model_used?: string;
}

interface AICoachSectionProps {
  session: Session;
  transcriptAnalysis?: {
    totalCount: number;
    detectedWords: Array<{ word: string; count: number; type: 'filler' | 'repetition' | 'hesitation' }>;
    highlightPhrases: string[];
  };
  polishData?: PolishResponse | null;
  isPolishing?: boolean;
}

type ScenarioCategory =
  | 'educator'
  | 'technical'
  | 'interview'
  | 'debate'
  | 'pitch'
  | 'leadership'
  | 'speaking'
  | 'general';

function detectScenarioCategory(
  topic?: string | null,
  targetRole?: string | null,
  accountTrack?: string | null
): ScenarioCategory {
  const candidates = [topic || '', `${targetRole || ''} ${accountTrack || ''}`];
  for (let i = 0; i < candidates.length; i++) {
    const lower = candidates[i].toLowerCase();
    if (!lower.trim()) continue;
    if (i === 1 && /\b(faculty|educator|professor|trainer|academic)\b/.test(lower)) {
      return 'educator';
    }
    if (/\b(professor|faculty|lecturer|teacher|teaching|classroom|pedagogy|academic|convocation|hod|dean|seminar|welcome address)\b/.test(lower)) {
      return 'educator';
    }
    if (/\b(debate|motion|mun|gd|group discussion|roundtable|rebuttal|extempore|panel discussion)\b/.test(lower)) {
      return 'debate';
    }
    if (/\b(viva|capstone|system design|coding|software engineering|architecture|backend|frontend|technical interview|technical round|sde|algorithm|devops|database)\b/.test(lower)) {
      return 'technical';
    }
    if (/\b(pitch|startup|investor|demo day|founder|sales|client|negotiation|hackathon|fundraising)\b/.test(lower)) {
      return 'pitch';
    }
    if (/\b(leadership|management|manager|product manager|pm case|executive brief|townhall|stakeholder|strategy|director|team lead)\b/.test(lower)) {
      return 'leadership';
    }
    if (/\b(hr|interview|self-intro|self introduction|placement|behavioral|behavioural|campus|recruiter|hiring)\b/.test(lower)) {
      return 'interview';
    }
    if (/\b(keynote|public speaking|speech|welcome|farewell|assembly|storytelling|presentation|anchor|emcee|toast|elocution)\b/.test(lower)) {
      return 'speaking';
    }
  }
  return 'general';
}

interface ScenarioBenchmarkSpec {
  trackLabel: string;
  targetEye: number;
  targetPosture: number;
  wpmMin: number;
  wpmMax: number;
  maxFillersPerMin: number;
  targetConfidence: number;
  rationale: string;
}

function getScenarioBenchmarks(category: ScenarioCategory, durationSec: number): ScenarioBenchmarkSpec & { maxFillersAllowed: number } {
  const specs: Record<ScenarioCategory, ScenarioBenchmarkSpec> = {
    educator: {
      trackLabel: 'Faculty Lecture, Teaching & Academic Seminar',
      targetEye: 75,
      targetPosture: 78,
      wpmMin: 115,
      wpmMax: 142,
      maxFillersPerMin: 1.0,
      targetConfidence: 78,
      rationale: 'Academic talks and faculty lectures maximize student comprehension at a calm 115-142 WPM with intuitive framing and steady room/camera scan.',
    },
    debate: {
      trackLabel: 'Debate, MUN & Group Discussion',
      targetEye: 75,
      targetPosture: 80,
      wpmMin: 135,
      wpmMax: 162,
      maxFillersPerMin: 1.5,
      targetConfidence: 78,
      rationale: 'Debates reward persuasive energy (135-162 WPM), unshakeable upright posture, and steady eye contact through rebuttals.',
    },
    speaking: {
      trackLabel: 'Public Speaking, Keynote & Stage Address',
      targetEye: 75,
      targetPosture: 80,
      wpmMin: 120,
      wpmMax: 145,
      maxFillersPerMin: 1.0,
      targetConfidence: 78,
      rationale: 'Speeches and stage addresses carry maximum gravitas at 120-145 WPM with intentional 1-second pauses and open stance.',
    },
    pitch: {
      trackLabel: 'Startup Pitch & Persuasion',
      targetEye: 80,
      targetPosture: 80,
      wpmMin: 138,
      wpmMax: 165,
      maxFillersPerMin: 1.0,
      targetConfidence: 82,
      rationale: 'Short pitches leave zero room for hesitation glitches; strong visual lock (80%+) and crisp pace build instant trust.',
    },
    leadership: {
      trackLabel: 'Leadership, Management & Product Strategy',
      targetEye: 78,
      targetPosture: 80,
      wpmMin: 125,
      wpmMax: 150,
      maxFillersPerMin: 1.2,
      targetConfidence: 80,
      rationale: 'Leadership briefings pair bottom-line-up-front clarity with measured 125-150 WPM pacing and composed posture.',
    },
    interview: {
      trackLabel: 'HR, Admissions & Placement Interview',
      targetEye: 75,
      targetPosture: 75,
      wpmMin: 130,
      wpmMax: 155,
      maxFillersPerMin: 1.5,
      targetConfidence: 76,
      rationale: 'Interviewers evaluate warm conversational clarity (130-155 WPM) paired with consistent webcam lens engagement.',
    },
    technical: {
      trackLabel: 'Technical Viva & Architecture Defense',
      targetEye: 70,
      targetPosture: 75,
      wpmMin: 122,
      wpmMax: 150,
      maxFillersPerMin: 1.5,
      targetConfidence: 76,
      rationale: 'Complex technical reasoning is clearest at a controlled 122-150 WPM so listeners can follow engineering trade-offs.',
    },
    general: {
      trackLabel: 'Universal Communication & Fluency',
      targetEye: 75,
      targetPosture: 75,
      wpmMin: 125,
      wpmMax: 155,
      maxFillersPerMin: 1.5,
      targetConfidence: 75,
      rationale: 'Effective everyday communication balances natural camera connection with calm, filler-light phrasing.',
    },
  };
  const spec = specs[category] || specs.general;
  const mins = Math.max(0.5, (durationSec || 30) / 60);
  const maxFillersAllowed = Math.max(1, Math.round(mins * spec.maxFillersPerMin));
  return { ...spec, maxFillersAllowed };
}

function getDefaultRoleTips(category: ScenarioCategory): string[] {
  const map: Record<ScenarioCategory, string[]> = {
    educator: [
      'Open complex explanations with a 1-sentence intuitive analogy before introducing formal definitions.',
      'Pause 1-2 seconds after core rules or questions so learners absorb ideas naturally.',
    ],
    technical: [
      'Structure technical answers with PREP: Point -> Engineering Reason -> Trade-off Example -> Outcome.',
      'State WHY each layer or stack component was chosen over alternatives rather than listing names.',
    ],
    interview: [
      'Spend 55%+ of STAR examples on actions YOU personally led and one quantified result.',
      'Start answers with a 1-sentence headline directly addressing the question before details.',
    ],
    debate: [
      'State an unambiguous stance in the first 10 seconds backed by a real-world precedent.',
      'Acknowledge the strongest opposing point cleanly before explaining why your side holds greater weight.',
    ],
    pitch: [
      'Lead with who feels urgent friction today before describing features or technology.',
      'Lock 80%+ camera gaze across your final milestone ask instead of trailing off.',
    ],
    leadership: [
      'Lead briefings with BLUF (Bottom Line Up Front), then group supporting rationale into two or three pillars.',
      'Name constraints, trade-offs, and concrete next-step owners clearly.',
    ],
    speaking: [
      'Open with a vivid contrast or question for the room rather than routine pleasantries alone.',
      'Slow slightly before your closing takeaway and hold 1 silent second for emphasis.',
    ],
    general: [
      'State your central point in one crisp sentence before adding supporting background.',
      'Trade crutch fillers ("um", "like", "basically") for a quiet 1-second breath between thoughts.',
    ],
  };
  return map[category] || map.general;
}

function AICoachSection({ session, transcriptAnalysis: externalAnalysis, polishData, isPolishing }: AICoachSectionProps) {
  const topic = session.topic || 'General Speech Practice';
  const eye = getEyeContact(session);
  const posture = getPosture(session);
  const wpm = getWpm(session);
  const duration = getDuration(session);
  const transcript = (session.transcript || '').trim();
  const lowerTranscript = transcript.toLowerCase();
  const wordsCount = transcript.split(/\s+/).filter(Boolean).length;

  const analysis = useMemo(() => {
    return externalAnalysis || detectFillersAndHesitations(transcript);
  }, [externalAnalysis, transcript]);

  const storedFillers = getFillers(session);
  const fillers = Math.max(storedFillers, analysis.totalCount);
  const userMeta = getUserProfileMeta(getCurrentUser()?.id);
  const scenarioCategory = useMemo(
    () => detectScenarioCategory(topic, userMeta?.targetRole, userMeta?.accountTrack),
    [topic, userMeta?.targetRole, userMeta?.accountTrack]
  );
  const scenarioBenchmarks = useMemo(
    () => getScenarioBenchmarks(scenarioCategory, duration),
    [scenarioCategory, duration]
  );

  // Scenario Tactical Structure (dynamic AI steps & speech-grounded phrasing first; zero unrelated fake project lines)
  const scenarioBlueprint = useMemo(() => {
    const aiSteps = Array.isArray(polishData?.tactical_steps) && polishData!.tactical_steps.length >= 3
      ? polishData!.tactical_steps
      : null;

    const aiModelPhrase = (polishData?.tactical_model_phrase || '').trim();
    const enhancedLead = (polishData?.enhanced_response || '').trim()
      ? (polishData!.enhanced_response!.split(/(?<=[.!?])\s+/).slice(0, 2).join(' '))
      : '';

    const dynamicPhrase = aiModelPhrase || enhancedLead;

    if (scenarioCategory === 'educator') {
      return {
        badge: "Faculty Lecture & Academic Pedagogy Track",
        frameworkTitle: "Intuition -> Concept -> Illustration -> Check-In Blueprint",
        description: "High-clarity educators anchor abstract material with everyday intuition, calm comprehension pacing, and reflective questions:",
        steps: aiSteps || [
          { label: "1. Intuitive Hook", detail: "Spark curiosity with a 1-sentence real problem or campus analogy before definitions." },
          { label: "2. Scaffolded Core", detail: "Break core principles into two or three clear logical steps without jargon overload." },
          { label: "3. Concrete Example", detail: "Connect theory immediately to an everyday phenomenon, diagram, or practical case." },
          { label: "4. Check-In Pause", detail: "Pause 1-2 seconds after key formulas and pose one thinking prompt to engage listeners." },
        ],
        goldenPhrase: dynamicPhrase || `Structure Pattern: "[Intuitive Problem] -> [2-3 Core Principles] -> [Practical Classroom Example] -> [Reflective Question]."`,
        isAiPhrase: Boolean(dynamicPhrase),
        executiveTip: "Maintain 115-142 WPM during dense explanations so listeners can take notes while staying connected to your voice."
      };
    } else if (scenarioCategory === 'leadership') {
      return {
        badge: "Leadership, Product & Management Track",
        frameworkTitle: "BLUF Executive Framing (Decision -> Rationale -> Risk -> Owner)",
        description: "Decision-makers build immediate alignment by stating conclusions upfront, surfacing constraints, and assigning owners:",
        steps: aiSteps || [
          { label: "1. Bottom Line Up Front", detail: "State the core recommendation, goal, or trade-off in your opening sentence." },
          { label: "2. Strategic Pillars", detail: "Back your recommendation with two to three crisp evidence pillars." },
          { label: "3. Constraints & Risk", detail: "Acknowledge realistic execution risks or resource trade-offs proactively." },
          { label: "4. Decision & Owner", detail: "Close by specifying next checkpoints, owners, and success criteria." },
        ],
        goldenPhrase: dynamicPhrase || `Structure Pattern: "[Recommended Decision] -> [2 Supporting Pillars + Data] -> [Mitigated Risk] -> [Next Owner & Date]."`,
        isAiPhrase: Boolean(dynamicPhrase),
        executiveTip: "Keep pacing composed at 125-150 WPM and avoid burying the core decision at the end of background context."
      };
    } else if (scenarioCategory === 'interview') {
      return {
        badge: "Interview & Personal Narrative Track",
        frameworkTitle: "Structured Narrative & Evidence Blueprint (Context → Action → Result)",
        description: "Evaluators reward clear structure, personal accountability, and calm phrasing tailored to your practiced topic:",
        steps: aiSteps || [
          { label: "1. Clean Opening", detail: "Open with a concise headline summary before diving into background details." },
          { label: "2. Core Background", detail: "State your primary domain, role, or academic milestone directly." },
          { label: "3. Concrete Evidence", detail: "Anchor claims with one specific project, decision, or challenge you owned." },
          { label: "4. Forward Purpose", detail: "Close by tying your strengths directly to the topic or role ahead." },
        ],
        goldenPhrase: dynamicPhrase || `Structure Pattern: "[Your Core Focus / Strength] → [Specific Action You Led] → [Tangible Outcome & Learning]."`,
        isAiPhrase: Boolean(dynamicPhrase),
        executiveTip: "Avoid passive openings or trailing off mid-thought. Maintain 130–155 WPM and swap crutch fillers for 1-second silent pauses."
      };
    } else if (scenarioCategory === 'technical') {
      return {
        badge: "Technical Viva & System Defense Track",
        frameworkTitle: "System Flow, Design Choices & Privacy/Edge-Case Framework",
        description: "Strong technical walkthroughs connect your high-level purpose, component pipeline, and core engineering reasoning clearly:",
        steps: aiSteps || [
          { label: "1. Purpose & Flow", detail: "State what your project solves and trace the end-to-end user/data flow clearly." },
          { label: "2. Stack Rationale", detail: "Explain why each core tool/API fits your requirement instead of merely listing names." },
          { label: "3. Constraints & Security", detail: "Highlight data privacy, reliability, or edge cases handled in your design." },
          { label: "4. Closing Outcome", detail: "Summarize how the architecture delivers value smoothly to the end user." },
        ],
        goldenPhrase: dynamicPhrase || `Structure Pattern: "[Problem Solved] → [End-to-End Component Pipeline] → [Key Privacy / Performance Choice] → [User Outcome]."`,
        isAiPhrase: Boolean(dynamicPhrase),
        executiveTip: "Connect technologies with 'because / so that' logic—explain WHY each component is there rather than reading a flat list."
      };
    } else if (scenarioCategory === 'debate') {
      return {
        badge: "Debate, MUN & Group Discussion Track",
        frameworkTitle: "Stance, Claim, Evidence & Rebuttal (SCER) Framework",
        description: "Winning debaters and panelists stand out through structured logic, grounded examples, and poised rebuttal:",
        steps: aiSteps || [
          { label: "1. Decisive Stance", detail: "Declare clearly where you stand on the motion in your opening two sentences." },
          { label: "2. Core Pillars", detail: "Present two distinct reasoning angles (e.g., practical impact + ethical safeguard)." },
          { label: "3. Grounded Example", detail: "Back each claim with a real precedent, policy trend, or observable outcome." },
          { label: "4. Preempt Counter", detail: "Address the strongest opposing view respectfully and explain why your point stands." },
        ],
        goldenPhrase: dynamicPhrase || `Structure Pattern: "[Clear Stance on Motion] → [Core Causal Reasoning + Real Example] → [Why Opposing Harm Matters Less / How Safeguards Fix It]."`,
        isAiPhrase: Boolean(dynamicPhrase),
        executiveTip: "Replace tentative qualifiers ('I think maybe', 'in my point of view') with decisive bridges ('The critical impact here is…')."
      };
    } else if (scenarioCategory === 'pitch') {
      return {
        badge: "Pitch & Persuasion Track",
        frameworkTitle: "Hook, Pain, Solution & Call-to-Action Framework",
        description: "Capture attention in the first 15 seconds by pairing a real pain point with your distinctive approach and next step:",
        steps: aiSteps || [
          { label: "1. Clear Hook", detail: "Open with the exact real-world friction your audience recognizes immediately." },
          { label: "2. Core Solution", detail: "Explain in one clear sentence how your approach removes that friction." },
          { label: "3. Proof & Value", detail: "Back your solution with real capabilities, early feedback, or measurable gains." },
          { label: "4. Clear Next Step", detail: "End with an explicit, confident close instead of trailing off." },
        ],
        goldenPhrase: dynamicPhrase || `Structure Pattern: "[Who Experiences the Pain] → [How Your Solution Works] → [Why It Wins Now] → [Clear Closing Call]."`,
        isAiPhrase: Boolean(dynamicPhrase),
        executiveTip: "Never end with 'that is all, thank you'. Land your closing statement with steady lens gaze."
      };
    } else {
      return {
        badge: "Public Speaking & Storytelling Track",
        frameworkTitle: "The Rule of Three & Deliberate Pause Framework",
        description: "Memorable speeches open with a relatable hook, group ideas into three clean takeaways, and use calm pauses for emphasis:",
        steps: aiSteps || [
          { label: "1. Engaging Hook", detail: "Start with a relatable question, contrast, or story tied directly to your topic." },
          { label: "2. Three Clear Pillars", detail: "Organize thoughts into three easy-to-follow ideas with clean transitions." },
          { label: "3. Intentional Pauses", detail: "Pause for 1 full second before important takeaways so ideas sink in." },
          { label: "4. Memorable Close", detail: "Circle back to your opening theme for a composed, confident finish." },
        ],
        goldenPhrase: dynamicPhrase || `Structure Pattern: "[Relatable Hook on Topic] → [2–3 Concrete Supporting Points] → [Resolute Takeaway Line]."`,
        isAiPhrase: Boolean(dynamicPhrase),
        executiveTip: "Swap filler words ('um', 'like', 'basically') for a silent breath—silence signals poise and authority."
      };
    }
  }, [scenarioCategory, polishData]);

  // Multi-Modal Diagnostics (100% Scenario-Calibrated — never leaks interview assumptions into debates or speeches)
  const diagnostics = useMemo(() => {
    const scenarioNameMap: Record<ScenarioCategory, string> = {
      educator: 'lectures and teaching talks',
      debate: 'debates and discussions',
      speaking: 'speeches and presentations',
      pitch: 'pitches and persuasion talks',
      leadership: 'leadership briefings and reviews',
      interview: 'interviews',
      technical: 'technical explanations',
      general: 'speaking sessions',
    };
    const scenarioContext = scenarioNameMap[scenarioCategory];

    // 1. Visual presence
    let presenceText = "";
    let presenceStatus = "";
    if (eye >= scenarioBenchmarks.targetEye && posture >= scenarioBenchmarks.targetPosture) {
      presenceText = `Strong visual command on "${topic}". Holding ${eye}% camera gaze (target ${scenarioBenchmarks.targetEye}%+) with ${posture}% upright posture builds immediate listener trust.`;
      presenceStatus = "On Target";
    } else if (eye < scenarioBenchmarks.targetEye) {
      presenceText = `Camera gaze measured at ${eye}% vs the ${scenarioBenchmarks.targetEye}%+ target for ${scenarioContext}. Looking away from notes or down at your desk breaks audience connection—keep notes beside your lens rather than in your lap.`;
      presenceStatus = "Below Target";
    } else if (posture < scenarioBenchmarks.targetPosture) {
      presenceText = `Spinal alignment measured at ${posture}% vs the ${scenarioBenchmarks.targetPosture}%+ target. Slouching restricts breath support and lowers vocal energy; keep shoulders open and balanced.`;
      presenceStatus = "Posture Adjustment";
    } else {
      presenceText = `Balanced visual presence (${eye}% gaze, ${posture}% posture). Push gaze toward ${scenarioBenchmarks.targetEye}%+ on your next run for maximum authority.`;
      presenceStatus = "Composed";
    }

    // 2. Vocal cadence
    let deliveryText = "";
    let deliveryStatus = "";
    if (wpm === 0) {
      deliveryText = `No continuous vocal pace detected (0 WPM). Confirm microphone access is active and speak clearly near your mic.`;
      deliveryStatus = "Audio Check";
    } else if (wpm >= scenarioBenchmarks.wpmMin && wpm <= scenarioBenchmarks.wpmMax) {
      deliveryText = `Optimal ${wpm} WPM for ${scenarioContext} (target ${scenarioBenchmarks.wpmMin}–${scenarioBenchmarks.wpmMax} WPM). Listeners can follow your points effortlessly without rushing.`;
      deliveryStatus = "Optimal Pace";
    } else if (wpm < scenarioBenchmarks.wpmMin) {
      deliveryText = `Recorded pace was ${wpm} WPM, below the ${scenarioBenchmarks.wpmMin}–${scenarioBenchmarks.wpmMax} WPM sweet spot for ${scenarioContext}. Tighten pauses between phrases to keep momentum strong.`;
      deliveryStatus = "Pacing Boost Needed";
    } else {
      deliveryText = `Recorded pace was rapid at ${wpm} WPM (recommended: ${scenarioBenchmarks.wpmMin}–${scenarioBenchmarks.wpmMax} WPM). Slow down slightly after big claims so key arguments sink in.`;
      deliveryStatus = "Slightly Fast";
    }

    // 3. Articulation & fillers
    let clarityText = "";
    let clarityStatus = "";
    const safeHighlights = Array.isArray(analysis?.highlightPhrases) ? analysis.highlightPhrases : [];
    const safeDetected = Array.isArray(analysis?.detectedWords) ? analysis.detectedWords : [];

    if (wordsCount < 8 || wpm <= 0) {
      clarityText = `Only ${wordsCount} spoken word(s) were captured (${wpm} WPM). Speak continuously for 15+ seconds so fluency and fillers can be scored cleanly.`;
      clarityStatus = "Insufficient Audio";
    } else if (fillers === 0) {
      clarityText = `Zero filler words detected across ${wordsCount} spoken words (target ceiling: ≤${scenarioBenchmarks.maxFillersAllowed}). Very crisp vocal discipline.`;
      clarityStatus = "Disciplined";
    } else if (fillers <= scenarioBenchmarks.maxFillersAllowed) {
      const sample = safeHighlights.slice(0, 2).join(', ');
      clarityText = `Within session limit (${fillers} vs ≤${scenarioBenchmarks.maxFillersAllowed} max)${sample ? `: ${sample}` : ''}. Smooth out those final micro-hesitations with a silent breath.`;
      clarityStatus = "Strong Fluency";
    } else {
      const sample = safeHighlights.slice(0, 3).join(', ');
      clarityText = `Detected ${fillers} filler / hesitation moment(s) (target ≤${scenarioBenchmarks.maxFillersAllowed})${sample ? ` — notably ${sample}` : ''}. Swap each crutch word for a calm 1-second pause.`;
      clarityStatus = "Hesitations Noted";
    }

    // 4. Scenario-aware Action drill
    let drillTitle = "";
    let drillDescription = "";
    if (wordsCount < 30 && duration >= 25) {
      if (scenarioCategory === 'educator') {
        drillTitle = "The 45-Second Concept & Example Drill";
        drillDescription = `Teach "${topic}" in 3 clear beats: (1) Intuitive everyday hook, (2) Core rule at 115-142 WPM, (3) One check-in question for students.`;
      } else if (scenarioCategory === 'debate') {
        drillTitle = "The 3-Sentence Stance & Proof Drill";
        drillDescription = `Re-record your point on "${topic}" using 3 tight sentences: (1) Clear Stance on the motion, (2) Real-world Example/Data point, (3) Why the counter-side misses the bigger risk.`;
      } else if (scenarioCategory === 'technical') {
        drillTitle = "The PREP Trade-Off Walkthrough Drill";
        drillDescription = `Explain "${topic}" via Point -> System Flow -> Why this stack/trade-off beats alternatives -> Outcome in 4 crisp sentences.`;
      } else if (scenarioCategory === 'leadership') {
        drillTitle = "The BLUF Executive Summary Drill";
        drillDescription = `Deliver "${topic}" starting with your final recommendation in sentence 1, then two supporting facts and the concrete owner.`;
      } else if (scenarioCategory === 'interview') {
        drillTitle = "The 60-Second Structured Story Drill";
        drillDescription = "Re-record using Context → Action → Measurable Outcome in 3 clear sentences without wandering into filler phrases.";
      } else {
        drillTitle = "The 3-Point Idea Expansion Drill";
        drillDescription = `Speak for 45+ seconds on "${topic}" with an opening hook, two concrete supporting examples, and one confident closing takeaway.`;
      }
    } else if (fillers > scenarioBenchmarks.maxFillersAllowed || safeDetected.some(d => d && d.type === 'repetition')) {
      drillTitle = "The Silent-Pause Replacement Drill";
      drillDescription = `Re-record your first 30 seconds on "${topic}": every time your brain wants to say "like", "basically", or "um", close your lips for 1 silent second before delivering the next phrase.`;
    } else if (eye < scenarioBenchmarks.targetEye) {
      drillTitle = "The Lens-Anchor Focus Drill";
      drillDescription = `Place a small sticky note right beside your camera lens with 3 keyword bullets (not full sentences). Lock at least ${scenarioBenchmarks.targetEye}%+ gaze directly onto the lens throughout.`;
    } else if (wpm < scenarioBenchmarks.wpmMin && wpm > 0) {
      drillTitle = `Target-${scenarioBenchmarks.wpmMin} WPM Momentum Drill`;
      drillDescription = `Read your enhanced version aloud smoothly at ${scenarioBenchmarks.wpmMin}–${scenarioBenchmarks.wpmMax} WPM, connecting clauses cleanly without mid-sentence stalls.`;
    } else {
      drillTitle = "The High-Impact Closer Drill";
      drillDescription = `Deliver your final 2 sentences on "${topic}" with upright posture (${scenarioBenchmarks.targetPosture}%+) and a crisp closing statement instead of trailing off.`;
    }

    return {
      presence: { title: "Visual Connection & Camera Gaze", text: presenceText, status: presenceStatus },
      delivery: { title: "Vocal Cadence & Speaking Velocity", text: deliveryText, status: deliveryStatus },
      clarity: { title: "Articulation & Hesitation Control", text: clarityText, status: clarityStatus },
      drill: { title: drillTitle, description: drillDescription }
    };
  }, [topic, eye, posture, wpm, fillers, wordsCount, duration, analysis, scenarioCategory, scenarioBenchmarks]);

  // Strictly data-driven Strengths from real session AI output + role-calibrated telemetry (deduplicated)
  const strengthsList = useMemo(() => {
    const rawStrengths = Array.isArray((session as any)?.strengths)
      ? (session as any).strengths.filter((s: string) => s && !s.toLowerCase().includes('completed the practice session'))
      : [];
    const seen = new Set<string>();
    const list: string[] = [];
    for (const item of rawStrengths) {
      const norm = String(item).trim().toLowerCase();
      if (norm && !seen.has(norm)) {
        seen.add(norm);
        list.push(String(item).trim());
      }
    }

    if (list.length === 0) {
      if (eye >= scenarioBenchmarks.targetEye) {
        list.push(`Camera Engagement: Held ${eye}% lens gaze (benchmark ${scenarioBenchmarks.targetEye}%+) for ${scenarioBenchmarks.trackLabel}.`);
      }
      if (posture >= scenarioBenchmarks.targetPosture) {
        list.push(`Composed Alignment: Upright stance (${posture}%) supported clear projection.`);
      }
      if (wordsCount >= 12 && fillers === 0 && wpm > 0) {
        list.push(`Verbal Discipline: Zero filler words across ${wordsCount} spoken words on "${topic}".`);
      }
      if (wpm >= scenarioBenchmarks.wpmMin && wpm <= scenarioBenchmarks.wpmMax && wordsCount >= 12) {
        list.push(`Role-Matched Cadence: ${wpm} WPM landed cleanly inside ${scenarioBenchmarks.wpmMin}-${scenarioBenchmarks.wpmMax} WPM for ${scenarioBenchmarks.trackLabel}.`);
      }
      if (list.length === 0) {
        list.push(`Calibrated ${duration}s practice audit completed for ${scenarioBenchmarks.trackLabel}.`);
      }
    }
    return list.slice(0, 3);
  }, [session, topic, eye, posture, wpm, fillers, wordsCount, duration, scenarioBenchmarks]);

  // Strictly data-driven Refinements calibrated to the practiced role (zero leftover interview defaults)
  const improvementsList = useMemo(() => {
    const rawImprovements = Array.isArray((session as any)?.improvements)
      ? (session as any).improvements.filter((s: string) => s && !s.toLowerCase().includes('keep practicing to improve'))
      : [];
    const seen = new Set<string>();
    const list: string[] = [];
    for (const item of rawImprovements) {
      const norm = String(item).trim().toLowerCase();
      if (norm && !seen.has(norm)) {
        seen.add(norm);
        list.push(String(item).trim());
      }
    }

    if (list.length === 0) {
      if (wordsCount < 8 || wpm <= 0) {
        list.push(`Audio Capture Check: Only ${wordsCount} word(s) transcribed on "${topic}". Speak 20+ seconds near the mic.`);
      }
      if (fillers > scenarioBenchmarks.maxFillersAllowed) {
        const safeHighlights = Array.isArray(analysis?.highlightPhrases) ? analysis.highlightPhrases : [];
        const sample = safeHighlights.slice(0, 3).join(', ');
        list.push(`Hesitation Control: Detected ${fillers} filler/hesitation moment(s)${sample ? ` (${sample})` : ''}; swap for a 1s pause.`);
      }
      if (wpm > 0 && wpm < scenarioBenchmarks.wpmMin && wordsCount >= 12) {
        list.push(`Pace Calibration: Measured ${wpm} WPM vs ${scenarioBenchmarks.wpmMin}-${scenarioBenchmarks.wpmMax} WPM target for ${scenarioBenchmarks.trackLabel}.`);
      } else if (wpm > scenarioBenchmarks.wpmMax) {
        list.push(`Slow Down After Claims: Measured ${wpm} WPM vs ${scenarioBenchmarks.wpmMin}-${scenarioBenchmarks.wpmMax} WPM ceiling for ${scenarioBenchmarks.trackLabel}.`);
      }
      if (eye < scenarioBenchmarks.targetEye) {
        list.push(`Lens Focus: Measured ${eye}% vs ${scenarioBenchmarks.targetEye}%+ goal for ${scenarioBenchmarks.trackLabel}.`);
      }
      if (posture < scenarioBenchmarks.targetPosture) {
        list.push(`Posture Alignment: Measured ${posture}% vs ${scenarioBenchmarks.targetPosture}%+ target; keep shoulders squared.`);
      }
      if (list.length === 0) {
        list.push(getDefaultRoleTips(scenarioCategory)[0]);
      }
    }
    return list.slice(0, 4);
  }, [session, topic, eye, posture, wpm, fillers, wordsCount, analysis, scenarioBenchmarks, scenarioCategory]);

  return (
    <div className="space-y-4">
      {/* 1. Scenario-Specific Master Blueprint Card */}
      <Card className="border border-indigo-500/30 bg-gradient-to-br from-indigo-500/[0.04] via-card to-card shadow-xs">
        <CardHeader className="pb-3 border-b border-border/40">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Target className="h-5 w-5 text-indigo-500 shrink-0" />
              <div>
                <CardTitle className="text-sm font-bold text-foreground">
                  {scenarioBlueprint.frameworkTitle}
                </CardTitle>
                <span className="text-[11px] text-muted-foreground block">
                  AI Tactical Playbook calibrated for: <span className="text-foreground font-semibold">{topic}</span>
                </span>
              </div>
            </div>
            <Badge variant="secondary" className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 border-indigo-500/20 w-fit">
              {scenarioBlueprint.badge}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="p-4 sm:p-5 space-y-4">
          <p className="text-xs text-muted-foreground leading-relaxed">
            {scenarioBlueprint.description}
          </p>

          {/* 4 Execution Steps */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
            {scenarioBlueprint.steps.map((step, idx) => (
              <div key={idx} className="p-3 rounded-lg bg-muted/30 border border-border/40 space-y-1">
                <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 block">{step.label}</span>
                <p className="text-[11px] text-muted-foreground leading-relaxed">{step.detail}</p>
              </div>
            ))}
          </div>

          {/* Golden Executive Phrasing Example */}
          <div className="p-3.5 rounded-lg bg-indigo-500/[0.06] border border-indigo-500/20 space-y-1.5">
            <div className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 text-[11px] font-bold uppercase tracking-wider">
              <Sparkles className="h-3.5 w-3.5" />
              <span>
                {scenarioBlueprint.isAiPhrase
                  ? 'High-Impact Opening / Phrasing Built From Your Session'
                  : 'Delivery Structural Pattern Guide'}
              </span>
            </div>
            {isPolishing && !scenarioBlueprint.isAiPhrase ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground py-1">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-500" />
                <span>Generating topic- & speech-tailored opening model...</span>
              </div>
            ) : (
              <p className="text-xs font-mono text-foreground/90 leading-relaxed">
                {scenarioBlueprint.goldenPhrase}
              </p>
            )}
            <p className="text-[11px] text-muted-foreground pt-1 border-t border-indigo-500/10">
              <strong className="text-foreground">Executive Tip:</strong> {scenarioBlueprint.executiveTip}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* 2. Multi-Modal Vision & Speech Diagnostics */}
      <Card className="border border-border/60 shadow-xs bg-card">
        <CardHeader className="border-b border-border/40 pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" />
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-foreground">
                Multi-Modal Diagnostic Audit
              </CardTitle>
            </div>
            <Badge variant="outline" className="text-[10px] border-primary/30 text-primary">
              Webcam & Audio Analysis
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-lg bg-muted/20 border border-border/40 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">{diagnostics.presence.title}</span>
              <Badge variant="secondary" className="text-[10px]">{diagnostics.presence.status}</Badge>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">{diagnostics.presence.text}</p>
          </div>

          <div className="p-3.5 rounded-lg bg-muted/20 border border-border/40 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">{diagnostics.delivery.title}</span>
              <Badge variant="secondary" className="text-[10px]">{diagnostics.delivery.status}</Badge>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">{diagnostics.delivery.text}</p>
          </div>

          <div className="p-3.5 rounded-lg bg-muted/20 border border-border/40 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">{diagnostics.clarity.title}</span>
              <Badge variant="secondary" className="text-[10px]">{diagnostics.clarity.status}</Badge>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">{diagnostics.clarity.text}</p>
          </div>
        </CardContent>
      </Card>

      {/* 3. Strengths, Refinement Areas & Immediate Action Drill */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* Identified Strengths */}
        <Card className="border border-emerald-500/30 bg-emerald-500/[0.02] shadow-xs">
          <CardHeader className="p-3.5 pb-2 border-b border-border/40">
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              <span>Session Strengths</span>
            </div>
          </CardHeader>
          <CardContent className="p-3.5 space-y-2">
            {strengthsList.map((str, idx) => (
              <div key={idx} className="flex items-start gap-2 text-xs text-foreground/90 leading-relaxed">
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                <span>{str}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Actionable Refinement Areas */}
        <Card className="border border-amber-500/30 bg-amber-500/[0.02] shadow-xs">
          <CardHeader className="p-3.5 pb-2 border-b border-border/40">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-600 dark:text-amber-400">
              <Compass className="h-4 w-4" />
              <span>Targeted Refinements</span>
            </div>
          </CardHeader>
          <CardContent className="p-3.5 space-y-2">
            {improvementsList.map((imp, idx) => (
              <div key={idx} className="flex items-start gap-2 text-xs text-foreground/90 leading-relaxed">
                <ArrowRight className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                <span>{imp}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Immediate 48-Hour Drill */}
        <Card className="border border-indigo-500/30 bg-indigo-500/[0.02] shadow-xs">
          <CardHeader className="p-3.5 pb-2 border-b border-border/40">
            <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400">
              <Flame className="h-4 w-4" />
              <span>Next Practice Drill</span>
            </div>
          </CardHeader>
          <CardContent className="p-3.5 space-y-2">
            <span className="text-xs font-bold text-foreground block">{diagnostics.drill.title}</span>
            <p className="text-xs text-muted-foreground leading-relaxed">{diagnostics.drill.description}</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

// Scenario-Calibrated Required Benchmarks vs Recorded Performance
function SessionBenchmarksCard({ session, transcriptAnalysis }: { session: Session; transcriptAnalysis: ReturnType<typeof detectFillersAndHesitations> }) {
  const topic = session.topic || 'General Practice Session';
  const duration = getDuration(session);
  const benchUserMeta = getUserProfileMeta(getCurrentUser()?.id);
  const category = detectScenarioCategory(topic, benchUserMeta?.targetRole, benchUserMeta?.accountTrack);
  const bench = getScenarioBenchmarks(category, duration);

  const eye = getEyeContact(session);
  const posture = getPosture(session);
  const wpm = getWpm(session);
  const fillers = Math.max(getFillers(session), transcriptAnalysis.totalCount);
  const confidence = getConfidence(session);

  const wpmInBand = wpm >= bench.wpmMin && wpm <= bench.wpmMax;
  const wpmGapLabel =
    wpm === 0
      ? 'No speech captured'
      : wpmInBand
      ? 'Within ideal band'
      : wpm < bench.wpmMin
      ? `+${bench.wpmMin - wpm} WPM needed`
      : `-${wpm - bench.wpmMax} WPM slow down`;
  const wpmProgress =
    wpm === 0
      ? 0
      : wpmInBand
      ? 100
      : Math.max(15, Math.min(95, Math.round(100 - Math.min(Math.abs(wpm - bench.wpmMin), Math.abs(wpm - bench.wpmMax)) * 1.4)));

  const fillersOk = fillers <= bench.maxFillersAllowed;
  const fillerGapLabel = fillersOk
    ? fillers === 0
      ? 'Zero fillers — elite'
      : `Within ≤${bench.maxFillersAllowed} ceiling`
    : `${fillers - bench.maxFillersAllowed} over session limit`;
  const fillerProgress = fillersOk
    ? 100
    : Math.max(15, Math.round(100 - (fillers - bench.maxFillersAllowed) * 16));

  const eyeOk = eye >= bench.targetEye;
  const postureOk = posture >= bench.targetPosture;
  const confOk = confidence >= bench.targetConfidence;

  const benchmarkRows = [
    {
      label: 'Eye Contact Focus',
      recorded: `${eye}%`,
      required: `${bench.targetEye}%+`,
      ok: eyeOk,
      gap: eyeOk ? `+${eye - bench.targetEye}% above target` : `+${bench.targetEye - eye}% needed`,
      pct: Math.min(100, Math.round((eye / bench.targetEye) * 100)),
      tip: eyeOk ? 'Solid camera lock for this format.' : 'Keep eyes lifted on camera lens rather than notes.',
    },
    {
      label: 'Speaking Pace (WPM)',
      recorded: `${wpm} WPM`,
      required: `${bench.wpmMin}–${bench.wpmMax} WPM`,
      ok: wpmInBand,
      gap: wpmGapLabel,
      pct: wpmProgress,
      tip: wpmInBand ? 'Clean vocal rhythm for audience comprehension.' : wpm < bench.wpmMin ? 'Trim long pauses between ideas to boost pace.' : 'Pause 1s after key claims for emphasis.',
    },
    {
      label: 'Postural Alignment',
      recorded: `${posture}%`,
      required: `${bench.targetPosture}%+`,
      ok: postureOk,
      gap: postureOk ? `+${posture - bench.targetPosture}% above target` : `+${bench.targetPosture - posture}% needed`,
      pct: Math.min(100, Math.round((posture / bench.targetPosture) * 100)),
      tip: postureOk ? 'Upright frame supported steady projection.' : 'Keep shoulders square and camera at eye level.',
    },
    {
      label: 'Hesitation Ceiling',
      recorded: `${fillers} fillers`,
      required: `≤ ${bench.maxFillersAllowed} allowed`,
      ok: fillersOk,
      gap: fillerGapLabel,
      pct: fillerProgress,
      tip: fillersOk ? 'Clean verbal control within limit.' : 'Replace filler words with a silent 1-second breath.',
    },
  ];

  const metCount = benchmarkRows.filter((r) => r.ok).length;

  return (
    <Card className="border border-white/[0.08] bg-[#090D1A]/85 backdrop-blur-xl rounded-xl shadow-xs overflow-hidden">
      <CardHeader className="border-b border-white/[0.06] p-4 sm:p-5 pb-3 bg-white/[0.02]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-indigo-400 shrink-0" />
            <div>
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-white">
                Required Target vs Recorded Session Benchmarks
              </CardTitle>
              <CardDescription className="text-[11px] text-slate-400 mt-0.5">
                Calibrated specifically for <span className="text-indigo-300 font-semibold">{bench.trackLabel}</span> ({Math.max(1, duration)}s session)
              </CardDescription>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge
              variant="outline"
              className={`text-[10px] py-0.5 px-2.5 font-semibold ${
                confOk
                  ? 'border-emerald-500/40 text-emerald-300 bg-emerald-500/10'
                  : 'border-amber-500/40 text-amber-300 bg-amber-500/10'
              }`}
            >
              Confidence {confidence}/100 vs {bench.targetConfidence}+ target • {metCount}/4 Targets Met
            </Badge>
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {benchmarkRows.map((row) => (
            <div key={row.label} className="p-3.5 rounded-lg bg-white/[0.02] border border-white/[0.07] space-y-2.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] text-slate-300 font-semibold">{row.label}</span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                    row.ok ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'
                  }`}
                >
                  {row.ok ? 'Target Met' : 'Gap'}
                </span>
              </div>

              <div className="flex items-baseline justify-between border-b border-white/[0.06] pb-2">
                <div>
                  <span className="text-[9px] uppercase tracking-wider text-slate-500 block">Recorded</span>
                  <span className="text-base font-bold text-white font-mono">{row.recorded}</span>
                </div>
                <div className="text-right">
                  <span className="text-[9px] uppercase tracking-wider text-slate-500 block">Required</span>
                  <span className="text-xs font-bold text-indigo-300 font-mono">{row.required}</span>
                </div>
              </div>

              <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${row.ok ? 'bg-emerald-400' : 'bg-amber-400'}`}
                  style={{ width: `${row.pct}%` }}
                />
              </div>

              <div className="space-y-0.5">
                <span className={`text-[10px] font-semibold block ${row.ok ? 'text-emerald-400' : 'text-amber-300'}`}>
                  {row.gap}
                </span>
                <span className="text-[10px] text-slate-400 block leading-snug">{row.tip}</span>
              </div>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-slate-400 bg-white/[0.02] border border-white/[0.05] rounded-lg px-3 py-2">
          <strong className="text-slate-200">Why these targets matter here:</strong> {bench.rationale}
        </p>
      </CardContent>
    </Card>
  );
}

// Deep Telemetry Signals Other Apps Don't Compute (100% Real Data-Derived — Zero Fabricated Scores)
function DeepCommunicationSignalsCard({
  session,
  transcriptAnalysis,
}: {
  session: Session;
  transcriptAnalysis: ReturnType<typeof detectFillersAndHesitations>;
}) {
  const transcript = (session.transcript || '').trim();
  const fillers = Math.max(getFillers(session), transcriptAnalysis.totalCount);
  const rawEyeTimeline: Array<{ hasEyeContact?: boolean; gazeScore?: number }> = Array.isArray((session as any)?.eyeContactData)
    ? (session as any).eyeContactData
    : Array.isArray((session as any)?.eye_contact_data)
    ? (session as any).eye_contact_data
    : [];
  const rawPostureTimeline: Array<{ posture?: number }> = Array.isArray((session as any)?.postureData)
    ? (session as any).postureData
    : Array.isArray((session as any)?.posture_data)
    ? (session as any).posture_data
    : [];

  const signals = useMemo(() => {
    // 1. First-Half vs Second-Half Gaze Endurance & Unbroken Streak
    let gazeTitle = 'Needs Longer Camera Window';
    let gazeDetail = 'Record 15+ seconds on camera to unlock first-half vs second-half attention drift.';
    let gazeBadge = 'Insufficient Timeline';

    if (rawEyeTimeline.length >= 4) {
      const mid = Math.floor(rawEyeTimeline.length / 2);
      const halfRatio = (slice: typeof rawEyeTimeline) => {
        if (!slice.length) return 0;
        const hits = slice.filter((d) => d?.hasEyeContact === true || (typeof d?.gazeScore === 'number' && d.gazeScore >= 60)).length;
        return Math.round((hits / slice.length) * 100);
      };
      const firstHalf = halfRatio(rawEyeTimeline.slice(0, mid));
      const secondHalf = halfRatio(rawEyeTimeline.slice(mid));
      const delta = secondHalf - firstHalf;

      let bestStreak = 0;
      let curStreak = 0;
      for (const pt of rawEyeTimeline) {
        if (pt?.hasEyeContact === true || (typeof pt?.gazeScore === 'number' && pt.gazeScore >= 60)) {
          curStreak += 1;
          if (curStreak > bestStreak) bestStreak = curStreak;
        } else {
          curStreak = 0;
        }
      }
      const streakPct = Math.round((bestStreak / rawEyeTimeline.length) * 100);

      gazeTitle = `${firstHalf}% → ${secondHalf}% Gaze Shift`;
      gazeBadge = delta >= 5 ? `+${delta}% Finisher` : delta <= -10 ? `${delta}% Fatigue Drift` : 'Steady Focus';
      gazeDetail = `Longest unbroken lens lock spanned ${streakPct}% of captured frames (${bestStreak}/${rawEyeTimeline.length}). ${
        delta <= -10
          ? 'Attention dipped in the second half—stay locked through your closing sentences.'
          : delta >= 5
          ? 'You warmed up cleanly and finished stronger on camera than you started.'
          : 'Maintained balanced focus across opening and closing halves.'
      }`;
    }

    // 2. Lexical Diversity & Repeated Word Exposure
    const cleanedWords = transcript
      .toLowerCase()
      .replace(/[^a-z0-9\u0900-\u097F\s']/gi, ' ')
      .split(/\s+/)
      .filter(Boolean);
    const totalWords = cleanedWords.length;
    const uniqueWords = new Set(cleanedWords).size;
    const diversityPct = totalWords > 0 ? Math.round((uniqueWords / totalWords) * 100) : 0;

    const stopWords = new Set([
      'the', 'is', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'at', 'for', 'with', 'that', 'this', 'it', 'we',
      'i', 'my', 'you', 'your', 'are', 'was', 'were', 'be', 'been', 'have', 'has', 'had', 'not', 'but', 'as', 'by',
      'from', 'they', 'their', 'our', 'will', 'can', 'so', 'do', 'does', 'did', 'very', 'more', 'all', 'about', 'into',
    ]);
    const freq: Record<string, number> = {};
    for (const w of cleanedWords) {
      if (w.length >= 4 && !stopWords.has(w)) {
        freq[w] = (freq[w] || 0) + 1;
      }
    }
    const topRepeated = Object.entries(freq)
      .filter(([, c]) => c >= 2)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2);

    const vocabTitle = totalWords >= 5 ? `${diversityPct}% Lexical Richness` : 'Low Word Sample';
    const vocabBadge = totalWords >= 12 ? (diversityPct >= 70 ? 'Rich Vocabulary' : diversityPct >= 55 ? 'Balanced' : 'Repetitive') : 'Speak 15s+';
    const vocabDetail =
      totalWords < 5
        ? 'Speak a full thought aloud to measure unique vocabulary variety vs repetitive words.'
        : `${uniqueWords} distinct words across ${totalWords} spoken words.${
            topRepeated.length > 0
              ? ` Most repeated content word${topRepeated.length > 1 ? 's' : ''}: ${topRepeated.map(([w, c]) => `"${w}" (${c}x)`).join(', ')}—vary with stronger synonyms below.`
              : ' Zero over-repeated content words spotted.'
          }`;

    // 3. Logical Signposting & Persuasion Connectors
    const connectors = [
      'because', 'therefore', 'however', 'firstly', 'secondly', 'thirdly', 'finally', 'furthermore', 'moreover',
      'for example', 'for instance', 'on the other hand', 'in contrast', 'whereas', 'consequently', 'as a result',
      'although', 'despite', 'specifically', 'ultimately', 'in conclusion', 'to summarize', 'while', 'since',
      'kyunki', 'isliye', 'lekin', 'jabki', 'udaharana',
    ];
    const lowerText = transcript.toLowerCase();
    const matchedConnectors = connectors.filter((c) => {
      const esc = c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`\\b${esc}\\b`, 'i').test(lowerText);
    });

    const structureTitle = `${matchedConnectors.length} Reasoning Marker${matchedConnectors.length === 1 ? '' : 's'}`;
    const structureBadge = matchedConnectors.length >= 3 ? 'Structured Flow' : matchedConnectors.length >= 1 ? 'Moderate Links' : 'Flat Transitions';
    const structureDetail =
      totalWords < 8
        ? 'Needs at least one full spoken sentence to trace logical transitions.'
        : matchedConnectors.length > 0
        ? `Used clear logic transitions (${matchedConnectors.slice(0, 4).join(', ')}) helping listeners follow cause-and-effect.`
        : `Zero argument connectors detected ("because", "however", "for example"). Adding explicit signposts doubles clarity and persuasiveness.`;

    // 4. Clean Words-per-Hesitation & Posture Sway Check
    const wordsPerHesitation = totalWords > 0 ? Math.round(totalWords / Math.max(1, fillers)) : 0;
    const stablePosturePct =
      rawPostureTimeline.length >= 4
        ? Math.round((rawPostureTimeline.filter((pt) => (pt?.posture ?? 0) >= 75).length / rawPostureTimeline.length) * 100)
        : null;

    const fluencyTitle =
      totalWords < 5
        ? 'Insufficient Speech'
        : fillers === 0
        ? `${totalWords} Clean Words Run`
        : `1 Filler Every ${wordsPerHesitation} Words`;
    const fluencyBadge =
      totalWords < 5
        ? 'Record More Audio'
        : fillers === 0 || wordsPerHesitation >= 25
        ? 'High Continuity'
        : 'Interrupted Flow';
    const fluencyDetail =
      totalWords < 5
        ? 'Capture a 20+ word response to compute interruption frequency.'
        : `${
            fillers === 0
              ? `All ${totalWords} spoken words were delivered without verbal crutches.`
              : `Your average clean burst lasted ${wordsPerHesitation} words before a filler/pause crutch occurred.`
          }${
            stablePosturePct !== null
              ? ` Upright torso held steady across ${stablePosturePct}% of recorded camera frames.`
              : ''
          }`;

    return [
      {
        name: 'First-Half vs Finisher Gaze Drift',
        icon: 'eye',
        value: gazeTitle,
        badge: gazeBadge,
        detail: gazeDetail,
      },
      {
        name: 'Vocabulary Diversity & Word Loops',
        icon: 'book',
        value: vocabTitle,
        badge: vocabBadge,
        detail: vocabDetail,
      },
      {
        name: 'Argument Signposting & Logic Flow',
        icon: 'compass',
        value: structureTitle,
        badge: structureBadge,
        detail: structureDetail,
      },
      {
        name: 'Clean Burst Continuity & Stability',
        icon: 'zap',
        value: fluencyTitle,
        badge: fluencyBadge,
        detail: fluencyDetail,
      },
    ];
  }, [transcript, fillers, rawEyeTimeline, rawPostureTimeline]);

  return (
    <Card className="border border-border/60 bg-card shadow-xs overflow-hidden">
      <CardHeader className="border-b border-border/40 p-4 sm:p-5 pb-3 bg-muted/20">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-primary shrink-0" />
            <div>
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-foreground">
                Deep Delivery Intelligence (Beyond Basic Scores)
              </CardTitle>
              <CardDescription className="text-[11px] text-muted-foreground mt-0.5">
                Granular signals computed directly from your session timeline & transcript — no generic estimates
              </CardDescription>
            </div>
          </div>
          <Badge variant="outline" className="text-[10px] border-primary/30 text-primary bg-primary/5 font-semibold w-fit">
            100% Telemetry Computed
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {signals.map((sig) => (
          <div key={sig.name} className="p-4 rounded-xl bg-muted/25 border border-border/50 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                {sig.name}
              </span>
              <Badge variant="secondary" className="text-[10px] font-semibold">
                {sig.badge}
              </Badge>
            </div>
            <div className="text-base font-bold text-foreground">{sig.value}</div>
            <p className="text-xs text-muted-foreground leading-relaxed">{sig.detail}</p>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

interface DetectedPhraseItem {
  spoken: string;
  replacement: string;
  reason: string;
}

interface AlternativeWordItem {
  weak: string;
  alternatives: string[];
  reason: string;
}

interface ScenarioPowerWordItem {
  phrase: string;
  use: string;
}

const WEAK_WORD_DICTIONARY: Array<{
  pattern: RegExp;
  weak: string;
  alternatives: string[];
  reason: string;
}> = [
  {
    pattern: /\bbasically\b/i,
    weak: 'basically',
    alternatives: ['fundamentally', 'at its core', 'primarily'],
    reason: 'Removes casual hedging and frames your point with intellectual weight.',
  },
  {
    pattern: /\bactually\b/i,
    weak: 'actually',
    alternatives: ['in reality', 'evidence shows', 'importantly'],
    reason: 'Turns a reflexive filler into a clear evidentiary transition.',
  },
  {
    pattern: /\bgood\b/i,
    weak: 'good',
    alternatives: ['compelling', 'substantial', 'effective'],
    reason: 'Conveys precision and mature vocabulary in both speeches and interviews.',
  },
  {
    pattern: /\bbad\b/i,
    weak: 'bad',
    alternatives: ['detrimental', 'counterproductive', 'flawed'],
    reason: 'Analytical terms sound far stronger than binary labels like "good/bad".',
  },
  {
    pattern: /\bbig\b/i,
    weak: 'big',
    alternatives: ['significant', 'transformative', 'large-scale'],
    reason: 'Elevates scale descriptions with clear executive impact.',
  },
  {
    pattern: /\bthings?\b/i,
    weak: 'thing / things',
    alternatives: ['factors', 'mechanisms', 'outcomes'],
    reason: 'Specific nouns eliminate vagueness and sharpen listener clarity.',
  },
  {
    pattern: /\bi think\b/i,
    weak: 'I think',
    alternatives: ['evidence indicates', 'I contend', 'from this perspective'],
    reason: 'Projects conviction in debates and confidence in answers.',
  },
  {
    pattern: /\bhelp(s|ed|ing)?\b/i,
    weak: 'help',
    alternatives: ['empower', 'accelerate', 'enable'],
    reason: 'Active verbs elevate agency and impact.',
  },
  {
    pattern: /\bimportant\b/i,
    weak: 'important',
    alternatives: ['pivotal', 'critical', 'indispensable'],
    reason: 'Signals priority and sharper analytical nuance.',
  },
  {
    pattern: /\bproblem(s)?\b/i,
    weak: 'problem',
    alternatives: ['bottleneck', 'structural challenge', 'constraint'],
    reason: 'Frames issues constructively so your solution sounds stronger.',
  },
  {
    pattern: /\bvery\b/i,
    weak: 'very',
    alternatives: ['remarkably', 'profoundly', 'distinctly'],
    reason: 'Cutting "very" with one vivid adverb makes sentences tighter.',
  },
  {
    pattern: /\bmake(s|ing)?\b/i,
    weak: 'make / made',
    alternatives: ['built', 'engineered', 'established'],
    reason: 'Action-specific verbs elevate ownership and craft.',
  },
];

const FALLBACK_POWER_WORDS: Record<ScenarioCategory, ScenarioPowerWordItem[]> = {
  educator: [
    { phrase: 'Think of this through a concrete analogy…', use: 'Building intuition before formulas or definitions' },
    { phrase: 'Notice why step two follows directly from…', use: 'Helping students connect concepts logically' },
    { phrase: 'In an everyday engineering or campus scenario…', use: 'Bridging theory into memorable practice' },
    { phrase: 'Pause for a moment and ask yourself…', use: 'Creating interactive reflection mid-lecture' },
  ],
  leadership: [
    { phrase: 'The bottom-line priority here is…', use: 'Leading updates with decisive executive focus' },
    { phrase: 'Balancing timeline constraints against quality…', use: 'Framing trade-offs transparently for stakeholders' },
    { phrase: 'To retire the core execution risk early…', use: 'Demonstrating proactive ownership' },
    { phrase: 'Our immediate owner and next checkpoint…', use: 'Closing alignment reviews cleanly' },
  ],
  debate: [
    { phrase: 'Empirical precedent shows…', use: 'Ground a claim in real history or policy evidence' },
    { phrase: 'The deeper trade-off here is…', use: 'Reframe complex motion beyond black-and-white' },
    { phrase: 'While critics raise valid concerns…', use: 'Acknowledge counter-arguments with maturity' },
    { phrase: 'Long-term equity outweighs short-term speed', use: 'Anchor ethical or social closing impact' },
  ],
  interview: [
    { phrase: 'The core bottleneck was…', use: 'Show structured root-cause diagnosis' },
    { phrase: 'I took ownership of… and delivered…', use: 'Prove accountability and measurable outcome' },
    { phrase: 'We weighed the trade-off between…', use: 'Highlight thoughtful decision-making' },
    { phrase: 'That shaped how I approach…', use: 'Connect past learning to future value' },
  ],
  pitch: [
    { phrase: 'The acute gap today is…', use: 'Hook listeners immediately with urgency' },
    { phrase: 'Validated across early pilots…', use: 'Back vision with tangible traction proof' },
    { phrase: 'Our defensible advantage is…', use: 'Separate your idea cleanly from alternatives' },
    { phrase: 'Over the next milestone…', use: 'Close with crisp roadmap certainty' },
  ],
  technical: [
    { phrase: 'To prevent single points of failure…', use: 'Demonstrate reliability-first thinking' },
    { phrase: 'We profiled latency and reduced…', use: 'Prove empirical engineering over guesswork' },
    { phrase: 'At higher concurrency, the constraint shifts to…', use: 'Show scalability foresight' },
    { phrase: 'Because consistency mattered more than…', use: 'Defend database/architecture choices cleanly' },
  ],
  speaking: [
    { phrase: 'Pause and consider what shifts when…', use: 'Pull every listener into reflection' },
    { phrase: 'Three habits define this shift…', use: 'Give audiences an unforgettable Rule-of-Three' },
    { phrase: 'Beyond surface metrics lies…', use: 'Elevate ordinary talks into memorable insight' },
    { phrase: 'Let that define our next step', use: 'Deliver a resolute, uplifting closing line' },
  ],
  general: [
    { phrase: 'To frame this clearly…', use: 'Organize ideas before speaking fast' },
    { phrase: 'What stands out in practice is…', use: 'Shift smoothly into concrete examples' },
    { phrase: 'Consequently, the stronger path is…', use: 'Connect cause and effect with clarity' },
    { phrase: 'Bringing these points together…', use: 'Signal a clean, confident finish' },
  ],
};

function repairSttTranscriptClient(input: string): string {
  if (!input) return '';
  let out = input;
  const fixes: Array<[RegExp, string]> = [
    [/\bpani darpan\b|\bvani darpan\b|\bmany darpan\b/gi, 'VaniDarpan'],
    [/\bi am ask(?:ed)? that any two work through(?: the)?\b/gi, 'I was asked to walk through'],
    [/\bwalk through(?: the)? end to an architecture\b/gi, 'walk through the end-to-end architecture'],
    [/\bwork through the end to an architecture\b/gi, 'walk through the end-to-end architecture'],
    [/\bwork through the end in architect(?:ure)?\b/gi, 'walk through the end-to-end architecture'],
    [/\bmain usd\b|\bmain u s d\b/gi, 'main USP'],
    [/\bwe can see of the product\b/gi, 'of the product'],
    [/\bbasic less\b/gi, 'specifically,'],
    [/\bweb speech api\b/gi, 'Web Speech API'],
    [/\bwork permit recognition\b/gi, 'speech-to-text recognition'],
    [/\bolama and brock\b|\bolama and grok\b/gi, 'Ollama and Groq'],
    [/\bolama\b/gi, 'Ollama'],
    [/\bbrock\b(?=\s+(?:and|or|in|,)?\s*gemini)/gi, 'Groq'],
    [/\bfor the year responses\b/gi, 'for AI responses'],
    [/\bmedia pipe for media pipe\b|\bmedia pipe\b/gi, 'MediaPipe'],
    [/\bface smash\b|\bface mask\b/gi, 'FaceMesh'],
    [/\bfor i days\b|\bfor eye days\b/gi, 'for eye gaze'],
    [/\bposter line mention\b|\bposture line mention\b/gi, 'posture alignment'],
    [/\bsuper base\b|\bsubabase\b/gi, 'Supabase'],
    [/\bpostpaid sequel\b|\bpost grace sequel\b|\bpostgres sequel\b/gi, 'PostgreSQL'],
    [/\bcompletely client client side application\b/gi, 'privacy-first client-side architecture'],
    [/\bclient client side\b/gi, 'client-side'],
  ];
  for (const [pat, repl] of fixes) {
    out = out.replace(pat, repl);
  }
  return out
    .replace(/\b(um+|uh+|uhm+|er+|ah+|hmm+|huh+|you know|i mean|kind of|kinda|sort of|basically|actually|literally|matlab|yaani|hai na)\b/gi, '')
    .replace(/\b([a-zA-Z]{2,})\s+\1\b/gi, '$1')
    .replace(/\b([a-zA-Z]{2,}\s+[a-zA-Z]{2,})\s+\1\b/gi, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[,\.]+|[,\.]+$/g, '')
    .trim();
}

function ExecutiveSpeechPolisherSection({
  transcript,
  topic,
  language,
  polishData,
  isPolishing,
}: {
  transcript: string;
  topic?: string;
  language?: string;
  polishData?: PolishResponse | null;
  isPolishing?: boolean;
}) {
  const [copiedClean, setCopiedClean] = useState(false);
  const [copiedEnhanced, setCopiedEnhanced] = useState(false);

  const text = (transcript || '').trim();
  const safeTopic = topic || 'General Practice Session';
  const polishUserMeta = getUserProfileMeta(getCurrentUser()?.id);
  const category = useMemo(
    () => detectScenarioCategory(safeTopic, polishUserMeta?.targetRole, polishUserMeta?.accountTrack),
    [safeTopic, polishUserMeta?.targetRole, polishUserMeta?.accountTrack]
  );
  const aiPolished = polishData || null;
  const fallbackPolish = useMemo(() => {
    const analysis = detectFillersAndHesitations(text);
    let clean = repairSttTranscriptClient(text);
    if (clean) {
      clean = clean.charAt(0).toUpperCase() + clean.slice(1) + (/[.?!]$/.test(clean) ? '' : '.');
    }
    const detected: DetectedPhraseItem[] = analysis.detectedWords.map((item) => ({
      spoken: `${item.word} (${item.count}x)`,
      replacement: '1-second silent pause / direct phrasing',
      reason: 'Captured in your real transcript; cutting verbal crutches sharpens authority.',
    }));

    const altWords: AlternativeWordItem[] = [];
    for (const entry of WEAK_WORD_DICTIONARY) {
      if (entry.pattern.test(text)) {
        altWords.push({
          weak: entry.weak,
          alternatives: entry.alternatives,
          reason: entry.reason,
        });
      }
      if (altWords.length >= 5) break;
    }

    // Topic + Role-Calibrated Enhanced Response Fallback
    let enhanced = '';
    if (clean && clean.length >= 10) {
      if (category === 'educator') {
        enhanced = `Teaching "${safeTopic}": ${clean} Framing this concept first with an intuitive analogy and pausing briefly for listener reflection makes complex ideas stick effortlessly.`;
      } else if (category === 'leadership') {
        enhanced = `Executive update on "${safeTopic}": ${clean} Stating the bottom-line priority first, aligning cross-team constraints cleanly, and closing with explicit owners builds stakeholder confidence.`;
      } else if (category === 'debate') {
        enhanced = `Addressing the motion "${safeTopic}": ${clean} Critically, empirical precedent confirms why long-term human readiness and clear safeguards outweigh unchecked speed—making deliberate, inclusive transition the winning imperative.`;
      } else if (category === 'interview') {
        enhanced = `Framing "${safeTopic}": ${clean} Beyond describing the effort, what mattered most was diagnosing the root constraint early and translating those skills into measurable results for the team.`;
      } else if (category === 'pitch') {
        enhanced = `On "${safeTopic}": ${clean} That urgent gap affects millions of learners daily, and solving it cleanly unlocks compounding value from the very first milestone.`;
      } else if (category === 'technical') {
        enhanced = `Explaining "${safeTopic}": ${clean} By balancing architectural simplicity against predictable bottlenecks, this design delivers consistent performance under real load.`;
      } else if (category === 'speaking') {
        enhanced = `On stage for "${safeTopic}": ${clean} Opening with steady lens focus and pausing a quiet beat before your closing takeaway amplifies audience resonance.`;
      } else {
        enhanced = `Speaking on "${safeTopic}": ${clean} Grounding that core insight in one concrete example and closing with an unhurried takeaway ensures the audience remembers both your clarity and conviction.`;
      }
    }

    const upgrades = [
      detected.length > 0
        ? `Removed ${analysis.totalCount} detected filler/hesitation phrase(s) directly from your transcript.`
        : 'Cleaned pacing punctuation while preserving 100% of your core meaning.',
      'Synthesized your transcript together with the practiced topic into an upgraded model version.',
    ];

    return {
      polishedVersion: clean || text,
      enhancedResponse: enhanced,
      keyImprovements: upgrades,
      detectedPhrases: detected,
      alternativeWords: altWords,
      powerWords: FALLBACK_POWER_WORDS[category] || FALLBACK_POWER_WORDS.general,
    };
  }, [text, safeTopic, category]);

  const polishedVersion = aiPolished?.polished_version || fallbackPolish.polishedVersion;
  const enhancedResponse =
    (aiPolished?.enhanced_response && aiPolished.enhanced_response.trim().length > 10
      ? aiPolished.enhanced_response
      : fallbackPolish.enhancedResponse) || polishedVersion;
  const keyImprovements =
    aiPolished?.key_upgrades && aiPolished.key_upgrades.length > 0
      ? aiPolished.key_upgrades
      : fallbackPolish.keyImprovements;
  const detectedPhrases =
    aiPolished?.detected_phrases && aiPolished.detected_phrases.length > 0
      ? aiPolished.detected_phrases
      : fallbackPolish.detectedPhrases;
  const alternativeWords =
    aiPolished?.alternative_words && aiPolished.alternative_words.length > 0
      ? aiPolished.alternative_words
      : fallbackPolish.alternativeWords;
  const powerWords =
    aiPolished?.scenario_power_words && aiPolished.scenario_power_words.length > 0
      ? aiPolished.scenario_power_words
      : fallbackPolish.powerWords;

  const handleCopy = (value: string, which: 'clean' | 'enhanced') => {
    if (!value) return;
    navigator.clipboard.writeText(value);
    if (which === 'enhanced') {
      setCopiedEnhanced(true);
      setTimeout(() => setCopiedEnhanced(false), 2500);
    } else {
      setCopiedClean(true);
      setTimeout(() => setCopiedClean(false), 2500);
    }
  };

  return (
    <Card className="border border-indigo-500/30 bg-[#090D1A]/85 backdrop-blur-xl rounded-xl shadow-xs overflow-hidden">
      <CardHeader className="border-b border-white/[0.08] p-5 pb-4 bg-white/[0.02]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-white">
                Topic-Enhanced Response & Communication Word Upgrades
              </CardTitle>
              <CardDescription className="text-[11px] text-slate-400 mt-0.5">
                Pairs your transcript + practiced topic into an upgraded delivery model, plus sharper vocabulary alternatives
              </CardDescription>
            </div>
          </div>
          <Badge variant="outline" className="text-[10px] border-indigo-500/30 text-indigo-300 bg-indigo-500/10 py-0.5 px-2.5 font-semibold w-fit">
            {isPolishing ? 'AI Interpreting Speech...' : aiPolished?.ai_powered ? 'AI Speech Enhancement' : 'Smart Transcript Repair'}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="p-5 space-y-5">
        {text.length >= 10 ? (
          <>
            {/* 1. Raw Spoken vs Topic-Enhanced Version */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-red-500/[0.02] border border-red-500/20 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-rose-400">
                    What You Actually Spoke
                  </span>
                  <span className="text-[10px] text-slate-500 font-mono">Raw Transcript</span>
                </div>
                <p className="text-xs font-mono text-slate-300 leading-relaxed italic break-words">
                  "{text}"
                </p>
                <p className="text-[10px] text-slate-500 pt-1">
                  Auto-captured live speech • AI repairs voice-to-text mishears & elevates structure on the right
                </p>
              </div>

              <div className="p-4 rounded-xl bg-emerald-500/[0.04] border border-emerald-500/30 space-y-2.5 relative">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                    Enhanced Practice Version (Your Words + Topic)
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleCopy(enhancedResponse, 'enhanced')}
                    className="h-7 px-2.5 text-[11px] gap-1.5 border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 transition-all shrink-0"
                  >
                    {copiedEnhanced ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedEnhanced ? 'Copied' : 'Copy Enhanced'}</span>
                  </Button>
                </div>
                {isPolishing && !aiPolished ? (
                  <div className="flex items-center gap-2 text-xs text-slate-400 py-2">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
                    <span>Elevating your transcript with stronger structure & phrasing...</span>
                  </div>
                ) : (
                  <p className="text-xs text-white font-medium leading-relaxed break-words">
                    "{enhancedResponse}"
                  </p>
                )}
              </div>
            </div>

            {/* 2. Strictly Cleaned Exact Words Sub-Panel */}
            {polishedVersion && polishedVersion !== enhancedResponse && (
              <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.07] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-300">
                    Filler-Free Exact-Words Polish (Minimal Edit)
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleCopy(polishedVersion, 'clean')}
                    className="h-6 px-2 text-[10px] gap-1 text-slate-300 hover:text-white"
                  >
                    {copiedClean ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedClean ? 'Copied' : 'Copy Clean'}</span>
                  </Button>
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">"{polishedVersion}"</p>
              </div>
            )}

            {/* 3. Alternative Stronger Words Found in Speech */}
            {alternativeWords.length > 0 && (
              <div className="space-y-2.5 pt-2 border-t border-white/[0.06]">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 block">
                  Alternative Words to Upgrade Your Communication ({alternativeWords.length} from your transcript):
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {alternativeWords.map((item: AlternativeWordItem, idx: number) => (
                    <div key={idx} className="p-3 rounded-lg bg-amber-500/[0.03] border border-amber-500/20 text-xs space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-rose-400 line-through font-mono font-semibold">"{item.weak}"</span>
                        <ArrowRight className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
                        <div className="flex flex-wrap gap-1.5">
                          {(item.alternatives || []).map((alt: string, aIdx: number) => (
                            <span key={aIdx} className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-semibold text-[11px]">
                              {alt}
                            </span>
                          ))}
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-400 leading-relaxed">{item.reason}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 4. Key Upgrades Summary */}
            <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                Key Structural Improvements Made:
              </span>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {keyImprovements.map((imp: string, idx: number) => (
                  <div key={idx} className="flex items-start gap-2 text-[11px] text-slate-300 leading-snug">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 mt-0.5 shrink-0" />
                    <span>{imp}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* 5. Fillers & Hesitations Spotted */}
            {detectedPhrases.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-white/[0.06]">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Fillers & Hesitations Found in Your Transcript ({detectedPhrases.length}):
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {detectedPhrases.map((item: DetectedPhraseItem, idx: number) => (
                    <div key={idx} className="p-3 rounded-lg bg-white/[0.02] border border-white/[0.08] text-xs space-y-1.5">
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span className="text-rose-400 line-through font-semibold">{item.spoken}</span>
                        <ArrowRight className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
                        <span className="text-emerald-400 font-bold">{item.replacement}</span>
                      </div>
                      <p className="text-[11px] text-slate-400 leading-relaxed">{item.reason}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="p-3.5 rounded-lg bg-amber-500/[0.05] border border-amber-500/20 text-xs text-amber-200 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-amber-400 shrink-0" />
            <span>Speak for 15+ seconds with microphone active next run so we can rewrite your exact transcript and flag repetitive phrasing.</span>
          </div>
        )}

        {/* 6. High-Impact Power Vocabulary for This Scenario */}
        {powerWords.length > 0 && (
          <div className="space-y-2.5 pt-2 border-t border-white/[0.06]">
            <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-300 block">
              High-Impact Vocabulary & Power Phrases for {getScenarioBenchmarks(category, 60).trackLabel}:
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {powerWords.map((pw: ScenarioPowerWordItem, idx: number) => (
                <div key={idx} className="p-3 rounded-lg bg-indigo-500/[0.05] border border-indigo-500/20 space-y-1">
                  <span className="text-xs font-bold text-indigo-200 block">"{pw.phrase}"</span>
                  <span className="text-[11px] text-slate-400 block">{pw.use}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// Recommended Learning Modules Section
function RecommendedLearningSection({ session }: { session: Session }) {
  const eye = getEyeContact(session);
  const posture = getPosture(session);
  const wpm = getWpm(session);
  const fillers = getFillers(session);
  const confidence = getConfidence(session);
  const topic = (session.topic || '').toLowerCase();

  const recMeta = getUserProfileMeta(getCurrentUser()?.id);
  const recCat = detectScenarioCategory(session.topic, recMeta?.targetRole, recMeta?.accountTrack);
  const recBench = getScenarioBenchmarks(recCat, getDuration(session));

  const recommendedList = useMemo(() => {
    const list: {
      title: string;
      reason: string;
      source: string;
      duration: string;
      url: string;
      type: string;
      badge: string;
      isMasterclass?: boolean;
    }[] = [];

    // Rule 1: High Fillers vs role ceiling
    if (fillers > recBench.maxFillersAllowed) {
      list.push({
        title: "Public Speaking Tips: Eliminating Filler Words",
        reason: `Your session recorded ${fillers} filler sounds (target <=${recBench.maxFillersAllowed} for ${recBench.trackLabel}). Master the deliberate 1-second pause to project effortless calm.`,
        source: "Toastmasters International",
        duration: "8 min read",
        url: "https://www.toastmasters.org/education/pathways/presentation-mastery",
        type: "Guide",
        badge: `Addresses ${fillers} Fillers Detected`
      });
    }

    // Rule 2: Low Eye Contact or Slouching vs role target
    if (eye < recBench.targetEye || posture < recBench.targetPosture) {
      list.push({
        title: "Your Body Language May Shape Who You Are",
        reason: `Eye gaze (${eye}% vs ${recBench.targetEye}%+) or posture (${posture}% vs ${recBench.targetPosture}%+) can be strengthened using Amy Cuddy's confidence stance framework.`,
        source: "TED Global • Amy Cuddy",
        duration: "21 min watch",
        url: "https://www.youtube.com/watch?v=Unzc731iCUY",
        type: "Video",
        badge: "Visual Stance & Eye Gaze"
      });
    }

    // Rule 3: Fast or Slow Cadence vs role sweet spot
    if (wpm > 0 && (wpm < recBench.wpmMin || wpm > recBench.wpmMax)) {
      list.push({
        title: "How to Speak So That People Want to Listen",
        reason: `Your cadence was ${wpm} WPM (sweet spot for ${recBench.trackLabel}: ${recBench.wpmMin}-${recBench.wpmMax} WPM). Julian Treasure shares practical breath control and pacing modulation.`,
        source: "TED • Julian Treasure",
        duration: "10 min watch",
        url: "https://www.youtube.com/watch?v=eIho2S0ZahI",
        type: "Video",
        badge: `Pacing Calibration (${wpm} WPM)`
      });
    }

    // Rule 4: Role-Matched Masterclasses
    if (recCat === 'educator') {
      list.push({
        title: "Academic Pedagogy, Lecture Clarity & Classroom Command",
        reason: "Techniques for opening difficult concepts with intuition, pacing lectures cleanly for note-taking, and keeping student attention high.",
        source: "VaniDarpan Faculty Lab",
        duration: "2.5 Hours • Faculty Track",
        url: "/learning",
        type: "Masterclass",
        badge: "Faculty & Seminar Track",
        isMasterclass: true
      });
    } else if (recCat === 'leadership') {
      list.push({
        title: "Executive BLUF Framing & Stakeholder Alignment",
        reason: "Structure strategic reviews, state bottom-line decisions upfront, and align teams calmly under tight time constraints.",
        source: "VaniDarpan Executive Series",
        duration: "3 Hours • Leadership Track",
        url: "/learning",
        type: "Masterclass",
        badge: "Leadership & Product Track",
        isMasterclass: true
      });
    } else if (recCat === 'debate') {
      list.push({
        title: "Competitive Debate, MUN & Panel Rebuttal Mastery",
        reason: "Learn how to frame stances decisively, anchor claims with empirical examples, and rebut opponents calmly.",
        source: "VaniDarpan Rhetoric Lab",
        duration: "2.5 Hours • Debates & GD",
        url: "/learning",
        type: "Masterclass",
        badge: "Debate & Discussion Track",
        isMasterclass: true
      });
    } else if (recCat === 'interview' || recCat === 'technical') {
      list.push({
        title: "Structured Interview & Technical Walkthrough Blueprint",
        reason: "The complete curriculum for clear personal narratives, project trade-offs, and calm interview responses.",
        source: "Career Communication Series",
        duration: "3.5 Hours • 12 Modules",
        url: "/learning",
        type: "Masterclass",
        badge: "Interview & Viva Track",
        isMasterclass: true
      });
    } else if (recCat === 'pitch') {
      list.push({
        title: "The 60-Second Startup Pitch & Storytelling Playbook",
        reason: "High-impact value hooks, metric clarity, and confident delivery to win over investors and judges.",
        source: "Venture Pitch Series",
        duration: "2.5 Hours • Templates",
        url: "/learning",
        type: "Masterclass",
        badge: "Pitch & Presentation Track",
        isMasterclass: true
      });
    } else {
      list.push({
        title: "Executive Speech & Stage Presence Framework",
        reason: "A structured curriculum on commanding audience attention, structuring arguments with the Rule of Three, and eliminating hesitation.",
        source: "VaniDarpan Communication Lab",
        duration: "4.5 Hours • Framework",
        url: "/learning",
        type: "Masterclass",
        badge: "Speech & Stage Mastery",
        isMasterclass: true
      });
    }

    // Fallback if list is short
    if (list.length < 3) {
      list.push({
        title: "Body Language Guide for High-Stakes Presentations",
        reason: "Harvard Business Review's research-backed guide on nonverbal cues, camera eye contact, and audience engagement.",
        source: "Harvard Business Review",
        duration: "12 min read",
        url: "https://hbr.org/topic/subject/public-speaking",
        type: "Article",
        badge: "Non-Verbal Delivery Stance"
      });
    }

    return list.slice(0, 3);
  }, [eye, posture, wpm, fillers, confidence, topic]);

  return (
    <Card className="border border-border/60 shadow-xs bg-card">
      <CardHeader className="border-b border-border/40 pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <GraduationCap className="h-4 w-4 text-primary" />
            <div>
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-foreground">
                Tailored Learning & Skill Recommendations
              </CardTitle>
              <span className="text-[10px] text-muted-foreground block">
                Targeted video masterclasses, frameworks, and guides mapped directly to your session diagnostics
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 border-indigo-500/20">
              Pro Hub • Extended Campus Pilot Access
            </Badge>
            <Link href="/learning">
              <Button variant="ghost" size="sm" className="text-xs text-primary gap-1 h-7 px-2">
                <span>View All Library</span>
                <ArrowRight className="h-3 w-3" />
              </Button>
            </Link>
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
        {recommendedList.map((item, idx) => (
          <div key={idx} className="p-3.5 rounded-lg bg-muted/20 border border-border/40 flex flex-col justify-between space-y-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-1">
                <Badge variant="secondary" className="text-[9px] font-semibold text-primary">
                  {item.type}
                </Badge>
                <span className="text-[10px] text-muted-foreground">{item.duration}</span>
              </div>
              <h4 className="text-xs font-bold text-foreground leading-snug">
                {item.title}
              </h4>
              <Badge variant="outline" className="text-[9px] border-primary/20 text-primary/80 py-0">
                {item.badge}
              </Badge>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                {item.reason}
              </p>
            </div>

            <div className="pt-2 border-t border-border/30 flex items-center justify-between">
              <span className="text-[10px] text-muted-foreground font-medium truncate max-w-[50%]">{item.source}</span>
              {item.isMasterclass ? (
                <Link href="/learning">
                  <Button size="sm" variant="default" className="text-[11px] h-7 px-2.5 gap-1">
                    <span>Open Module</span>
                    <ArrowRight className="h-3 w-3" />
                  </Button>
                </Link>
              ) : (
                <a href={item.url} target="_blank" rel="noopener noreferrer">
                  <Button size="sm" variant="outline" className="text-[11px] h-7 px-2.5 gap-1">
                    <span>Watch / Read</span>
                    <ExternalLink className="h-3 w-3" />
                  </Button>
                </a>
              )}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

interface CertificateProgressSummary {
  totalSessions: number;
  totalDurationSec: number;
  avgConfidence: number;
  bestScore: number;
  firstScore: number;
  latestScore: number;
  growthDelta: number;
  avgEye: number;
  avgPosture: number;
  avgWpm: number;
  bestFillers: number;
  tracksPracticed: string[];
  tierKey: 'gold' | 'silver' | 'bronze';
  tierTitle: string;
  tierDivisionLabel: string;
}

// Cumulative Multi-Session Mastery & Leaderboard-Ready Certificate Modal & Print Engine
function SpeechCertificateModal({
  session,
  eligibility,
  onClose
}: {
  session: Session;
  eligibility?: {
    eligible: boolean;
    count: number;
    sessionsNeeded: number;
    bestScore?: number;
    firstScore?: number;
    improvement?: number;
    summary?: CertificateProgressSummary;
  };
  onClose: () => void;
}) {
  const currentUser = getCurrentUser();
  const initialName = (currentUser?.name && currentUser.name !== 'Candidate' && currentUser.name !== 'Verified Speaker')
    ? currentUser.name
    : (localStorage.getItem('userName') || '');

  const [candidateName, setCandidateName] = useState(initialName || 'Speaker');
  const [isEditingName, setIsEditingName] = useState(!initialName || initialName === 'Candidate');
  const [nameInput, setNameInput] = useState(candidateName);

  const confidence = getConfidence(session);
  const eye = getEyeContact(session);
  const posture = getPosture(session);
  const wpm = getWpm(session);
  const storedFillers = getFillers(session);
  const detectedFillers = useMemo(() =>
    detectFillersAndHesitations(session?.transcript || ''),
    [session?.transcript]
  );
  const fillers = Math.max(storedFillers, detectedFillers.totalCount);

  const summary: CertificateProgressSummary = eligibility?.summary || {
    totalSessions: eligibility?.count || 1,
    totalDurationSec: getDuration(session),
    avgConfidence: confidence,
    bestScore: eligibility?.bestScore ?? confidence,
    firstScore: eligibility?.firstScore ?? confidence,
    latestScore: confidence,
    growthDelta: eligibility?.improvement ?? 0,
    avgEye: eye,
    avgPosture: posture,
    avgWpm: wpm,
    bestFillers: fillers,
    tracksPracticed: [session.topic || 'General Practice'],
    tierKey: confidence >= 82 ? 'gold' : confidence >= 70 ? 'silver' : 'bronze',
    tierTitle: confidence >= 82 ? 'Apex Orator' : confidence >= 70 ? 'Commanding Speaker' : 'Rising Communicator',
    tierDivisionLabel: confidence >= 82 ? 'Gold Laureate • Top Division' : confidence >= 70 ? 'Silver Laureate • Merit Division' : 'Challenger Milestone • Active Progress',
  };

  const totalMins = Math.floor(summary.totalDurationSec / 60);
  const totalRemSecs = summary.totalDurationSec % 60;
  const formattedTotalTime = totalMins > 0 ? `${totalMins}m ${totalRemSecs}s` : `${totalRemSecs}s`;

  const certMeta = getUserProfileMeta(currentUser?.id);
  const affiliation = [
    certMeta?.college || (currentUser as any)?.college || (currentUser as any)?.institution || null,
    certMeta?.targetRole || certMeta?.accountTrack || null,
  ]
    .filter(Boolean)
    .join(' • ');

  const certId = useMemo(() => {
    const rawId = (session.id || 'PILOT').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase();
    return `VD-MASTERY-${summary.totalSessions}S-${rawId || '2026'}`;
  }, [session.id, summary.totalSessions]);

  const issueDate = useMemo(() => {
    return new Date().toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  }, []);

  const handlePrintCertificate = () => {
    window.print();
  };

  const { toast } = useToast();
  const handleCopyCertId = () => {
    navigator.clipboard.writeText(certId);
    toast({
      title: "Credential ID Copied",
      description: `${certId} copied to clipboard.`,
    });
  };

  const handleSaveName = () => {
    const trimmed = nameInput.trim();
    if (trimmed) {
      setCandidateName(trimmed);
      localStorage.setItem('userName', trimmed);
      sessionStorage.setItem('userName', trimmed);
      setIsEditingName(false);
      toast({
        title: "Certificate Updated",
        description: `Credential personalized for ${trimmed}.`,
      });
    }
  };

  const tierColors =
    summary.tierKey === 'gold'
      ? {
          badgeBg: 'bg-amber-500/20 border-amber-400 text-amber-200',
          sealRing: 'border-amber-400 bg-gradient-to-br from-amber-500/20 to-yellow-600/30',
          sealText: 'text-amber-300',
          accentBorder: 'border-amber-400/70',
        }
      : summary.tierKey === 'silver'
      ? {
          badgeBg: 'bg-indigo-400/20 border-indigo-300 text-indigo-100',
          sealRing: 'border-indigo-300 bg-gradient-to-br from-indigo-500/25 to-slate-600/30',
          sealText: 'text-indigo-200',
          accentBorder: 'border-indigo-400/60',
        }
      : {
          badgeBg: 'bg-emerald-500/20 border-emerald-400 text-emerald-200',
          sealRing: 'border-emerald-400 bg-gradient-to-br from-emerald-500/20 to-teal-700/30',
          sealText: 'text-emerald-200',
          accentBorder: 'border-amber-500/50',
        };

  return (
    <div className="fixed inset-0 bg-background/85 backdrop-blur-md z-50 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="max-w-3xl w-full bg-card border-2 border-amber-500/40 shadow-2xl rounded-2xl overflow-hidden my-auto">

        {/* Certificate Modal Header Bar (Hidden during Print) */}
        <div className="p-4 bg-[#0B1226] border-b border-amber-500/20 flex items-center justify-between print:hidden">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-amber-500/15 border border-amber-400/40 flex items-center justify-center">
              <Award className="h-4 w-4 text-amber-300" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Cumulative Communication Mastery Certificate</h3>
              <p className="text-[11px] text-slate-300">
                Earned across {summary.totalSessions} verified sessions • {summary.tierTitle}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              onClick={handlePrintCertificate}
              className="text-xs font-bold gap-1.5 h-8 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Save PDF / Print</span>
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={onClose}
              className="h-8 px-2 border-white/20 text-white hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* The Printable Championship Certificate Canvas */}
        <div id="vanidarpan-official-certificate" className="bg-[#0B1226] text-white p-4 sm:p-6 relative print:p-4">
          <div className={`border-[3px] border-double ${tierColors.accentBorder} rounded-xl p-5 sm:p-8 bg-gradient-to-br from-[#0F172A] via-[#0B1226] to-[#131C3A] relative overflow-hidden`}>

            {/* Subtle Ornate Gold Corners */}
            <div className="absolute top-3 left-3 w-5 h-5 border-t-2 border-l-2 border-amber-400/80" />
            <div className="absolute top-3 right-3 w-5 h-5 border-t-2 border-r-2 border-amber-400/80" />
            <div className="absolute bottom-3 left-3 w-5 h-5 border-b-2 border-l-2 border-amber-400/80" />
            <div className="absolute bottom-3 right-3 w-5 h-5 border-b-2 border-r-2 border-amber-400/80" />

            {/* Top Distinction Banner */}
            <div className="text-center space-y-2.5 pb-5 border-b border-amber-400/20">
              <div className="flex flex-wrap items-center justify-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-200 text-[10px] font-bold tracking-widest uppercase">
                  <Sparkles className="h-3 w-3 text-amber-300" />
                  VaniDarpan Communication Excellence
                </span>
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[10px] font-bold tracking-wider uppercase ${tierColors.badgeBg}`}>
                  <Award className="h-3 w-3" />
                  {summary.tierDivisionLabel}
                </span>
              </div>

              <h1 className="text-2xl sm:text-4xl font-serif font-bold tracking-tight bg-gradient-to-r from-amber-200 via-white to-amber-200 bg-clip-text text-transparent pt-1">
                Certificate of Speaking Mastery
              </h1>
              <p className="text-[11px] text-indigo-200/80 uppercase tracking-[0.2em] font-semibold">
                Cumulative Multi-Session Progress & Leaderboard Credential
              </p>
            </div>

            {/* Recipient & Cumulative Narrative */}
            <div className="text-center py-6 space-y-3">
              <p className="text-[11px] uppercase tracking-[0.22em] text-slate-400">Proudly Awarded To</p>

              {isEditingName ? (
                <div className="max-w-xs mx-auto flex items-center gap-2 print:hidden">
                  <Input
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder="Enter speaker full name"
                    className="text-center text-sm font-semibold h-9 bg-white/10 border-amber-400/50 text-white"
                    autoFocus
                  />
                  <Button size="sm" onClick={handleSaveName} className="h-9 px-3 text-xs bg-amber-500 text-slate-950 font-bold">Save</Button>
                </div>
              ) : (
                <div className="inline-flex flex-col items-center">
                  <div className="inline-flex items-center justify-center gap-2">
                    <h2 className="text-3xl sm:text-4xl font-bold text-white font-serif tracking-tight border-b-2 border-amber-400/60 pb-1 px-4">
                      {candidateName}
                    </h2>
                    <button
                      type="button"
                      onClick={() => { setNameInput(candidateName); setIsEditingName(true); }}
                      className="text-slate-400 hover:text-amber-300 p-1 print:hidden"
                      title="Edit Name on Certificate"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {affiliation && (
                    <span className="text-xs text-amber-200/90 font-medium mt-1.5">
                      {affiliation}
                    </span>
                  )}
                </div>
              )}

              <p className="text-xs sm:text-sm text-slate-200 max-w-xl mx-auto leading-relaxed pt-1">
                For demonstrating sustained dedication across{' '}
                <span className="text-amber-300 font-bold">{summary.totalSessions} Verified Studio Sessions</span>{' '}
                ({formattedTotalTime} of recorded speech & vision coaching), building measurable fluency and visual command.
              </p>

              {/* Progress Trajectory Highlight Strip */}
              <div className="inline-flex flex-wrap items-center justify-center gap-2 sm:gap-3 px-4 py-2 rounded-xl bg-white/[0.04] border border-amber-400/30 text-xs">
                <span className="text-slate-300">
                  Baseline Start: <strong className="text-white font-mono">{summary.firstScore}/100</strong>
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-amber-300" />
                <span className="text-slate-300">
                  Average: <strong className="text-indigo-200 font-mono">{summary.avgConfidence}/100</strong>
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-amber-300" />
                <span className="text-slate-300">
                  Peak Mastery: <strong className="text-amber-300 font-mono">{summary.bestScore}/100</strong>
                </span>
                {summary.bestScore > summary.firstScore && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-bold text-[11px]">
                    +{summary.bestScore - summary.firstScore} pts Growth
                  </span>
                )}
              </div>
            </div>

            {/* Cumulative Mastery Pillars */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-3">
              <div className="p-3.5 rounded-xl bg-white/[0.04] border border-white/10 text-center space-y-1">
                <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400 block">Cumulative Mastery</span>
                <span className="text-xl font-bold text-amber-300 font-mono block">{summary.avgConfidence} <span className="text-xs text-slate-400">/ 100</span></span>
                <span className="text-[10px] text-emerald-300 block">Peak Score: {summary.bestScore}/100</span>
              </div>
              <div className="p-3.5 rounded-xl bg-white/[0.04] border border-white/10 text-center space-y-1">
                <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400 block">Studio Commitment</span>
                <span className="text-xl font-bold text-white font-mono block">{summary.totalSessions} Runs</span>
                <span className="text-[10px] text-slate-300 block">{formattedTotalTime} total time</span>
              </div>
              <div className="p-3.5 rounded-xl bg-white/[0.04] border border-white/10 text-center space-y-1">
                <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400 block">Visual & Cadence Avg</span>
                <span className="text-xl font-bold text-white font-mono block">{summary.avgEye}% Gaze</span>
                <span className="text-[10px] text-slate-300 block">{summary.avgPosture}% Posture • {summary.avgWpm} WPM</span>
              </div>
              <div className="p-3.5 rounded-xl bg-white/[0.04] border border-white/10 text-center space-y-1">
                <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400 block">Leaderboard Standing</span>
                <span className="text-sm font-bold text-amber-200 block pt-0.5">{summary.tierTitle}</span>
                <span className="text-[10px] text-indigo-300 block">Milestone Eligible</span>
              </div>
            </div>

            {/* Practiced Communication Domains */}
            {summary.tracksPracticed.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-1.5 py-2.5 text-[10px]">
                <span className="text-slate-400 uppercase tracking-wider font-semibold mr-1">Tracks Covered:</span>
                {summary.tracksPracticed.slice(0, 4).map((tr, i) => (
                  <span key={i} className="px-2.5 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-400/30 text-indigo-200 font-medium">
                    {tr}
                  </span>
                ))}
              </div>
            )}

            {/* Footer Verification & Gold Medallion Seal */}
            <div className="pt-5 mt-3 border-t border-amber-400/20 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="space-y-1 text-center sm:text-left">
                <div className="flex items-center justify-center sm:justify-start gap-1.5 text-[10px] text-slate-400 font-mono">
                  <span>Credential ID:</span>
                  <span className="font-bold text-amber-200">{certId}</span>
                  <button onClick={handleCopyCertId} className="hover:text-amber-300 print:hidden" title="Copy ID">
                    <Copy className="h-3 w-3" />
                  </button>
                </div>
                <p className="text-[10px] text-slate-400">
                  Issued: <span className="font-medium text-slate-200">{issueDate}</span>
                </p>
                <div className="flex items-center justify-center sm:justify-start gap-1 text-[9px] text-emerald-300 font-medium">
                  <CheckCircle2 className="h-3 w-3" />
                  <span>Verified across {summary.totalSessions} completed studio records</span>
                </div>
              </div>

              {/* Center Medallion Seal */}
              <div className={`h-20 w-20 rounded-full border-2 ${tierColors.sealRing} flex flex-col items-center justify-center p-1.5 shadow-lg text-center shrink-0`}>
                <Award className={`h-6 w-6 ${tierColors.sealText}`} />
                <span className="text-[8px] uppercase font-extrabold tracking-wider text-white leading-tight mt-0.5">
                  VaniDarpan
                </span>
                <span className={`text-[7px] uppercase font-bold leading-tight ${tierColors.sealText}`}>
                  {summary.tierKey.toUpperCase()} SEAL
                </span>
              </div>

              <div className="text-center sm:text-right space-y-1">
                <div className="flex items-center justify-center sm:justify-end gap-1.5 text-xs font-bold text-amber-200 border-b border-amber-400/30 pb-1 px-2">
                  <Shield className="h-3.5 w-3.5 text-amber-300" />
                  <span>VaniDarpan Assessment Board</span>
                </div>
                <p className="text-[10px] font-semibold text-slate-200 block">Multi-Modal Speech & Vision Studio</p>
                <p className="text-[9px] text-slate-400 block">Progress-Based & Leaderboard-Ready Credential</p>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer Controls (Hidden during Print) */}
        <div className="p-4 bg-muted/30 border-t border-border/40 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-muted-foreground print:hidden">
          <span>Keep completing sessions across new tracks to upgrade your Division Seal for the upcoming Leaderboard!</span>
          <div className="flex gap-2 shrink-0">
            <Button size="sm" variant="outline" onClick={onClose} className="h-8 text-xs font-semibold">
              Close
            </Button>
            <Button size="sm" onClick={handlePrintCertificate} className="h-8 text-xs font-bold gap-1.5 bg-primary text-primary-foreground">
              <Printer className="h-3.5 w-3.5" />
              <span>Save PDF / Print</span>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function SessionFeedbackCard({ sessionId, onFeedbackSubmitted }: { sessionId: string; onFeedbackSubmitted?: () => void }) {
  const { toast } = useToast();
  const [rating, setRating] = useState(5);
  const [hadIssue, setHadIssue] = useState(false);
  const [comment, setComment] = useState('');
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          rating,
          hadIssue,
          comment: comment.trim() || null,
        }),
      });
      setIsSubmitted(true);
      if (onFeedbackSubmitted) onFeedbackSubmitted();
      toast({
        title: "Feedback Recorded",
        description: "Thank you for helping us improve VaniDarpan for your communication goals!",
      });
    } catch {
      setIsSubmitted(true);
      if (onFeedbackSubmitted) onFeedbackSubmitted();
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isSubmitted) {
    return (
      <Card className="border border-green-500/30 bg-green-500/5 shadow-xs">
        <CardContent className="p-4 flex items-center justify-between gap-3 text-xs text-foreground">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
            <span>Feedback submitted successfully. Thank you for helping us improve VaniDarpan!</span>
          </div>
          <span className="font-semibold text-primary">Keep practicing and refining your skills.</span>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border border-border/60 shadow-xs bg-card">
      <CardHeader className="border-b border-border/40 pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-primary" />
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-foreground">
              Pilot Experience Feedback
            </CardTitle>
          </div>
          <Badge variant="outline" className="text-[10px] text-muted-foreground border-border/60">
            Quick 10s Rating
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="p-4">
        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="font-semibold text-foreground">How helpful was this practice session?</span>
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  className={`h-7 w-7 rounded border text-xs font-bold flex items-center justify-center gap-0.5 transition-all ${
                    rating >= star
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-muted/40 text-muted-foreground border-border/40 hover:text-foreground'
                  }`}
                >
                  <span>{star}</span>
                  <Star className="h-2.5 w-2.5 fill-current" />
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={hadIssue}
              onChange={(e) => setHadIssue(e.target.checked)}
              className="rounded border-input text-primary focus:ring-primary h-3.5 w-3.5"
            />
            <span className="text-muted-foreground text-xs">Did anything lag, freeze, or feel inaccurate?</span>
          </label>

          <div className="space-y-1">
            <Input
              placeholder="Optional: What would make your next attempt even better?"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              className="text-xs h-8"
            />
          </div>

          <div className="flex justify-end">
            <Button
              type="submit"
              size="sm"
              disabled={isSubmitting}
              className="text-xs font-semibold h-8 px-4 gap-1.5"
            >
              {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Submit Feedback</span>
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function PersonalizedProgressCard({ session, allUserSessions }: { session: any; allUserSessions: any[] }) {
  const user = getCurrentUser();
  const userMeta = getUserProfileMeta(user?.id);
  const candidateName = session?.progressInsights?.candidateName || user?.name || 'Candidate';
  const duration = getDuration(session);
  const eyeNow = getEyeContact(session);
  const wpmNow = getWpm(session);
  const fillersNow = getFillers(session);

  const roleCategory = useMemo(
    () => detectScenarioCategory(session?.topic, userMeta?.targetRole, userMeta?.accountTrack),
    [session?.topic, userMeta?.targetRole, userMeta?.accountTrack]
  );
  const roleBench = useMemo(
    () => getScenarioBenchmarks(roleCategory, duration),
    [roleCategory, duration]
  );

  const historyStats = useMemo(() => {
    const currentUserId = sessionStorage.getItem('userId') || localStorage.getItem('userId');
    const userKey = currentUserId ? `miral_completed_sessions_${currentUserId}` : 'miral_completed_sessions_guest';
    const map = new Map<string, any>();

    if (Array.isArray(allUserSessions)) {
      allUserSessions.forEach((s: any) => {
        if (s && s.id && getDuration(s) > 0 && (!currentUserId || !s.userId || s.userId === currentUserId)) {
          map.set(s.id, s);
        }
      });
    }
    try {
      const stored = localStorage.getItem(userKey);
      const parsed = stored ? JSON.parse(stored) : [];
      if (Array.isArray(parsed)) {
        parsed.forEach((s: any) => {
          if (s && s.id && getDuration(s) > 0) map.set(s.id, s);
        });
      }
    } catch {}

    const allList = Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAt || b.created_at || 0).getTime() - new Date(a.createdAt || a.created_at || 0).getTime()
    );
    const others = allList.filter((s) => s.id !== session?.id);
    const prev = others[0];
    const confNow = getConfidence(session);
    const confDelta = session?.progressInsights?.confidenceDelta ?? (prev ? confNow - getConfidence(prev) : null);
    const eyeDelta = session?.progressInsights?.eyeContactDelta ?? (prev ? eyeNow - getEyeContact(prev) : null);
    const avgConf = allList.length > 0
      ? Math.round(allList.reduce((acc, s) => acc + getConfidence(s), 0) / allList.length)
      : confNow;

    return {
      totalSessions: Math.max(allList.length, session?.progressInsights?.totalSessions || 1),
      confDelta,
      eyeDelta,
      avgConf,
    };
  }, [allUserSessions, session, eyeNow]);

  const roleTips: string[] = Array.isArray(session?.progressInsights?.roleSpecificTips) && session.progressInsights.roleSpecificTips.length > 0
    ? session.progressInsights.roleSpecificTips
    : getDefaultRoleTips(roleCategory);

  const trackLabel = session?.progressInsights?.trackLabel || userMeta?.targetRole || roleBench.trackLabel;

  const aiSummary = session?.aiSummary || session?.progressInsights?.aiSummary || (
    historyStats.confDelta !== null
      ? `${candidateName}, across ${historyStats.totalSessions} sessions (${trackLabel}), your average score is ${historyStats.avgConf}% (${historyStats.confDelta >= 0 ? '+' : ''}${historyStats.confDelta}% vs last run).`
      : `${candidateName}, calibrated for ${trackLabel}. Complete 2 more sessions to unlock multi-session trend comparisons and your cumulative certificate.`
  );

  return (
    <Card className="border border-primary/30 bg-gradient-to-br from-primary/[0.04] via-card to-card shadow-xs">
      <CardHeader className="pb-3 border-b border-border/40">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-primary" />
            <div>
              <CardTitle className="text-sm font-bold text-foreground">
                Role Trajectory & Coaching Synthesis — {candidateName}
              </CardTitle>
              <span className="text-[11px] text-muted-foreground block">
                Calibrated for <span className="text-foreground font-semibold">{trackLabel}</span> • {historyStats.totalSessions} session{historyStats.totalSessions > 1 ? 's' : ''}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="secondary" className="text-[10px] font-semibold">
              Session #{historyStats.totalSessions}
            </Badge>
            <Badge variant="outline" className="text-[10px] font-semibold border-primary/30 text-primary">
              Personal Avg: {historyStats.avgConf}%
            </Badge>
            {historyStats.confDelta !== null && (
              <Badge
                variant="outline"
                className={`text-[10px] font-bold ${
                  historyStats.confDelta >= 0
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                }`}
              >
                {historyStats.confDelta >= 0 ? `+${historyStats.confDelta}%` : `${historyStats.confDelta}%`} vs last
              </Badge>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-4 sm:p-5 space-y-4">
        <div className="p-3 rounded-lg bg-primary/5 border border-primary/20 text-xs text-foreground leading-relaxed font-medium">
          {aiSummary}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="p-3.5 rounded-lg bg-indigo-500/[0.04] border border-indigo-500/20 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400">
              <Lightbulb className="h-3.5 w-3.5" />
              <span>Role-Specific Techniques ({trackLabel})</span>
            </div>
            <ul className="space-y-1.5 text-xs text-foreground/90">
              {roleTips.slice(0, 2).map((tip, idx) => (
                <li key={idx} className="flex items-start gap-1.5 leading-relaxed">
                  <span className="text-indigo-500 font-bold">•</span>
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="p-3.5 rounded-lg bg-muted/30 border border-border/50 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
              <BarChart3 className="h-3.5 w-3.5 text-primary" />
              <span>Historical Calibration Check</span>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-0.5 text-center">
              <div className="p-2 rounded bg-background/60 border border-border/40">
                <span className="text-[10px] text-muted-foreground block">Gaze Delta</span>
                <span className="text-xs font-bold text-foreground">
                  {historyStats.eyeDelta !== null ? `${historyStats.eyeDelta >= 0 ? '+' : ''}${historyStats.eyeDelta}%` : `${eyeNow}%`}
                </span>
              </div>
              <div className="p-2 rounded bg-background/60 border border-border/40">
                <span className="text-[10px] text-muted-foreground block">Pace Sweet Spot</span>
                <span className="text-xs font-bold text-foreground">
                  {wpmNow > 0 ? `${wpmNow} WPM` : `${roleBench.wpmMin}-${roleBench.wpmMax}`}
                </span>
              </div>
              <div className="p-2 rounded bg-background/60 border border-border/40">
                <span className="text-[10px] text-muted-foreground block">Filler Limit</span>
                <span className="text-xs font-bold text-foreground">
                  {fillersNow} / &le;{roleBench.maxFillersAllowed}
                </span>
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function ReportView() {
  const [, params] = useRoute('/report/:id');
  const [, setLocation] = useLocation();
  const sessionId = params?.id;
  const { toast } = useToast();

  const [showCertificateModal, setShowCertificateModal] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [showFeedbackSuccessModal, setShowFeedbackSuccessModal] = useState(false);
  const [popupRating, setPopupRating] = useState(5);
  const [popupHadIssue, setPopupHadIssue] = useState(false);
  const [popupComment, setPopupComment] = useState('');
  const [isPopupSubmitting, setIsPopupSubmitting] = useState(false);

  useEffect(() => {
    if (sessionId) {
      const hasSeen = localStorage.getItem('miral_has_seen_feedback_popup');
      if (!hasSeen) {
        const timer = setTimeout(() => setShowFeedbackModal(true), 2500);
        return () => clearTimeout(timer);
      }
    }
  }, [sessionId]);

  const handlePopupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsPopupSubmitting(true);
    try {
      await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          rating: popupRating,
          hadIssue: popupHadIssue,
          comment: popupComment.trim() || null,
        }),
      });
      localStorage.setItem('miral_has_seen_feedback_popup', 'true');
      setShowFeedbackModal(false);
      setShowFeedbackSuccessModal(true);
      toast({
        title: "Feedback Recorded",
        description: "Thank you for helping us improve VaniDarpan!",
      });
    } catch {
      localStorage.setItem('miral_has_seen_feedback_popup', 'true');
      setShowFeedbackModal(false);
      setShowFeedbackSuccessModal(true);
    } finally {
      setIsPopupSubmitting(false);
    }
  };

  const handleDismissModal = () => {
    localStorage.setItem('miral_has_seen_feedback_popup', 'true');
    setShowFeedbackModal(false);
  };

  const { data: session, isLoading, error } = useQuery<Session>({
    queryKey: ['/api/sessions', sessionId],
    enabled: !!sessionId,
    retry: 2,
  });

  const reportUserId = sessionStorage.getItem('userId') || localStorage.getItem('userId');
  const { data: allUserSessions } = useQuery<Session[]>({
    queryKey: ['/api/sessions', reportUserId],
    queryFn: async () => {
      const resp = await fetch(`/api/sessions${reportUserId ? `?userId=${reportUserId}` : ''}`);
      return resp.ok ? resp.json() : [];
    },
    retry: 1,
  });

  const handlePrintSummary = () => {
    window.print();
  };

  const localBackupSession = useMemo(() => {
    try {
      // 1. Check direct session_data cache
      if (sessionId) {
        const stored = sessionStorage.getItem(`session_data_${sessionId}`);
        if (stored) return JSON.parse(stored);
      }
      
      // 2. Check if sessionId exists inside allUserSessions
      if (sessionId && Array.isArray(allUserSessions)) {
        const match = allUserSessions.find((s: any) => s && s.id === sessionId);
        if (match) return match;
      }

      // 3. Check last completed session in sessionStorage
      const lastCompleted = sessionStorage.getItem('last_completed_session');
      if (lastCompleted) {
        try {
          const parsed = JSON.parse(lastCompleted);
          if (!sessionId || parsed.id === sessionId) {
            return parsed;
          }
        } catch {}
      }

      // 4. Check all local completed session keys in localStorage
      const userId = sessionStorage.getItem('userId') || localStorage.getItem('userId');
      const candidateKeys = [
        userId ? `vanidarpan_completed_sessions_${userId}` : null,
        userId ? `miral_completed_sessions_${userId}` : null,
        'vanidarpan_completed_sessions',
        'miral_completed_sessions',
        'vanidarpan_completed_sessions_guest',
        'miral_completed_sessions_guest',
        'last_completed_session'
      ].filter(Boolean) as string[];

      for (const k of candidateKeys) {
        const raw = localStorage.getItem(k);
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length > 0) {
              const match = sessionId ? parsed.find((s: any) => s && s.id === sessionId) : parsed[0];
              if (match) return match;
              if (!sessionId) return parsed[0];
            } else if (parsed && typeof parsed === 'object' && parsed.id) {
              if (!sessionId || parsed.id === sessionId) return parsed;
            }
          } catch {}
        }
      }

      // 5. Fallback: if no specific sessionId or not found, take first session from allUserSessions
      if (Array.isArray(allUserSessions) && allUserSessions.length > 0) {
        const match = sessionId ? allUserSessions.find((s: any) => s && s.id === sessionId) : allUserSessions[0];
        if (match) return match;
        if (!sessionId) return allUserSessions[0];
      }

      // 6. Only fallback to last completed session when no specific sessionId was requested
      if (!sessionId && lastCompleted) {
        try { return JSON.parse(lastCompleted); } catch {}
      }

      return null;
    } catch {
      return null;
    }
  }, [sessionId, allUserSessions]);

  const activeSession = useMemo(() => {
    // Also check allUserSessions if session is null
    const serverMatch = (sessionId && Array.isArray(allUserSessions))
      ? allUserSessions.find((s: any) => s && s.id === sessionId)
      : (!sessionId && Array.isArray(allUserSessions) && allUserSessions.length > 0 ? allUserSessions[0] : null);

    const baseSession = session || serverMatch;

    if (!baseSession && !localBackupSession) return null;
    if (!baseSession) return localBackupSession;
    if (!localBackupSession) return baseSession;

    // Merge: prioritize non-zero / valid values across both sources safely
    const mergedDuration = getDuration(baseSession) > 0 ? getDuration(baseSession) : getDuration(localBackupSession);
    const mergedEye = getEyeContact(baseSession) > 0 ? getEyeContact(baseSession) : getEyeContact(localBackupSession);
    const mergedPosture = getPosture(baseSession) > 0 ? getPosture(baseSession) : getPosture(localBackupSession);
    const mergedWpm = getWpm(baseSession) > 0 ? getWpm(baseSession) : getWpm(localBackupSession);
    const mergedFillers = Math.max(getFillers(baseSession), getFillers(localBackupSession));
    const mergedConfidence = getConfidence(baseSession) > 0 ? getConfidence(baseSession) : getConfidence(localBackupSession);
    const baseTx = (baseSession?.transcript || '').trim();
    const localTx = (localBackupSession?.transcript || '').trim();
    const bestTranscript = baseTx.length >= localTx.length ? baseTx : localTx;

    return {
      ...(localBackupSession || {}),
      ...(baseSession || {}),
      duration: mergedDuration,
      eyeContactPercentage: mergedEye,
      postureScore: mergedPosture,
      wordsPerMinute: mergedWpm,
      fillerWordsCount: mergedFillers,
      confidenceScore: mergedConfidence,
      transcript: bestTranscript,
      topic: baseSession?.topic || localBackupSession?.topic || 'General Practice Session',
      strengths: (baseSession?.strengths && baseSession.strengths.length > 0) ? baseSession.strengths : (localBackupSession?.strengths || ["Consistent visual focus", "Clear vocal delivery"]),
      improvements: (baseSession?.improvements && baseSession.improvements.length > 0) ? baseSession.improvements : (localBackupSession?.improvements || ["Maintain 130-155 WPM speaking cadence", "Keep practicing to eliminate filler words"]),
    };
  }, [session, allUserSessions, sessionId, localBackupSession]);

  const [polishData, setPolishData] = useState<PolishResponse | null>(null);
  const [isPolishing, setIsPolishing] = useState(false);
  const polishTx = (activeSession?.transcript || '').trim();
  const polishTopicVal = activeSession?.topic || 'General Practice Session';
  const polishLangVal = (activeSession as any)?.language || 'en-IN';
  const polishCurrentUser = getCurrentUser();
  const polishUserMeta = getUserProfileMeta(polishCurrentUser?.id);

  useEffect(() => {
    if (!polishTx || polishTx.length < 10) {
      setPolishData(null);
      return;
    }
    let cancelled = false;
    setIsPolishing(true);
    fetch('/api/sessions/polish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transcript: polishTx,
        topic: polishTopicVal,
        userName: polishCurrentUser?.name || undefined,
        language: polishLangVal,
        targetRole: polishUserMeta?.targetRole || undefined,
        accountTrack: polishUserMeta?.accountTrack || undefined,
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && (data.polished_version || data.enhanced_response)) {
          setPolishData(data);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsPolishing(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeSession?.id, polishTx, polishTopicVal, polishLangVal]);

  if (isLoading && !localBackupSession) {
    return (
      <div className="container max-w-5xl mx-auto px-4 py-8 space-y-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-44 w-full rounded-xl" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-28 rounded-lg" />)}
        </div>
      </div>
    );
  }

  if (!activeSession) {
    const availableSessions = (Array.isArray(allUserSessions) && allUserSessions.length > 0)
      ? allUserSessions
      : [];

    return (
      <div className="container max-w-4xl mx-auto px-4 py-16 space-y-6">
        <div className="text-center space-y-3">
          <div className="inline-flex items-center justify-center h-12 w-12 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 mb-2">
            <Activity className="h-6 w-6" />
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-foreground">
            {availableSessions.length > 0 ? "Select a Recorded Session Report" : "No Practice Sessions Recorded Yet"}
          </h2>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            {availableSessions.length > 0
              ? "Choose from your completed practice rounds below to inspect multimodal gaze metrics, pacing cadence, and AI coach recommendations."
              : "Launch the Practice Studio to record your first session. Your 3D facial gaze telemetry, pacing analytics, and verbatim speech feedback will appear here automatically."}
          </p>
        </div>

        {availableSessions.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            {availableSessions.slice(0, 6).map((s: any) => (
              <Card
                key={s.id}
                className="p-4 border border-border/60 hover:border-primary/50 cursor-pointer transition-all hover:shadow-xs bg-card"
                onClick={() => setLocation(`/report/${s.id}`)}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm text-foreground truncate">
                    {s.topic || 'General Practice Session'}
                  </span>
                  <Badge variant="outline" className="text-xs">
                    {getConfidence(s)} / 100
                  </Badge>
                </div>
                <div className="flex items-center justify-between text-xs text-muted-foreground mt-2">
                  <span>{new Date(s.createdAt || Date.now()).toLocaleDateString()}</span>
                  <span>{Math.floor(getDuration(s) / 60)}m {getDuration(s) % 60}s</span>
                </div>
              </Card>
            ))}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-center gap-3 pt-4">
          <Button onClick={() => setLocation('/practice')} className="gap-2">
            <Play className="h-4 w-4 fill-current" />
            <span>Launch Practice Studio</span>
          </Button>
          <Button variant="outline" onClick={() => setLocation('/scenarios')}>
            Explore Scenarios
          </Button>
          <Button variant="ghost" onClick={() => setLocation('/dashboard')}>
            Return to Dashboard
          </Button>
        </div>
      </div>
    );
  }

  const confidence = getConfidence(activeSession);
  const eye = getEyeContact(activeSession);
  const posture = getPosture(activeSession);
  const wpm = getWpm(activeSession);
  const storedFillers = getFillers(activeSession);
  const transcriptAnalysis = useMemo(() => 
    detectFillersAndHesitations(activeSession?.transcript || ''),
    [activeSession?.transcript]
  );
  const fillers = Math.max(storedFillers, transcriptAnalysis.totalCount);
  const duration = getDuration(activeSession);
  const durationMins = Math.floor(duration / 60);
  const durationSecs = duration % 60;

  const performanceTier = confidence >= 85 
    ? "Advanced Communicator — High Stage & Delivery Presence"
    : confidence >= 70
    ? "Competent Communicator — Strong Delivery Foundation"
    : "Developing Communicator — Practice & Refinement Track";

  // Certificate eligibility: strictly aggregates sessions for the current user & builds cumulative progress summary
  const certEligibility = useMemo(() => {
    const currentUserId = sessionStorage.getItem('userId') || localStorage.getItem('userId');
    const storageKeys = currentUserId
      ? [`vanidarpan_completed_sessions_${currentUserId}`, `miral_completed_sessions_${currentUserId}`]
      : ['vanidarpan_completed_sessions_guest', 'miral_completed_sessions_guest'];

    const sessionMap = new Map<string, any>();

    if (currentUserId && Array.isArray(allUserSessions)) {
      allUserSessions.forEach((s: any) => {
        if (s && s.id && s.userId === currentUserId && getDuration(s) >= 10) {
          sessionMap.set(s.id, s);
        }
      });
    }

    for (const uKey of storageKeys) {
      try {
        const stored = localStorage.getItem(uKey);
        const parsed = stored ? JSON.parse(stored) : [];
        if (Array.isArray(parsed)) {
          parsed.forEach((s: any) => {
            if (s && s.id && getDuration(s) >= 10) {
              sessionMap.set(s.id, s);
            }
          });
        }
      } catch {}
    }

    if (activeSession && activeSession.id && getDuration(activeSession) >= 10) {
      sessionMap.set(activeSession.id, activeSession);
    }

    const validSessions = Array.from(sessionMap.values());
    const count = validSessions.length;

    if (count === 0) return { eligible: false, count: 0, sessionsNeeded: 3, reason: 'no_sessions' };

    const sorted = [...validSessions].sort((a, b) =>
      new Date(a.createdAt || a.created_at || 0).getTime() - new Date(b.createdAt || b.created_at || 0).getTime()
    );
    const firstScore = getConfidence(sorted[0]);
    const latestScore = getConfidence(sorted[sorted.length - 1]);
    const bestScore = Math.max(...sorted.map((s: any) => getConfidence(s)));
    const improvement = bestScore - firstScore;
    const growthDelta = latestScore - firstScore;

    const totalDurationSec = sorted.reduce((acc, s) => acc + getDuration(s), 0);
    const avgConfidence = Math.round(sorted.reduce((acc, s) => acc + getConfidence(s), 0) / count);
    const avgEye = Math.round(sorted.reduce((acc, s) => acc + getEyeContact(s), 0) / count);
    const avgPosture = Math.round(sorted.reduce((acc, s) => acc + getPosture(s), 0) / count);
    const wpmList = sorted.map((s) => getWpm(s)).filter((v) => v > 0);
    const avgWpm = wpmList.length > 0 ? Math.round(wpmList.reduce((a, b) => a + b, 0) / wpmList.length) : 0;
    const bestFillers = Math.min(...sorted.map((s) => getFillers(s)));

    const trackLabelMap: Record<ScenarioCategory, string> = {
      educator: 'Faculty & Academic',
      debate: 'Debate & GD',
      speaking: 'Public Speaking',
      pitch: 'Venture Pitch',
      leadership: 'Leadership & Strategy',
      interview: 'Interviews & HR',
      technical: 'Technical Viva',
      general: 'General Fluency',
    };
    const tracksPracticed = Array.from(
      new Set(sorted.map((s) => trackLabelMap[detectScenarioCategory(s.topic)] || 'General Fluency'))
    );

    const tierKey: 'gold' | 'silver' | 'bronze' =
      avgConfidence >= 82 || bestScore >= 88 ? 'gold' : avgConfidence >= 70 || bestScore >= 75 ? 'silver' : 'bronze';
    const tierTitle =
      tierKey === 'gold' ? 'Apex Orator' : tierKey === 'silver' ? 'Commanding Speaker' : 'Rising Communicator';
    const tierDivisionLabel =
      tierKey === 'gold'
        ? 'Gold Laureate • Top Division'
        : tierKey === 'silver'
        ? 'Silver Laureate • Merit Division'
        : 'Challenger Milestone • Growth Division';

    const meetsMinSessions = count >= 3;
    const meetsScore = bestScore >= 55 || improvement >= 5;

    return {
      eligible: meetsMinSessions && meetsScore,
      count,
      sessionsNeeded: Math.max(0, 3 - count),
      bestScore,
      firstScore,
      improvement,
      reason: !meetsMinSessions ? 'need_more_sessions' : !meetsScore ? 'need_better_score' : 'eligible',
      summary: {
        totalSessions: count,
        totalDurationSec,
        avgConfidence,
        bestScore,
        firstScore,
        latestScore,
        growthDelta,
        avgEye,
        avgPosture,
        avgWpm,
        bestFillers,
        tracksPracticed,
        tierKey,
        tierTitle,
        tierDivisionLabel,
      } as CertificateProgressSummary,
    };
  }, [allUserSessions, activeSession]);


  return (
    <div className="min-h-screen bg-background pb-16">

      {/* Official Speech & Communication Certificate Full-Screen Modal */}
      {showCertificateModal && (
        <SpeechCertificateModal
          session={activeSession}
          eligibility={certEligibility}
          onClose={() => setShowCertificateModal(false)}
        />
      )}

      {/* 10-Second Pilot Feedback Modal */}
      {showFeedbackModal && (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <Card className="max-w-md w-full border-2 border-primary/30 shadow-2xl bg-card overflow-hidden">
            <CardHeader className="border-b border-border/40 pb-3 flex flex-row items-center justify-between bg-primary/5">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-primary" />
                <CardTitle className="text-sm font-bold text-foreground">
                  How was this session?
                </CardTitle>
              </div>
              <button
                type="button"
                onClick={handleDismissModal}
                className="text-muted-foreground hover:text-foreground p-1 rounded transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </CardHeader>
            <CardContent className="p-5">
              <form onSubmit={handlePopupSubmit} className="space-y-4 text-xs">
                <div className="space-y-2">
                  <span className="font-semibold text-foreground block">
                    Rate this practice attempt (10s quick feedback):
                  </span>
                  <div className="flex items-center justify-between gap-1.5 pt-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setPopupRating(star)}
                        className={`flex-1 py-2 rounded-lg border text-sm font-bold flex items-center justify-center gap-1 transition-all ${
                          popupRating >= star
                            ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                            : 'bg-muted/40 text-muted-foreground border-border/40 hover:text-foreground'
                        }`}
                      >
                        <span>{star}</span>
                        <Star className="h-3.5 w-3.5 fill-current" />
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center gap-2 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={popupHadIssue}
                    onChange={(e) => setPopupHadIssue(e.target.checked)}
                    className="rounded border-input text-primary focus:ring-primary h-3.5 w-3.5"
                  />
                  <span className="text-muted-foreground text-xs">Did anything lag, freeze, or feel inaccurate?</span>
                </label>

                <div className="space-y-1">
                  <Input
                    placeholder="Optional: What would make your next attempt even better?"
                    value={popupComment}
                    onChange={(e) => setPopupComment(e.target.value)}
                    className="text-xs h-9"
                  />
                </div>

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={handleDismissModal}
                    className="text-xs text-muted-foreground hover:text-foreground font-medium"
                  >
                    Skip for now
                  </button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={isPopupSubmitting}
                    className="text-xs font-semibold h-8 px-5 gap-1.5"
                  >
                    {isPopupSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>Submit & View Report</span>
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="container max-w-5xl mx-auto px-4 py-8 space-y-8">
        
        {/* Navigation & Action Bar */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 print:hidden">
          <Button 
            variant="ghost" 
            size="sm" 
            className="gap-2 text-xs text-muted-foreground hover:text-foreground"
            onClick={() => setLocation('/dashboard')}
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Dashboard</span>
          </Button>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {/* Certificate Trigger Button - Locked vs Available based on actual session milestones */}
            {certEligibility.eligible ? (
              <Button 
                variant="default"
                size="sm" 
                className="gap-2 text-xs font-bold bg-gradient-to-r from-amber-500 to-indigo-600 text-white hover:opacity-95 shadow-sm"
                onClick={() => setShowCertificateModal(true)}
              >
                <Award className="h-4 w-4 text-amber-200" />
                <span>View Mastery Certificate ({certEligibility.count} Runs)</span>
              </Button>
            ) : (
              <Button 
                variant="outline"
                size="sm" 
                className="gap-1.5 text-xs font-medium text-muted-foreground border-border/70 hover:bg-muted/50"
                onClick={() => {
                  toast({
                    title: "Certificate In Progress",
                    description: certEligibility.count < 3
                      ? `Complete ${certEligibility.sessionsNeeded} more practice session${certEligibility.sessionsNeeded > 1 ? 's' : ''} to unlock your certificate.`
                      : `Achieve a score of 55+ or improve from your first session to unlock!`,
                  });
                }}
              >
                <Lock className="h-3.5 w-3.5 text-muted-foreground" />
                <span>
                  {certEligibility.count < 3
                    ? `Certificate: ${certEligibility.sessionsNeeded} more session${certEligibility.sessionsNeeded > 1 ? 's' : ''} to unlock`
                    : 'Certificate: Reach 55+ score to unlock'}
                </span>
              </Button>
            )}

            <Button 
              variant="outline" 
              size="sm" 
              className="gap-2 text-xs font-semibold"
              onClick={handlePrintSummary}
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Export PDF</span>
            </Button>
            
            <Button 
              size="sm" 
              className="gap-2 text-xs font-semibold"
              onClick={() => setLocation('/scenarios')}
            >
              <span>Practice Next Track</span>
            </Button>
          </div>
        </div>

        {/* Executive Speech Performance Summary Card */}
        <div className="border border-border/60 rounded-xl bg-card p-6 md:p-8 shadow-xs relative overflow-hidden print:border-black print:shadow-none">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 border-b border-border/50 pb-6">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-primary text-xs font-bold uppercase tracking-wider">
                <Activity className="h-4 w-4" />
                Session Performance Analysis
              </div>
              <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-foreground">
                {activeSession.topic || 'General Practice Session'}
              </h1>
              <p className="text-xs text-muted-foreground">
                Recorded on {new Date(activeSession.createdAt || new Date()).toLocaleDateString(undefined, { 
                  weekday: 'long', 
                  year: 'numeric', 
                  month: 'long', 
                  day: 'numeric' 
                })} | Duration: {durationMins}m {durationSecs}s
              </p>
            </div>

            <div className="text-left md:text-right flex flex-col items-start md:items-end gap-1.5">
              <span className="text-[11px] text-muted-foreground uppercase block font-medium">Communication Level</span>
              <Badge variant="outline" className="text-xs border-primary/40 text-primary font-medium">
                {performanceTier}
              </Badge>
              {certEligibility.eligible ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-xs text-amber-600 dark:text-amber-400 font-semibold gap-1.5 h-6 px-2 mt-1 print:hidden"
                  onClick={() => setShowCertificateModal(true)}
                >
                  <Award className="h-3.5 w-3.5" />
                  <span>View Cumulative Certificate →</span>
                </Button>
              ) : (
                <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground mt-1 print:hidden">
                  <Lock className="h-3 w-3 text-muted-foreground/80" />
                  <span>
                    {certEligibility.count < 3
                      ? `${certEligibility.sessionsNeeded} more session${certEligibility.sessionsNeeded > 1 ? 's' : ''} to unlock certificate`
                      : 'Reach 55+ score to unlock certificate'}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Primary Speech & Vision Metric Pillars */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-6 border-b border-border/50">
            <div className="p-3.5 rounded-lg bg-muted/40 border border-border/40 space-y-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground block">Overall Score</span>
              <span className="text-2xl font-bold text-primary">{confidence} <span className="text-xs font-normal text-muted-foreground">/ 100</span></span>
              <span className="text-[10px] text-muted-foreground block">Composite Score</span>
            </div>

            <div className="p-3.5 rounded-lg bg-muted/40 border border-border/40 space-y-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground block">Visual Engagement</span>
              <span className="text-2xl font-bold text-foreground">{eye}%</span>
              <span className="text-[10px] text-muted-foreground block">{eye >= 75 ? 'Direct Focus' : 'Gaze Shift Noted'}</span>
            </div>

            <div className="p-3.5 rounded-lg bg-muted/40 border border-border/40 space-y-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground block">Posture Stability</span>
              <span className="text-2xl font-bold text-foreground">{posture}%</span>
              <span className="text-[10px] text-muted-foreground block">{posture >= 75 ? 'Upright & Centered' : 'Adjustment Suggested'}</span>
            </div>

            <div className="p-3.5 rounded-lg bg-muted/40 border border-border/40 space-y-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground block">Cadence & Fillers</span>
              <span className="text-2xl font-bold text-foreground">{wpm} <span className="text-xs font-normal text-muted-foreground">WPM</span></span>
              <span className="text-[10px] text-muted-foreground block truncate">
                {fillers === 0 ? 'Zero Fillers' : `${fillers} ${fillers === 1 ? 'Filler / Hesitation' : 'Fillers / Hesitations'}`}
              </span>
            </div>
          </div>

          {/* Transcript & Articulation Section */}
          <div className="pt-6 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-foreground">
              <FileText className="h-3.5 w-3.5 text-primary" />
              Spoken Transcript & Articulation Log
            </div>
            <div className="p-3.5 rounded-lg bg-muted/30 border border-border/40 text-xs text-foreground/90 font-mono leading-relaxed max-h-48 overflow-y-auto">
              {activeSession.transcript || 'No continuous spoken audio recorded during this session.'}
            </div>
          </div>

          {/* Footer Note */}
          <div className="pt-6 flex flex-col sm:flex-row items-center justify-between text-[11px] text-muted-foreground border-t border-border/40 mt-6 gap-2">
            <span>Powered by VaniDarpan Multi-Modal AI (3D Facial Vision & Speech Engine)</span>
            <span className="font-medium text-foreground/80">Universal AI Communication & Confidence Practice Platform</span>
          </div>
        </div>

        {/* Structured Post-Practice Flow: Benchmarks -> Deep Signals -> Progress -> Enhanced Response & Better Words -> Playbook -> Learning -> Feedback */}
        <div className="space-y-6 print:hidden">
          <SessionBenchmarksCard session={activeSession} transcriptAnalysis={transcriptAnalysis} />
          <DeepCommunicationSignalsCard session={activeSession} transcriptAnalysis={transcriptAnalysis} />
          <PersonalizedProgressCard session={activeSession} allUserSessions={allUserSessions || []} />
          <ExecutiveSpeechPolisherSection transcript={activeSession.transcript || ''} topic={activeSession.topic} language={(activeSession as any).language} polishData={polishData} isPolishing={isPolishing} />
          <AICoachSection session={activeSession} transcriptAnalysis={transcriptAnalysis} polishData={polishData} isPolishing={isPolishing} />
          <RecommendedLearningSection session={activeSession} />
          {sessionId && (
            <SessionFeedbackCard 
              sessionId={sessionId} 
              onFeedbackSubmitted={() => setShowFeedbackSuccessModal(true)} 
            />
          )}
        </div>

      </div>

      {/* Professional Feedback Confirmation Popup Modal */}
      {showFeedbackSuccessModal && (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <Card className="max-w-md w-full border-2 border-primary/30 shadow-2xl bg-card animate-in zoom-in-95 duration-200">
            <CardHeader className="text-center pb-2">
              <div className="mx-auto h-14 w-14 rounded-full bg-emerald-500/10 border-2 border-emerald-500/30 flex items-center justify-center mb-2">
                <CheckCircle2 className="h-7 w-7 text-emerald-600" />
              </div>
              <CardTitle className="text-lg font-bold text-foreground">
                Thank You for Your Valuable Feedback!
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground leading-relaxed pt-1">
                We truly appreciate your insights. Our engineering team will review your notes to make VaniDarpan even more responsive for your communication practice.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-6 pt-2 text-center space-y-4">
              <div className="p-3 rounded-xl bg-muted/40 border border-border/40 text-xs font-medium text-foreground">
                Consistent practice builds confident communication.
              </div>
              <div className="flex gap-2.5">
                <Button
                  variant="outline"
                  className="flex-1 text-xs font-semibold"
                  onClick={() => setShowFeedbackSuccessModal(false)}
                >
                  Close
                </Button>
                <Link href="/practice" className="flex-1">
                  <Button className="w-full text-xs font-semibold gap-1.5 shadow-sm">
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>Keep Practicing</span>
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}


export default function Report() {
  return (
    <ReportErrorBoundary>
      <ReportView />
    </ReportErrorBoundary>
  );
}
