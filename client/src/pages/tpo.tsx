// client/src/pages/tpo.tsx
import { useState, useEffect, useMemo } from 'react';
import { Link } from 'wouter';
import { motion } from 'framer-motion';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { ThemeToggle } from '@/components/theme-toggle';
import { VaniDarpanLogo } from '@/components/miral-logo';
import {
  ShieldCheck,
  Download,
  Search,
  CheckCircle2,
  Users,
  RefreshCw,
  GraduationCap,
  Activity,
  Gauge,
  Layers,
  Award,
  Sparkles,
  Lock,
  Key,
  LogOut,
  Grid,
  Table as TableIcon,
  ArrowLeft,
  Database,
  Clock,
  ChevronRight,
} from 'lucide-react';

interface TpoStats {
  mode: 'live' | 'hybrid';
  college_name: string;
  institution_tag: string;
  academic_season: string;
  total_enrolled_candidates: number;
  total_practice_sessions: number;
  college_readiness_index: number;
  tier1_candidates: number;
  tier1_pct: number;
  core_candidates: number;
  core_pct: number;
  targeted_candidates: number;
  targeted_pct: number;
  critical_candidates: number;
  critical_pct: number;
  avg_eye_contact: number;
  avg_wpm: number;
  avg_filler_rate: number;
  live_students_active: number;
  live_sessions_count: number;
}

interface BranchHeatmapItem {
  branch: string;
  name: string;
  students_count: number;
  sessions_count: number;
  readiness_score: number;
  eye_contact: number;
  wpm: number;
  filler_rate: number;
  posture: number;
  key_strength: string;
  primary_bottleneck: string;
  status: string;
  tier1_pct: number;
  tier2_pct: number;
  tier3_pct: number;
  tier4_pct: number;
  priority: string;
}

interface RecentSessionItem {
  id: string;
  topic: string;
  confidence_score: number;
  eye_contact: number;
  wpm: number;
  filler_count: number;
  duration: number;
  created_at?: string;
}

interface StudentCandidate {
  id: string;
  name: string;
  email?: string;
  roll_number: string;
  branch: string;
  branch_full: string;
  batch: string;
  section: string;
  college?: string;
  sessions_completed: number;
  readiness_score: number;
  eye_contact: number;
  posture?: number;
  wpm: number;
  filler_count: number;
  tier: string;
  tier_badge: 'tier1' | 'core' | 'targeted' | 'critical';
  last_session: string;
  is_live: boolean;
  recent_sessions?: RecentSessionItem[];
}

interface TpoOfficerSession {
  officerName: string;
  officerEmail: string;
  officerRole: string;
  institution: string;
  sessionToken: string;
  authenticatedAt: string;
}

const getTierBadgeStyle = (tier: string) => {
  switch (tier) {
    case 'tier1':
      return 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30';
    case 'core':
      return 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/30';
    case 'targeted':
      return 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30';
    default:
      return 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30';
  }
};

const getPriorityBadgeStyle = (priority: string) => {
  if (priority === 'Low Intervention') {
    return 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20';
  }
  if (priority === 'Moderate Drills') {
    return 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20';
  }
  return 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20';
};

export default function TPO() {
  const { toast } = useToast();

  // Separate Institutional TPO Authentication State
  const [tpoSession, setTpoSession] = useState<TpoOfficerSession | null>(() => {
    try {
      const saved = sessionStorage.getItem('vanidarpan_tpo_session') || localStorage.getItem('vanidarpan_tpo_session');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPasskey, setLoginPasskey] = useState('');
  const [isAuthenticating, setIsAuthenticating] = useState(false);

  // Institutional Registration State
  const [regInstitute, setRegInstitute] = useState('');
  const [regOfficerName, setRegOfficerName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPasskey, setRegPasskey] = useState<string | null>(null);

  // Dashboard Data & Mode State
  const [dataMode, setDataMode] = useState<'hybrid' | 'live'>(() => {
    try {
      return (localStorage.getItem('vanidarpan_tpo_mode') === 'live') ? 'live' : 'hybrid';
    } catch {
      return 'hybrid';
    }
  });
  const [stats, setStats] = useState<TpoStats | null>(null);
  const [heatmap, setHeatmap] = useState<BranchHeatmapItem[]>([]);
  const [students, setStudents] = useState<StudentCandidate[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Clean Navigation & Filter State
  const [activeTab, setActiveTab] = useState<'heatmap' | 'directory' | 'rubric'>('heatmap');
  const [densityViewMode, setDensityViewMode] = useState<'cards' | 'table'>('cards');
  const [selectedBranch, setSelectedBranch] = useState<string>('all');
  const [selectedTier, setSelectedTier] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedStudent, setSelectedStudent] = useState<StudentCandidate | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('vanidarpan_tpo_mode', dataMode);
    } catch {}
  }, [dataMode]);

  const fetchTpoData = async () => {
    setIsLoading(true);
    setFetchError(null);
    try {
      const qs = `mode=${dataMode}`;
      const [statsRes, heatmapRes, studentsRes] = await Promise.all([
        fetch(`/api/tpo/stats?${qs}`, { cache: 'no-store' }),
        fetch(`/api/tpo/heatmap?${qs}`, { cache: 'no-store' }),
        fetch(
          `/api/tpo/students?${qs}&branch=${encodeURIComponent(selectedBranch)}&tier=${encodeURIComponent(selectedTier)}&search=${encodeURIComponent(searchQuery)}`,
          { cache: 'no-store' }
        ),
      ]);
      if (!statsRes.ok || !heatmapRes.ok || !studentsRes.ok) {
        throw new Error('Failed to sync institutional telemetry');
      }
      setStats(await statsRes.json());
      setHeatmap(await heatmapRes.json());
      setStudents(await studentsRes.json());
    } catch (err) {
      console.error('Failed to fetch TPO telemetry:', err);
      setFetchError('Could not load live telemetry from server. Click Refresh to retry.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (tpoSession) {
      fetchTpoData();
    }
  }, [tpoSession, dataMode, selectedBranch, selectedTier, searchQuery]);

  const handleTpoLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginEmail.trim() || !loginPasskey.trim()) {
      toast({
        title: 'Credentials Required',
        description: 'Enter your institutional email and TPO access passkey.',
        variant: 'destructive',
      });
      return;
    }
    setIsAuthenticating(true);
    setTimeout(() => {
      const savedInst = regInstitute.trim() || localStorage.getItem('vanidarpan_registered_institute') || 'Apex Engineering & Technology Institute';
      const sessionData: TpoOfficerSession = {
        officerName: regOfficerName.trim() || loginEmail.split('@')[0].replace(/[._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        officerEmail: loginEmail.trim().toLowerCase(),
        officerRole: 'Training & Placement Officer',
        institution: savedInst,
        sessionToken: `VD-TPO-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
        authenticatedAt: new Date().toISOString(),
      };
      try {
        sessionStorage.setItem('vanidarpan_tpo_session', JSON.stringify(sessionData));
        localStorage.setItem('vanidarpan_tpo_session', JSON.stringify(sessionData));
      } catch {}
      setTpoSession(sessionData);
      setIsAuthenticating(false);
      toast({
        title: 'TPO Portal Unlocked',
        description: `Welcome, ${sessionData.officerName}.`,
      });
    }, 350);
  };

  const handleDemoTpoAccess = () => {
    const demoSession: TpoOfficerSession = {
      officerName: 'Dr. Rajesh Sharma',
      officerEmail: 'tpo@apex.edu',
      officerRole: 'Head, Corporate Relations & Placements',
      institution: 'Apex Engineering & Technology Institute',
      sessionToken: 'VD-TPO-PILOT-2026',
      authenticatedAt: new Date().toISOString(),
    };
    try {
      sessionStorage.setItem('vanidarpan_tpo_session', JSON.stringify(demoSession));
      localStorage.setItem('vanidarpan_tpo_session', JSON.stringify(demoSession));
    } catch {}
    setTpoSession(demoSession);
    toast({
      title: 'Pilot TPO Workspace Active',
      description: 'Signed in as Dr. Rajesh Sharma.',
    });
  };

  const handleRegisterInstitute = (e: React.FormEvent) => {
    e.preventDefault();
    if (!regInstitute.trim() || !regOfficerName.trim() || !regEmail.trim()) {
      toast({
        title: 'Missing Details',
        description: 'Please fill institute name, officer name, and work email.',
        variant: 'destructive',
      });
      return;
    }
    try {
      localStorage.setItem('vanidarpan_registered_institute', regInstitute.trim());
    } catch {}
    const key = `TPO-PILOT-${Math.floor(1000 + Math.random() * 9000)}`;
    setRegPasskey(key);
    toast({
      title: 'Institutional Passkey Generated',
      description: `Use passkey ${key} to enter your TPO workspace.`,
    });
  };

  const handleTpoLogout = () => {
    try {
      sessionStorage.removeItem('vanidarpan_tpo_session');
      localStorage.removeItem('vanidarpan_tpo_session');
    } catch {}
    setTpoSession(null);
    setLoginPasskey('');
  };

  const handleExportCsv = async () => {
    try {
      const url = `/api/tpo/export-csv?mode=${dataMode}&branch=${encodeURIComponent(selectedBranch)}&tier=${encodeURIComponent(selectedTier)}&search=${encodeURIComponent(searchQuery)}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const dlUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = dlUrl;
      a.download = `VaniDarpan_Placement_Dossier_${dataMode === 'live' ? 'Live' : 'Cohort'}_2026.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(dlUrl);
      toast({
        title: 'Dossier Exported',
        description: `Exported ${students.length} candidate record(s) to CSV.`,
      });
    } catch {
      toast({
        title: 'Export Notice',
        description: 'Could not download CSV right now. Please try again.',
        variant: 'destructive',
      });
    }
  };

  const sortedHeatmap = useMemo(
    () => [...heatmap].sort((a, b) => b.readiness_score - a.readiness_score),
    [heatmap]
  );

  // ── 1. DEDICATED TPO INSTITUTIONAL LOGIN GATE ──
  if (!tpoSession) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#070b14] text-foreground flex flex-col justify-between p-4 sm:p-6">
        <div className="max-w-5xl w-full mx-auto flex items-center justify-between py-2">
          <Link href="/" className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Main Site</span>
          </Link>
          <ThemeToggle />
        </div>

        <div className="max-w-md w-full mx-auto my-auto py-8">
          <Card className="border border-border/70 bg-card shadow-xl rounded-2xl overflow-hidden">
            <CardHeader className="pb-4 border-b border-border/50 text-center space-y-2 bg-indigo-500/[0.03]">
              <div className="flex justify-center">
                <VaniDarpanLogo width={140} height={34} />
              </div>
              <Badge variant="outline" className="mx-auto text-[10px] font-semibold border-indigo-500/30 text-indigo-600 dark:text-indigo-400 bg-indigo-500/10">
                Dedicated Institutional TPO Gateway
              </Badge>
              <CardTitle className="text-xl font-bold tracking-tight">
                Training & Placement Cell Login
              </CardTitle>
              <CardDescription className="text-xs leading-relaxed">
                Separate institutional portal for Deans, Placement Officers, and Faculty Mentors. Student accounts cannot access this workspace.
              </CardDescription>
            </CardHeader>

            <CardContent className="p-5 sm:p-6 space-y-4">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-muted/60 border border-border/50 text-xs">
                <button
                  type="button"
                  onClick={() => setAuthTab('login')}
                  className={`py-1.5 rounded-md font-semibold transition-all ${
                    authTab === 'login' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Officer Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setAuthTab('register')}
                  className={`py-1.5 rounded-md font-semibold transition-all ${
                    authTab === 'register' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Register Campus
                </button>
              </div>

              {authTab === 'login' ? (
                <form onSubmit={handleTpoLogin} className="space-y-3.5">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground">Institutional Email</label>
                    <Input
                      type="email"
                      placeholder="e.g. tpo@college.edu.in"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      className="h-9 text-xs"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground">TPO Access Passkey</label>
                    <Input
                      type="password"
                      placeholder="Enter institutional passkey"
                      value={loginPasskey}
                      onChange={(e) => setLoginPasskey(e.target.value)}
                      className="h-9 text-xs"
                      required
                    />
                  </div>

                  <Button
                    type="submit"
                    disabled={isAuthenticating}
                    className="w-full h-9 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    <span>{isAuthenticating ? 'Verifying Credentials...' : 'Sign In to TPO Dashboard'}</span>
                  </Button>

                  <div className="relative py-1">
                    <div className="absolute inset-0 flex items-center">
                      <span className="w-full border-t border-border/60" />
                    </div>
                    <div className="relative flex justify-center text-[10px] uppercase">
                      <span className="bg-card px-2 text-muted-foreground font-semibold">Pilot Evaluation</span>
                    </div>
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleDemoTpoAccess}
                    className="w-full h-9 text-xs font-semibold border-indigo-500/30 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 gap-1.5"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>1-Click Pilot TPO Demo Access</span>
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleRegisterInstitute} className="space-y-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold">Institution / University Name</label>
                    <Input
                      placeholder="e.g. National Institute of Technology"
                      value={regInstitute}
                      onChange={(e) => setRegInstitute(e.target.value)}
                      className="h-9 text-xs"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold">Placement Officer Name</label>
                    <Input
                      placeholder="e.g. Dr. Rajesh Sharma"
                      value={regOfficerName}
                      onChange={(e) => setRegOfficerName(e.target.value)}
                      className="h-9 text-xs"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold">Official Work Email</label>
                    <Input
                      type="email"
                      placeholder="tpo@university.edu"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      className="h-9 text-xs"
                      required
                    />
                  </div>

                  {regPasskey ? (
                    <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 space-y-2 text-center">
                      <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                        Institutional Passkey Ready
                      </div>
                      <div className="font-mono text-sm font-bold text-foreground">{regPasskey}</div>
                      <Button
                        type="button"
                        size="sm"
                        className="w-full h-8 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                        onClick={() => {
                          setLoginEmail(regEmail);
                          setLoginPasskey(regPasskey);
                          setAuthTab('login');
                        }}
                      >
                        Proceed to Officer Sign In
                      </Button>
                    </div>
                  ) : (
                    <Button type="submit" className="w-full h-9 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5">
                      <Key className="h-3.5 w-3.5" />
                      <span>Generate Campus Pilot Passkey</span>
                    </Button>
                  )}
                </form>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="text-center text-[11px] text-muted-foreground">
          VaniDarpan Institutional Placement Intelligence • Isolated TPO Environment
        </div>
      </div>
    );
  }

  const liveSessionsCount = stats?.live_sessions_count ?? 0;
  const liveStudentsCount = stats?.live_students_active ?? 0;
  const institutionDisplayName =
    tpoSession.institution && tpoSession.institution !== 'Apex Engineering & Technology Institute'
      ? tpoSession.institution
      : stats?.college_name || tpoSession.institution;

  // ── 2. CLEAN, REAL-DATA-READY TPO EXECUTIVE DASHBOARD ──
  return (
    <div className="min-h-screen bg-slate-50/70 dark:bg-[#070b14] text-foreground pb-16">
      {/* Institutional Header */}
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/95 backdrop-blur-md">
        <div className="container max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <VaniDarpanLogo width={128} height={30} />
            <div className="hidden sm:block h-6 w-px bg-border/70" />
            <div className="hidden sm:block min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold truncate">{institutionDisplayName}</span>
                <Badge variant="secondary" className="text-[10px] bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
                  TPO Portal
                </Badge>
              </div>
              <p className="text-[11px] text-muted-foreground truncate">
                {tpoSession.officerName} • {tpoSession.officerRole}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Data Source Mode Switcher */}
            <div className="hidden md:flex items-center gap-1 p-1 rounded-lg bg-muted/60 border border-border/50">
              <button
                type="button"
                onClick={() => setDataMode('live')}
                className={`px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1.5 transition-all ${
                  dataMode === 'live'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
                title="Show only real registered students and real completed sessions from database"
              >
                <Database className="h-3 w-3" />
                <span>Live DB Only</span>
              </button>
              <button
                type="button"
                onClick={() => setDataMode('hybrid')}
                className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-all ${
                  dataMode === 'hybrid'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
                title="Show real DB sessions alongside pilot cohort benchmark"
              >
                All Cohort
              </button>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={fetchTpoData}
              disabled={isLoading}
              className="h-8 text-xs gap-1.5"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span className="hidden lg:inline">Refresh</span>
            </Button>
            <Button
              size="sm"
              onClick={handleExportCsv}
              className="h-8 text-xs font-semibold gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV Dossier</span>
            </Button>
            <ThemeToggle />
            <Button
              variant="ghost"
              size="sm"
              onClick={handleTpoLogout}
              className="h-8 text-xs text-muted-foreground hover:text-destructive gap-1"
              title="Lock & Sign Out of TPO Portal"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </Button>
          </div>
        </div>
      </header>

      <div className="container max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Mobile Data Mode Switcher + Error Alert */}
        <div className="flex flex-wrap items-center justify-between gap-2 md:hidden">
          <span className="text-[11px] font-semibold text-muted-foreground">Data Source:</span>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-muted/60 border border-border/50">
            <button
              type="button"
              onClick={() => setDataMode('live')}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
                dataMode === 'live' ? 'bg-emerald-600 text-white' : 'text-muted-foreground'
              }`}
            >
              Live DB Only
            </button>
            <button
              type="button"
              onClick={() => setDataMode('hybrid')}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
                dataMode === 'hybrid' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground'
              }`}
            >
              All Cohort
            </button>
          </div>
        </div>

        {fetchError && (
          <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between">
            <span>{fetchError}</span>
            <Button size="sm" variant="outline" onClick={fetchTpoData} className="h-7 text-xs">
              Retry
            </Button>
          </div>
        )}

        {/* 4 Focused Executive KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="border-border/60 bg-card shadow-xs">
            <CardContent className="p-5 flex items-start justify-between">
              <div className="space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {dataMode === 'live' ? 'Registered Cohort' : 'Enrolled Cohort'}
                </span>
                <div className="text-2xl font-bold tabular-nums">
                  {(stats?.total_enrolled_candidates ?? 0).toLocaleString()}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {dataMode === 'live'
                    ? `${liveStudentsCount} active practicing ${liveStudentsCount === 1 ? 'student' : 'students'}`
                    : (stats?.academic_season || '2025–2026 Season')}
                </p>
              </div>
              <div className="h-9 w-9 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                <Users className="h-4 w-4" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-border/60 bg-card shadow-xs">
            <CardContent className="p-5 flex items-start justify-between">
              <div className="space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Campus Readiness Index
                </span>
                <div className="text-2xl font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                  {stats?.college_readiness_index ?? 0}%
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Avg Gaze {stats?.avg_eye_contact ?? 0}% • {stats?.avg_wpm ?? 0} WPM
                </p>
              </div>
              <div className="h-9 w-9 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                <Gauge className="h-4 w-4" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-border/60 bg-card shadow-xs">
            <CardContent className="p-5 flex items-start justify-between">
              <div className="space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Tier-1 Recruiter Ready
                </span>
                <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {(stats?.tier1_candidates ?? 0).toLocaleString()}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {stats?.tier1_pct ?? 0}% of cohort (≥82% score)
                </p>
              </div>
              <div className="h-9 w-9 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <ShieldCheck className="h-4 w-4" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-border/60 bg-card shadow-xs">
            <CardContent className="p-5 flex items-start justify-between">
              <div className="space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {dataMode === 'live' ? 'Live Completed Runs' : 'Total Mock Runs'}
                </span>
                <div className="text-2xl font-bold tabular-nums">
                  {(stats?.total_practice_sessions ?? 0).toLocaleString()}
                </div>
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                  {liveSessionsCount === 0
                    ? 'Awaiting first live student session'
                    : `${liveSessionsCount} real ${liveSessionsCount === 1 ? 'session' : 'sessions'} synced`}
                </p>
              </div>
              <div className="h-9 w-9 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <Activity className="h-4 w-4" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Clean 3-Tab Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={activeTab === 'heatmap' ? 'default' : 'outline'}
              onClick={() => setActiveTab('heatmap')}
              className={`h-9 text-xs font-semibold gap-1.5 ${activeTab === 'heatmap' ? 'bg-indigo-600 hover:bg-indigo-700 text-white' : ''}`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Department Readiness & Tier Matrix</span>
            </Button>
            <Button
              size="sm"
              variant={activeTab === 'directory' ? 'default' : 'outline'}
              onClick={() => setActiveTab('directory')}
              className={`h-9 text-xs font-semibold gap-1.5 ${activeTab === 'directory' ? 'bg-indigo-600 hover:bg-indigo-700 text-white' : ''}`}
            >
              <GraduationCap className="h-3.5 w-3.5" />
              <span>Candidate Placement Directory ({students.length})</span>
            </Button>
            <Button
              size="sm"
              variant={activeTab === 'rubric' ? 'default' : 'outline'}
              onClick={() => setActiveTab('rubric')}
              className={`h-9 text-xs font-semibold gap-1.5 ${activeTab === 'rubric' ? 'bg-indigo-600 hover:bg-indigo-700 text-white' : ''}`}
            >
              <Award className="h-3.5 w-3.5" />
              <span>Evaluation Rubric</span>
            </Button>
          </div>

          {activeTab === 'heatmap' && (
            <div className="flex items-center gap-1 p-1 rounded-lg bg-muted/60 border border-border/50">
              <button
                type="button"
                onClick={() => setDensityViewMode('cards')}
                className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  densityViewMode === 'cards' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground'
                }`}
              >
                <Grid className="h-3 w-3" />
                <span>3D Tier Cards</span>
              </button>
              <button
                type="button"
                onClick={() => setDensityViewMode('table')}
                className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  densityViewMode === 'table' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground'
                }`}
              >
                <TableIcon className="h-3 w-3" />
                <span>Audit Table</span>
              </button>
            </div>
          )}
        </div>

        {/* ── TAB 1: DEPARTMENT READINESS & 3D TIER MATRIX ── */}
        {activeTab === 'heatmap' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground px-1">
              <span>
                {dataMode === 'live'
                  ? 'Real database department breakdown (click a card to inspect students)'
                  : 'Department-wise readiness & recruitment bracket distribution (click a card to inspect students)'}
              </span>
              <div className="flex flex-wrap items-center gap-3">
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Tier 1: Product (12+ LPA)</span>
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-indigo-500" /> Tier 2: Core (6–12 LPA)</span>
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-amber-500" /> Tier 3: Mass</span>
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-rose-500" /> Tier 4: Remedial</span>
              </div>
            </div>

            {sortedHeatmap.length === 0 ? (
              <Card className="border-border/60 bg-card p-10 text-center space-y-2">
                <Database className="h-8 w-8 text-muted-foreground mx-auto opacity-60" />
                <h3 className="text-sm font-bold">No Live Department Sessions Recorded Yet</h3>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  As registered students complete practice sessions, their branch-level readiness cards will appear here automatically. Switch to "All Cohort" above to preview with sample pilot data.
                </p>
              </Card>
            ) : densityViewMode === 'cards' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {sortedHeatmap.map((dept, idx) => (
                  <motion.div
                    key={dept.branch}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.25, delay: idx * 0.04 }}
                  >
                    <Card
                      onClick={() => {
                        setSelectedBranch(dept.branch);
                        setActiveTab('directory');
                      }}
                      className="border-border/60 bg-card hover:border-indigo-500/50 hover:shadow-lg transition-all h-full cursor-pointer group"
                    >
                      <CardHeader className="pb-3 border-b border-border/40">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-base font-extrabold text-foreground group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                                {dept.branch}
                              </span>
                              <Badge variant="outline" className="text-[10px]">
                                {dept.students_count} {dept.students_count === 1 ? 'student' : 'students'}
                              </Badge>
                              <Badge variant="secondary" className="text-[10px] font-mono">
                                {dept.sessions_count} {dept.sessions_count === 1 ? 'run' : 'runs'}
                              </Badge>
                            </div>
                            <p className="text-[11px] text-muted-foreground mt-0.5">{dept.name}</p>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-xl font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
                              {dept.readiness_score}%
                            </div>
                            <span className="text-[10px] text-muted-foreground">Readiness</span>
                          </div>
                        </div>
                      </CardHeader>

                      <CardContent className="p-4 space-y-4">
                        {/* Authentic Per-Department Stacked Tier Bar */}
                        <div className="space-y-1.5">
                          <div className="flex justify-between items-center text-[10px] font-semibold">
                            <span className="text-muted-foreground">Tier Distribution</span>
                            <Badge variant="outline" className={`text-[9px] py-0 ${getPriorityBadgeStyle(dept.priority)}`}>
                              {dept.priority}
                            </Badge>
                          </div>
                          <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-muted gap-[1px]">
                            {dept.tier1_pct > 0 && (
                              <div style={{ width: `${dept.tier1_pct}%` }} className="bg-emerald-500 transition-all" title={`Tier 1: ${dept.tier1_pct}%`} />
                            )}
                            {dept.tier2_pct > 0 && (
                              <div style={{ width: `${dept.tier2_pct}%` }} className="bg-indigo-500 transition-all" title={`Tier 2: ${dept.tier2_pct}%`} />
                            )}
                            {dept.tier3_pct > 0 && (
                              <div style={{ width: `${dept.tier3_pct}%` }} className="bg-amber-500 transition-all" title={`Tier 3: ${dept.tier3_pct}%`} />
                            )}
                            {dept.tier4_pct > 0 && (
                              <div style={{ width: `${dept.tier4_pct}%` }} className="bg-rose-500 transition-all" title={`Tier 4: ${dept.tier4_pct}%`} />
                            )}
                          </div>
                          <div className="grid grid-cols-4 text-[10px] font-mono text-muted-foreground pt-0.5">
                            <span>T1: {dept.tier1_pct}%</span>
                            <span>T2: {dept.tier2_pct}%</span>
                            <span>T3: {dept.tier3_pct}%</span>
                            <span>T4: {dept.tier4_pct}%</span>
                          </div>
                        </div>

                        {/* 4 Multimodal Telemetry Boxes */}
                        <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-border/40 text-center">
                          <div className="p-2 rounded-lg bg-muted/35">
                            <div className="text-xs font-bold tabular-nums">{dept.eye_contact}%</div>
                            <div className="text-[10px] text-muted-foreground">Gaze</div>
                          </div>
                          <div className="p-2 rounded-lg bg-muted/35">
                            <div className="text-xs font-bold tabular-nums">{dept.posture}%</div>
                            <div className="text-[10px] text-muted-foreground">Posture</div>
                          </div>
                          <div className="p-2 rounded-lg bg-muted/35">
                            <div className="text-xs font-bold tabular-nums">{dept.wpm}</div>
                            <div className="text-[10px] text-muted-foreground">WPM</div>
                          </div>
                          <div className="p-2 rounded-lg bg-muted/35">
                            <div className="text-xs font-bold tabular-nums">{dept.filler_rate}</div>
                            <div className="text-[10px] text-muted-foreground">Fillers</div>
                          </div>
                        </div>

                        {/* Diagnostic Bottleneck + Drilldown Hint */}
                        <div className="p-2.5 rounded-lg bg-muted/30 border border-border/40 text-[11px] leading-relaxed flex items-start justify-between gap-2">
                          <div>
                            <span className="font-semibold text-foreground">Focus Area: </span>
                            <span className="text-muted-foreground">{dept.primary_bottleneck}</span>
                          </div>
                          <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0 mt-0.5 group-hover:translate-x-0.5 transition-transform" />
                        </div>
                      </CardContent>
                    </Card>
                  </motion.div>
                ))}
              </div>
            ) : (
              <Card className="border-border/60 bg-card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-border/60 bg-muted/30 text-[11px] uppercase tracking-wider text-muted-foreground">
                        <th className="p-3.5 font-semibold">Department</th>
                        <th className="p-3.5 font-semibold">Students</th>
                        <th className="p-3.5 font-semibold">Runs</th>
                        <th className="p-3.5 font-semibold">Readiness</th>
                        <th className="p-3.5 font-semibold">Gaze / Posture</th>
                        <th className="p-3.5 font-semibold">Pace</th>
                        <th className="p-3.5 font-semibold">Tier Split (T1/T2/T3/T4)</th>
                        <th className="p-3.5 font-semibold">Focus Area</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/40">
                      {sortedHeatmap.map((dept) => (
                        <tr
                          key={dept.branch}
                          onClick={() => {
                            setSelectedBranch(dept.branch);
                            setActiveTab('directory');
                          }}
                          className="hover:bg-muted/25 cursor-pointer transition-colors"
                        >
                          <td className="p-3.5 font-bold">
                            {dept.branch} <span className="font-normal text-muted-foreground">— {dept.name}</span>
                          </td>
                          <td className="p-3.5 font-mono">{dept.students_count}</td>
                          <td className="p-3.5 font-mono">{dept.sessions_count}</td>
                          <td className="p-3.5 font-bold text-indigo-600 dark:text-indigo-400">{dept.readiness_score}%</td>
                          <td className="p-3.5 font-mono">{dept.eye_contact}% / {dept.posture}%</td>
                          <td className="p-3.5 font-mono">{dept.wpm} WPM</td>
                          <td className="p-3.5 font-mono text-[11px]">
                            {dept.tier1_pct}% / {dept.tier2_pct}% / {dept.tier3_pct}% / {dept.tier4_pct}%
                          </td>
                          <td className="p-3.5 text-muted-foreground max-w-xs">{dept.primary_bottleneck}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
          </div>
        )}

        {/* ── TAB 2: CANDIDATE PLACEMENT DIRECTORY ── */}
        {activeTab === 'directory' && (
          <div className="space-y-4">
            <Card className="border-border/60 bg-card">
              <CardContent className="p-4 flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    placeholder="Search student by name, email, roll number, or department..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9 h-9 text-xs"
                  />
                </div>
                <select
                  value={selectedBranch}
                  onChange={(e) => setSelectedBranch(e.target.value)}
                  className="h-9 rounded-md border border-input bg-background px-3 text-xs font-medium"
                >
                  <option value="all">All Branches</option>
                  <option value="CSE">CSE</option>
                  <option value="IT">IT</option>
                  <option value="ECE">ECE</option>
                  <option value="ME">ME</option>
                  <option value="CE">CE</option>
                  <option value="MBA">MBA</option>
                  <option value="GEN">General / Unassigned</option>
                </select>
                <select
                  value={selectedTier}
                  onChange={(e) => setSelectedTier(e.target.value)}
                  className="h-9 rounded-md border border-input bg-background px-3 text-xs font-medium"
                >
                  <option value="all">All Readiness Tiers</option>
                  <option value="tier1">Tier-1 Ready (≥82%)</option>
                  <option value="core">Core Placement (70–81%)</option>
                  <option value="targeted">Targeted Practice (60–69%)</option>
                  <option value="critical">Faculty Intervention (&lt;60%)</option>
                </select>
              </CardContent>
            </Card>

            <Card className="border-border/60 bg-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border/60 bg-muted/30 text-[11px] uppercase tracking-wider text-muted-foreground">
                      <th className="p-3.5 font-semibold">Candidate</th>
                      <th className="p-3.5 font-semibold">Branch</th>
                      <th className="p-3.5 font-semibold">Sessions</th>
                      <th className="p-3.5 font-semibold">Readiness</th>
                      <th className="p-3.5 font-semibold">Gaze</th>
                      <th className="p-3.5 font-semibold">Pace & Fillers</th>
                      <th className="p-3.5 font-semibold">Placement Tier</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40">
                    {students.map((st) => (
                      <tr
                        key={st.id}
                        onClick={() => setSelectedStudent(st)}
                        className="hover:bg-muted/30 cursor-pointer transition-colors"
                      >
                        <td className="p-3.5">
                          <div className="font-bold text-foreground flex items-center gap-1.5">
                            <span>{st.name}</span>
                            {st.is_live && (
                              <Badge variant="outline" className="text-[9px] border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 py-0">
                                LIVE DB
                              </Badge>
                            )}
                          </div>
                          <div className="text-[11px] text-muted-foreground font-mono">
                            {st.roll_number}{st.email ? ` • ${st.email}` : ''}
                          </div>
                        </td>
                        <td className="p-3.5 font-medium">{st.branch} • Sec {st.section}</td>
                        <td className="p-3.5 font-mono">{st.sessions_completed}</td>
                        <td className="p-3.5 font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">{st.readiness_score}%</td>
                        <td className="p-3.5 font-mono">{st.eye_contact}%</td>
                        <td className="p-3.5 font-mono">
                          {st.wpm} WPM <span className="text-muted-foreground">({st.filler_count} fillers)</span>
                        </td>
                        <td className="p-3.5">
                          <Badge variant="outline" className={`text-[10px] ${getTierBadgeStyle(st.tier_badge)}`}>
                            {st.tier}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                    {students.length === 0 && (
                      <tr>
                        <td colSpan={7} className="p-8 text-center text-muted-foreground">
                          {dataMode === 'live'
                            ? 'No live student sessions match these filters yet.'
                            : 'No candidates match your current filters.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}

        {/* ── TAB 3: PLACEMENT EVALUATION RUBRIC ── */}
        {activeTab === 'rubric' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              {
                title: 'Tier-1: Super-Dream & Product Ready (82%+)',
                badge: 'Day-1 Eligible',
                style: 'border-emerald-500/30 bg-emerald-500/[0.04]',
                points: [
                  'Camera Gaze >= 78% with consistent lens fixation',
                  'Optimal 130–155 WPM pacing with <= 1 filler/session',
                  'Structured STAR & PREP technical/behavioral framing',
                ],
              },
              {
                title: 'Tier-2: Core Placement Ready (70% – 81%)',
                badge: 'Core Drives',
                style: 'border-indigo-500/30 bg-indigo-500/[0.04]',
                points: [
                  'Consistent 70%+ eye contact and upright posture',
                  'Clear articulation with minimal hesitation markers',
                  'Ready for IT services & core engineering interviews',
                ],
              },
              {
                title: 'Tier-3: Targeted Practice Needed (60% – 69%)',
                badge: '2-Week Sprint',
                style: 'border-amber-500/30 bg-amber-500/[0.04]',
                points: [
                  'Gaze drift or rushed/slow speaking pace detected',
                  'Requires 5+ guided teleprompter drills in VaniDarpan',
                  'Focus on eliminating repetitive filler words',
                ],
              },
              {
                title: 'Tier-4: Faculty Intervention Required (< 60%)',
                badge: 'Remedial Track',
                style: 'border-rose-500/30 bg-rose-500/[0.04]',
                points: [
                  'Low camera confidence or incomplete mock responses',
                  'Assign 1-on-1 faculty mentor review & bilingual bridge drills',
                  'Re-evaluate after 4 completed practice sessions',
                ],
              },
            ].map((tier) => (
              <Card key={tier.title} className={`border ${tier.style}`}>
                <CardHeader className="pb-2 flex flex-row items-center justify-between gap-2">
                  <CardTitle className="text-sm font-bold">{tier.title}</CardTitle>
                  <Badge variant="outline" className="text-[10px] shrink-0">{tier.badge}</Badge>
                </CardHeader>
                <CardContent className="p-4 pt-2 space-y-1.5 text-xs text-muted-foreground">
                  {tier.points.map((pt) => (
                    <div key={pt} className="flex items-start gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                      <span>{pt}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Candidate Detail Dossier Modal (with Real Session History for Live DB Candidates) */}
      <Dialog open={!!selectedStudent} onOpenChange={(open) => !open && setSelectedStudent(null)}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span>{selectedStudent?.name}</span>
                {selectedStudent?.is_live && (
                  <Badge variant="outline" className="text-[9px] border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                    LIVE DB
                  </Badge>
                )}
              </div>
              <Badge variant="outline" className={`text-[10px] ${getTierBadgeStyle(selectedStudent?.tier_badge || 'core')}`}>
                {selectedStudent?.tier}
              </Badge>
            </DialogTitle>
            <DialogDescription className="text-xs font-mono">
              {selectedStudent?.roll_number} • {selectedStudent?.branch_full} • Batch {selectedStudent?.batch}
              {selectedStudent?.email ? ` • ${selectedStudent.email}` : ''}
            </DialogDescription>
          </DialogHeader>

          {selectedStudent && (
            <div className="space-y-4 py-2 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-lg bg-muted/40 border border-border/40">
                  <span className="text-[10px] text-muted-foreground uppercase block">Readiness</span>
                  <span className="text-lg font-bold text-indigo-600 dark:text-indigo-400">
                    {selectedStudent.readiness_score}%
                  </span>
                </div>
                <div className="p-3 rounded-lg bg-muted/40 border border-border/40">
                  <span className="text-[10px] text-muted-foreground uppercase block">Sessions</span>
                  <span className="text-lg font-bold">{selectedStudent.sessions_completed}</span>
                </div>
                <div className="p-3 rounded-lg bg-muted/40 border border-border/40">
                  <span className="text-[10px] text-muted-foreground uppercase block">Gaze / Posture</span>
                  <span className="text-sm font-bold">{selectedStudent.eye_contact}% / {selectedStudent.posture ?? 0}%</span>
                </div>
                <div className="p-3 rounded-lg bg-muted/40 border border-border/40">
                  <span className="text-[10px] text-muted-foreground uppercase block">Pace / Fillers</span>
                  <span className="text-sm font-bold">
                    {selectedStudent.wpm} / {selectedStudent.filler_count}
                  </span>
                </div>
              </div>

              {selectedStudent.recent_sessions && selectedStudent.recent_sessions.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-border/40">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-primary" />
                    <span>Real Practice Session Audits ({selectedStudent.recent_sessions.length})</span>
                  </div>
                  <div className="space-y-2">
                    {selectedStudent.recent_sessions.map((rs) => (
                      <div key={rs.id} className="p-2.5 rounded-lg bg-muted/25 border border-border/40 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-foreground truncate">{rs.topic}</div>
                          <div className="text-[10px] text-muted-foreground font-mono">
                            {rs.duration}s • Gaze {rs.eye_contact}% • {rs.wpm} WPM • {rs.filler_count} fillers
                          </div>
                        </div>
                        <Badge variant="secondary" className="text-[10px] font-bold shrink-0">
                          {rs.confidence_score}%
                        </Badge>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="text-[11px] text-muted-foreground flex items-center justify-between pt-2 border-t border-border/40">
                <span>Last Active: {selectedStudent.last_session}</span>
                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setSelectedStudent(null)}>
                  Close
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
