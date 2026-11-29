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
  ExternalLink,
  Trophy,
  Briefcase,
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
  account_track?: string;
  phone?: string;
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
      return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30';
    case 'core':
      return 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border-indigo-500/30';
    case 'targeted':
      return 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30';
    default:
      return 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/30';
  }
};

const getCleanTierLabel = (badge: string, fallback: string) => {
  switch (badge) {
    case 'tier1':
      return 'Top Performer (82%+)';
    case 'core':
      return 'Strong Foundation (70–81%)';
    case 'targeted':
      return 'Developing Skills (60–69%)';
    case 'critical':
      return 'Needs Coaching (<60%)';
    default:
      return fallback;
  }
};

const getTrackDisplayName = (track?: string) => {
  switch ((track || '').toLowerCase()) {
    case 'school':
      return 'School / Debate';
    case 'professional':
      return 'Working Pro / Faculty';
    case 'solo':
      return 'Independent Learner';
    case 'campus':
    default:
      return 'College & Campus';
  }
};

const getPriorityBadgeStyle = (priority: string) => {
  if (priority === 'Low Intervention') {
    return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20';
  }
  if (priority === 'Moderate Drills') {
    return 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border-indigo-500/20';
  }
  return 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20';
};

const getCleanPriorityLabel = (priority: string) => {
  if (priority === 'Low Intervention') return 'On Track';
  if (priority === 'Moderate Drills') return 'Needs Practice Drills';
  return 'Priority Coaching';
};

export default function TPO() {
  const { toast } = useToast();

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

  const [regInstitute, setRegInstitute] = useState('');
  const [regOfficerName, setRegOfficerName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPasskey, setRegPasskey] = useState<string | null>(null);

  const [dataMode, setDataMode] = useState<'hybrid' | 'live'>(() => {
    try {
      return localStorage.getItem('vanidarpan_tpo_mode') === 'live' ? 'live' : 'hybrid';
    } catch {
      return 'hybrid';
    }
  });
  const [stats, setStats] = useState<TpoStats | null>(null);
  const [heatmap, setHeatmap] = useState<BranchHeatmapItem[]>([]);
  const [students, setStudents] = useState<StudentCandidate[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Dashboard tabs & filters
  const [activeTab, setActiveTab] = useState<'overview' | 'directory' | 'leaderboard' | 'criteria'>('overview');
  const [densityViewMode, setDensityViewMode] = useState<'cards' | 'table'>('cards');
  const [selectedBranch, setSelectedBranch] = useState<string>('all');
  const [selectedTier, setSelectedTier] = useState<string>('all');
  const [selectedTrack, setSelectedTrack] = useState<string>('all');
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
        throw new Error('Failed to load institutional records');
      }
      setStats(await statsRes.json());
      setHeatmap(await heatmapRes.json());
      setStudents(await studentsRes.json());
    } catch (err) {
      console.error('Failed to fetch portal data:', err);
      setFetchError('Could not load data from the server. Click Refresh to try again.');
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
        title: 'Details Required',
        description: 'Enter your official email and campus access passkey.',
        variant: 'destructive',
      });
      return;
    }
    setIsAuthenticating(true);
    setTimeout(() => {
      const savedInst =
        regInstitute.trim() ||
        localStorage.getItem('vanidarpan_registered_institute') ||
        'Partner Campus & Institution';
      const sessionData: TpoOfficerSession = {
        officerName:
          regOfficerName.trim() ||
          loginEmail
            .split('@')[0]
            .replace(/[._]/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase()),
        officerEmail: loginEmail.trim().toLowerCase(),
        officerRole: 'Campus Coordinator / Administrator',
        institution: savedInst,
        sessionToken: `VD-INST-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
        authenticatedAt: new Date().toISOString(),
      };
      try {
        sessionStorage.setItem('vanidarpan_tpo_session', JSON.stringify(sessionData));
        localStorage.setItem('vanidarpan_tpo_session', JSON.stringify(sessionData));
      } catch {}
      setTpoSession(sessionData);
      setIsAuthenticating(false);
      toast({
        title: 'Portal Signed In',
        description: `Welcome, ${sessionData.officerName}.`,
      });
    }, 350);
  };

  const handleDemoTpoAccess = () => {
    const demoSession: TpoOfficerSession = {
      officerName: 'Dr. Rajesh Sharma',
      officerEmail: 'coordinator@campus.edu',
      officerRole: 'Placement & Communication Head',
      institution: 'Apex Engineering & Technology Institute',
      sessionToken: 'VD-INST-PILOT-2026',
      authenticatedAt: new Date().toISOString(),
    };
    try {
      sessionStorage.setItem('vanidarpan_tpo_session', JSON.stringify(demoSession));
      localStorage.setItem('vanidarpan_tpo_session', JSON.stringify(demoSession));
    } catch {}
    setTpoSession(demoSession);
    toast({
      title: 'Pilot Workspace Open',
      description: 'Previewing portal as Dr. Rajesh Sharma.',
    });
  };

  const handleRegisterInstitute = (e: React.FormEvent) => {
    e.preventDefault();
    if (!regInstitute.trim() || !regOfficerName.trim() || !regEmail.trim()) {
      toast({
        title: 'Missing Details',
        description: 'Please enter your school/college name, coordinator name, and work email.',
        variant: 'destructive',
      });
      return;
    }
    try {
      localStorage.setItem('vanidarpan_registered_institute', regInstitute.trim());
    } catch {}
    const key = `CAMPUS-PILOT-${Math.floor(1000 + Math.random() * 9000)}`;
    setRegPasskey(key);
    toast({
      title: 'Access Passkey Created',
      description: `Use passkey ${key} to sign into your institutional workspace.`,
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
      a.download = `VaniDarpan_Campus_Report_${dataMode === 'live' ? 'Live' : 'Cohort'}_2026.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(dlUrl);
      toast({
        title: 'Report Downloaded',
        description: `Exported ${filteredStudents.length} speaker record(s) to CSV.`,
      });
    } catch {
      toast({
        title: 'Download Notice',
        description: 'Could not download the CSV right now. Please retry.',
        variant: 'destructive',
      });
    }
  };

  const sortedHeatmap = useMemo(
    () => [...heatmap].sort((a, b) => b.readiness_score - a.readiness_score),
    [heatmap]
  );

  const filteredStudents = useMemo(() => {
    if (selectedTrack === 'all') return students;
    return students.filter((st) => (st.account_track || 'campus').toLowerCase() === selectedTrack);
  }, [students, selectedTrack]);

  const meritLeaderboard = useMemo(() => {
    return [...filteredStudents]
      .sort((a, b) => {
        if (b.readiness_score !== a.readiness_score) return b.readiness_score - a.readiness_score;
        return b.sessions_completed - a.sessions_completed;
      })
      .slice(0, 12);
  }, [filteredStudents]);

  const milestoneSummary = useMemo(() => {
    const certUnlocked = filteredStudents.filter((s) => s.sessions_completed >= 3 && s.readiness_score >= 55).length;
    const referralReady = filteredStudents.filter((s) => s.sessions_completed >= 3 && s.readiness_score >= 75).length;
    const activeProOrFaculty = filteredStudents.filter((s) => (s.account_track || '').toLowerCase() === 'professional').length;
    return { certUnlocked, referralReady, activeProOrFaculty };
  }, [filteredStudents]);

  // ── 1. INSTITUTIONAL LOGIN SCREEN ──
  if (!tpoSession) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#070b14] text-foreground flex flex-col justify-between p-4 sm:p-6">
        <div className="max-w-5xl w-full mx-auto flex items-center justify-between py-2">
          <Link href="/" className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Home</span>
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
                Colleges • Schools • Faculty Admin
              </Badge>
              <CardTitle className="text-xl font-bold tracking-tight">
                Institutional Portal Sign In
              </CardTitle>
              <CardDescription className="text-xs leading-relaxed">
                Dedicated workspace for Placement Officers, Principals, Deans, and Faculty Coordinators. Student accounts stay separate.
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
                  Admin Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setAuthTab('register')}
                  className={`py-1.5 rounded-md font-semibold transition-all ${
                    authTab === 'register' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Register Institution
                </button>
              </div>

              {authTab === 'login' ? (
                <form onSubmit={handleTpoLogin} className="space-y-3.5">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground">Official Work Email</label>
                    <Input
                      type="email"
                      placeholder="e.g. coordinator@college.edu.in"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      className="h-9 text-xs"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground">Access Passkey</label>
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
                    <span>{isAuthenticating ? 'Checking Credentials...' : 'Open Institutional Dashboard'}</span>
                  </Button>

                  <div className="relative py-1">
                    <div className="absolute inset-0 flex items-center">
                      <span className="w-full border-t border-border/60" />
                    </div>
                    <div className="relative flex justify-center text-[10px] uppercase">
                      <span className="bg-card px-2 text-muted-foreground font-semibold">4-Week Pilot Preview</span>
                    </div>
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleDemoTpoAccess}
                    className="w-full h-9 text-xs font-semibold border-indigo-500/30 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 gap-1.5"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>One-Click Pilot Preview</span>
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleRegisterInstitute} className="space-y-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold">College / School / Organization Name</label>
                    <Input
                      placeholder="e.g. National Institute of Technology"
                      value={regInstitute}
                      onChange={(e) => setRegInstitute(e.target.value)}
                      className="h-9 text-xs"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold">Coordinator / Principal / Officer Name</label>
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
                      placeholder="coordinator@university.edu"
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
                        Continue to Sign In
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
          VaniDarpan Campus &amp; Institutional Suite • Separate Admin Environment
        </div>
      </div>
    );
  }

  const liveSessionsCount = stats?.live_sessions_count ?? 0;
  const liveStudentsCount = stats?.live_students_active ?? 0;
  const institutionDisplayName =
    tpoSession.institution && tpoSession.institution !== 'Partner Campus & Institution'
      ? tpoSession.institution
      : stats?.college_name || tpoSession.institution;

  // ── 2. CLEAN ENTERPRISE INSTITUTIONAL DASHBOARD ──
  return (
    <div className="min-h-screen bg-slate-50/70 dark:bg-[#070b14] text-foreground pb-16">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/95 backdrop-blur-md">
        <div className="container max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <VaniDarpanLogo width={128} height={30} />
            <div className="hidden sm:block h-6 w-px bg-border/70" />
            <div className="hidden sm:block min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold truncate">{institutionDisplayName}</span>
                <Badge variant="secondary" className="text-[10px] bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
                  Campus Portal
                </Badge>
              </div>
              <p className="text-[11px] text-muted-foreground truncate">
                {tpoSession.officerName} • {tpoSession.officerRole}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden md:flex items-center gap-1 p-1 rounded-lg bg-muted/60 border border-border/50">
              <button
                type="button"
                onClick={() => setDataMode('live')}
                className={`px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1.5 transition-all ${
                  dataMode === 'live'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
                title="Show only real registered learners and completed sessions from your database"
              >
                <Database className="h-3 w-3" />
                <span>Live Records Only</span>
              </button>
              <button
                type="button"
                onClick={() => setDataMode('hybrid')}
                className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-all ${
                  dataMode === 'hybrid'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
                title="Show live sessions combined with sample campus benchmark data"
              >
                Live + Sample Preview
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
              <span>Export CSV Report</span>
            </Button>
            <ThemeToggle />
            <Button
              variant="ghost"
              size="sm"
              onClick={handleTpoLogout}
              className="h-8 text-xs text-muted-foreground hover:text-destructive gap-1"
              title="Sign Out"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </Button>
          </div>
        </div>
      </header>

      <div className="container max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Mobile Mode Switch */}
        <div className="flex flex-wrap items-center justify-between gap-2 md:hidden">
          <span className="text-[11px] font-semibold text-muted-foreground">Data View:</span>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-muted/60 border border-border/50">
            <button
              type="button"
              onClick={() => setDataMode('live')}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
                dataMode === 'live' ? 'bg-emerald-600 text-white' : 'text-muted-foreground'
              }`}
            >
              Live Records Only
            </button>
            <button
              type="button"
              onClick={() => setDataMode('hybrid')}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
                dataMode === 'hybrid' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground'
              }`}
            >
              Live + Sample Preview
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

        {/* Top 4 Summary Cards (Clear Standard Copy) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="border-border/60 bg-card shadow-xs">
            <CardContent className="p-5 flex items-start justify-between">
              <div className="space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {dataMode === 'live' ? 'Registered Speakers' : 'Total Cohort Size'}
                </span>
                <div className="text-2xl font-bold tabular-nums">
                  {(stats?.total_enrolled_candidates ?? 0).toLocaleString()}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {dataMode === 'live'
                    ? `${liveStudentsCount} active speaker${liveStudentsCount === 1 ? '' : 's'} with sessions`
                    : (stats?.academic_season || 'Active Campus Batch')}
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
                  Average Readiness Score
                </span>
                <div className="text-2xl font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                  {stats?.college_readiness_index ?? 0}%
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Avg Eye Contact {stats?.avg_eye_contact ?? 0}% • {stats?.avg_wpm ?? 0} WPM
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
                  Top Performers (82%+)
                </span>
                <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {(stats?.tier1_candidates ?? 0).toLocaleString()}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {stats?.tier1_pct ?? 0}% ready for top interviews &amp; finals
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
                  {dataMode === 'live' ? 'Completed Sessions' : 'Total Practice Runs'}
                </span>
                <div className="text-2xl font-bold tabular-nums">
                  {(stats?.total_practice_sessions ?? 0).toLocaleString()}
                </div>
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                  {liveSessionsCount === 0
                    ? 'Waiting for first live recording'
                    : `${liveSessionsCount} real session${liveSessionsCount === 1 ? '' : 's'} synced`}
                </p>
              </div>
              <div className="h-9 w-9 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <Activity className="h-4 w-4" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={activeTab === 'overview' ? 'default' : 'outline'}
              onClick={() => setActiveTab('overview')}
              className={`h-9 text-xs font-semibold gap-1.5 ${activeTab === 'overview' ? 'bg-indigo-600 hover:bg-indigo-700 text-white' : ''}`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Department &amp; Class Overview</span>
            </Button>
            <Button
              size="sm"
              variant={activeTab === 'directory' ? 'default' : 'outline'}
              onClick={() => setActiveTab('directory')}
              className={`h-9 text-xs font-semibold gap-1.5 ${activeTab === 'directory' ? 'bg-indigo-600 hover:bg-indigo-700 text-white' : ''}`}
            >
              <GraduationCap className="h-3.5 w-3.5" />
              <span>Speaker Directory &amp; Reports ({filteredStudents.length})</span>
            </Button>
            <Button
              size="sm"
              variant={activeTab === 'leaderboard' ? 'default' : 'outline'}
              onClick={() => setActiveTab('leaderboard')}
              className={`h-9 text-xs font-semibold gap-1.5 ${activeTab === 'leaderboard' ? 'bg-indigo-600 hover:bg-indigo-700 text-white' : ''}`}
            >
              <Trophy className="h-3.5 w-3.5" />
              <span>Leaderboard &amp; Certificates</span>
            </Button>
            <Button
              size="sm"
              variant={activeTab === 'criteria' ? 'default' : 'outline'}
              onClick={() => setActiveTab('criteria')}
              className={`h-9 text-xs font-semibold gap-1.5 ${activeTab === 'criteria' ? 'bg-indigo-600 hover:bg-indigo-700 text-white' : ''}`}
            >
              <Award className="h-3.5 w-3.5" />
              <span>Scoring Guide &amp; Features</span>
            </Button>
          </div>

          {activeTab === 'overview' && (
            <div className="flex items-center gap-1 p-1 rounded-lg bg-muted/60 border border-border/50">
              <button
                type="button"
                onClick={() => setDensityViewMode('cards')}
                className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  densityViewMode === 'cards' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground'
                }`}
              >
                <Grid className="h-3 w-3" />
                <span>Cards View</span>
              </button>
              <button
                type="button"
                onClick={() => setDensityViewMode('table')}
                className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  densityViewMode === 'table' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground'
                }`}
              >
                <TableIcon className="h-3 w-3" />
                <span>Table View</span>
              </button>
            </div>
          )}
        </div>

        {/* ── TAB 1: DEPARTMENT & CLASS OVERVIEW ── */}
        {activeTab === 'overview' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground px-1">
              <span>
                {dataMode === 'live'
                  ? 'Live group scores from real sessions (click any group to view individual speakers)'
                  : 'Group-by-group readiness scores (click any card to see speaker reports)'}
              </span>
              <div className="flex flex-wrap items-center gap-3">
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Top Tier (82%+)</span>
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-indigo-500" /> Strong (70–81%)</span>
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-amber-500" /> Developing (60–69%)</span>
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-rose-500" /> Needs Coaching (&lt;60%)</span>
              </div>
            </div>

            {sortedHeatmap.length === 0 ? (
              <Card className="border-border/60 bg-card p-10 text-center space-y-2">
                <Database className="h-8 w-8 text-muted-foreground mx-auto opacity-60" />
                <h3 className="text-sm font-bold">No Live Group Sessions Yet</h3>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  Once registered students or faculty finish practice sessions, their group summaries will appear automatically. Switch to &ldquo;Live + Sample Preview&rdquo; above to explore the layout.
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
                                {dept.students_count} {dept.students_count === 1 ? 'speaker' : 'speakers'}
                              </Badge>
                              <Badge variant="secondary" className="text-[10px] font-mono">
                                {dept.sessions_count} {dept.sessions_count === 1 ? 'session' : 'sessions'}
                              </Badge>
                            </div>
                            <p className="text-[11px] text-muted-foreground mt-0.5">{dept.name}</p>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-xl font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
                              {dept.readiness_score}%
                            </div>
                            <span className="text-[10px] text-muted-foreground">Avg Score</span>
                          </div>
                        </div>
                      </CardHeader>

                      <CardContent className="p-4 space-y-4">
                        <div className="space-y-1.5">
                          <div className="flex justify-between items-center text-[10px] font-semibold">
                            <span className="text-muted-foreground">Skill Breakdown</span>
                            <Badge variant="outline" className={`text-[9px] py-0 ${getPriorityBadgeStyle(dept.priority)}`}>
                              {getCleanPriorityLabel(dept.priority)}
                            </Badge>
                          </div>
                          <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-muted gap-[1px]">
                            {dept.tier1_pct > 0 && <div style={{ width: `${dept.tier1_pct}%` }} className="bg-emerald-500" />}
                            {dept.tier2_pct > 0 && <div style={{ width: `${dept.tier2_pct}%` }} className="bg-indigo-500" />}
                            {dept.tier3_pct > 0 && <div style={{ width: `${dept.tier3_pct}%` }} className="bg-amber-500" />}
                            {dept.tier4_pct > 0 && <div style={{ width: `${dept.tier4_pct}%` }} className="bg-rose-500" />}
                          </div>
                          <div className="grid grid-cols-4 text-[10px] font-mono text-muted-foreground pt-0.5">
                            <span>Top: {dept.tier1_pct}%</span>
                            <span>Strong: {dept.tier2_pct}%</span>
                            <span>Dev: {dept.tier3_pct}%</span>
                            <span>Coach: {dept.tier4_pct}%</span>
                          </div>
                        </div>

                        <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-border/40 text-center">
                          <div className="p-2 rounded-lg bg-muted/35">
                            <div className="text-xs font-bold tabular-nums">{dept.eye_contact}%</div>
                            <div className="text-[10px] text-muted-foreground">Eye Contact</div>
                          </div>
                          <div className="p-2 rounded-lg bg-muted/35">
                            <div className="text-xs font-bold tabular-nums">{dept.posture}%</div>
                            <div className="text-[10px] text-muted-foreground">Posture</div>
                          </div>
                          <div className="p-2 rounded-lg bg-muted/35">
                            <div className="text-xs font-bold tabular-nums">{dept.wpm}</div>
                            <div className="text-[10px] text-muted-foreground">Speed (WPM)</div>
                          </div>
                          <div className="p-2 rounded-lg bg-muted/35">
                            <div className="text-xs font-bold tabular-nums">{dept.filler_rate}</div>
                            <div className="text-[10px] text-muted-foreground">Fillers</div>
                          </div>
                        </div>

                        <div className="p-2.5 rounded-lg bg-muted/30 border border-border/40 text-[11px] leading-relaxed flex items-start justify-between gap-2">
                          <div>
                            <span className="font-semibold text-foreground">Top Skill to Improve: </span>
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
                        <th className="p-3.5 font-semibold">Department / Group</th>
                        <th className="p-3.5 font-semibold">Speakers</th>
                        <th className="p-3.5 font-semibold">Sessions</th>
                        <th className="p-3.5 font-semibold">Avg Score</th>
                        <th className="p-3.5 font-semibold">Eye / Posture</th>
                        <th className="p-3.5 font-semibold">Speed</th>
                        <th className="p-3.5 font-semibold">Skill Split</th>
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

        {/* ── TAB 2: SPEAKER DIRECTORY & SESSION REPORTS ── */}
        {activeTab === 'directory' && (
          <div className="space-y-4">
            <Card className="border-border/60 bg-card">
              <CardContent className="p-4 flex flex-col md:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    placeholder="Search speaker by name, email, roll number, or department..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9 h-9 text-xs"
                  />
                </div>
                <select
                  value={selectedTrack}
                  onChange={(e) => setSelectedTrack(e.target.value)}
                  className="h-9 rounded-md border border-input bg-background px-3 text-xs font-medium"
                >
                  <option value="all">All Profile Types</option>
                  <option value="campus">College &amp; Campus</option>
                  <option value="school">School &amp; Debate</option>
                  <option value="professional">Working Pro &amp; Faculty</option>
                  <option value="solo">Independent</option>
                </select>
                <select
                  value={selectedBranch}
                  onChange={(e) => setSelectedBranch(e.target.value)}
                  className="h-9 rounded-md border border-input bg-background px-3 text-xs font-medium"
                >
                  <option value="all">All Departments</option>
                  <option value="CSE">CSE</option>
                  <option value="IT">IT</option>
                  <option value="ECE">ECE</option>
                  <option value="ME">ME</option>
                  <option value="CE">CE</option>
                  <option value="MBA">MBA</option>
                  <option value="GEN">General / School / Other</option>
                </select>
                <select
                  value={selectedTier}
                  onChange={(e) => setSelectedTier(e.target.value)}
                  className="h-9 rounded-md border border-input bg-background px-3 text-xs font-medium"
                >
                  <option value="all">All Readiness Levels</option>
                  <option value="tier1">Top Performer (82%+)</option>
                  <option value="core">Strong Foundation (70–81%)</option>
                  <option value="targeted">Developing Skills (60–69%)</option>
                  <option value="critical">Needs Coaching (&lt;60%)</option>
                </select>
              </CardContent>
            </Card>

            <Card className="border-border/60 bg-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border/60 bg-muted/30 text-[11px] uppercase tracking-wider text-muted-foreground">
                      <th className="p-3.5 font-semibold">Speaker</th>
                      <th className="p-3.5 font-semibold">Group &amp; Profile</th>
                      <th className="p-3.5 font-semibold">Runs &amp; Certificate</th>
                      <th className="p-3.5 font-semibold">Score</th>
                      <th className="p-3.5 font-semibold">Eye Contact</th>
                      <th className="p-3.5 font-semibold">Speed &amp; Fillers</th>
                      <th className="p-3.5 font-semibold">Readiness Level</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40">
                    {filteredStudents.map((st) => {
                      const certEarned = st.sessions_completed >= 3 && st.readiness_score >= 55;
                      return (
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
                                  LIVE
                                </Badge>
                              )}
                            </div>
                            <div className="text-[11px] text-muted-foreground font-mono">
                              {st.roll_number}{st.email ? ` • ${st.email}` : ''}
                            </div>
                          </td>
                          <td className="p-3.5">
                            <div className="font-medium">{st.branch} • Sec {st.section}</div>
                            <div className="text-[10px] text-muted-foreground">{getTrackDisplayName(st.account_track)}</div>
                          </td>
                          <td className="p-3.5">
                            <div className="font-mono font-semibold">{st.sessions_completed} runs</div>
                            <span className={`text-[10px] font-medium ${certEarned ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'}`}>
                              {certEarned ? 'Certificate Unlocked ✓' : `${Math.min(st.sessions_completed, 3)}/3 for Certificate`}
                            </span>
                          </td>
                          <td className="p-3.5 font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">{st.readiness_score}%</td>
                          <td className="p-3.5 font-mono">{st.eye_contact}%</td>
                          <td className="p-3.5 font-mono">
                            {st.wpm} WPM <span className="text-muted-foreground">({st.filler_count} fillers)</span>
                          </td>
                          <td className="p-3.5">
                            <Badge variant="outline" className={`text-[10px] ${getTierBadgeStyle(st.tier_badge)}`}>
                              {getCleanTierLabel(st.tier_badge, st.tier)}
                            </Badge>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredStudents.length === 0 && (
                      <tr>
                        <td colSpan={7} className="p-8 text-center text-muted-foreground">
                          {dataMode === 'live'
                            ? 'No live speakers match these filters yet.'
                            : 'No records match your current filters.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}

        {/* ── TAB 3: CAMPUS LEADERBOARD, CERTIFICATES & COMPETITIONS ── */}
        {activeTab === 'leaderboard' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Card className="border-amber-500/30 bg-amber-500/[0.04]">
                <CardContent className="p-5 flex items-center justify-between">
                  <div className="space-y-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                      Mastery Certificates Unlocked
                    </span>
                    <div className="text-2xl font-bold">{milestoneSummary.certUnlocked} Speakers</div>
                    <p className="text-[11px] text-muted-foreground">Completed 3+ verified sessions (score ≥55%)</p>
                  </div>
                  <Award className="h-7 w-7 text-amber-500 shrink-0" />
                </CardContent>
              </Card>

              <Card className="border-emerald-500/30 bg-emerald-500/[0.04]">
                <CardContent className="p-5 flex items-center justify-between">
                  <div className="space-y-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                      Referral &amp; Placement Shortlist Ready
                    </span>
                    <div className="text-2xl font-bold">{milestoneSummary.referralReady} Speakers</div>
                    <p className="text-[11px] text-muted-foreground">75%+ score across 3+ practice sessions</p>
                  </div>
                  <Briefcase className="h-7 w-7 text-emerald-500 shrink-0" />
                </CardContent>
              </Card>

              <Card className="border-indigo-500/30 bg-indigo-500/[0.04]">
                <CardContent className="p-5 flex items-center justify-between">
                  <div className="space-y-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                      Faculty &amp; Professors League
                    </span>
                    <div className="text-2xl font-bold">{milestoneSummary.activeProOrFaculty} Joined</div>
                    <p className="text-[11px] text-muted-foreground">Host inter-department educator speaking contests</p>
                  </div>
                  <Trophy className="h-7 w-7 text-indigo-500 shrink-0" />
                </CardContent>
              </Card>
            </div>

            <Card className="border-border/60 bg-card overflow-hidden">
              <CardHeader className="border-b border-border/40 pb-3 flex flex-row items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-sm font-bold flex items-center gap-2">
                    <Trophy className="h-4 w-4 text-amber-500" />
                    <span>Top Campus &amp; Cohort Merit Leaderboard</span>
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Ranked by overall communication score, camera focus &amp; practice consistency (click any row to inspect reports)
                  </CardDescription>
                </div>
                <Badge variant="outline" className="text-[10px]">
                  {dataMode === 'live' ? 'Live Database Rankings' : 'Combined Cohort Rankings'}
                </Badge>
              </CardHeader>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border/60 bg-muted/30 text-[11px] uppercase tracking-wider text-muted-foreground">
                      <th className="p-3.5 font-semibold w-14">Rank</th>
                      <th className="p-3.5 font-semibold">Speaker</th>
                      <th className="p-3.5 font-semibold">Department / Track</th>
                      <th className="p-3.5 font-semibold">Completed Runs</th>
                      <th className="p-3.5 font-semibold">Overall Score</th>
                      <th className="p-3.5 font-semibold">Division Seal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40">
                    {meritLeaderboard.map((st, idx) => {
                      const sealLabel =
                        st.readiness_score >= 82
                          ? 'Gold • Apex Orator'
                          : st.readiness_score >= 70
                          ? 'Silver • Commanding'
                          : 'Challenger Division';
                      const sealClass =
                        st.readiness_score >= 82
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40'
                          : st.readiness_score >= 70
                          ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/40'
                          : 'bg-slate-500/10 text-muted-foreground border-border';

                      return (
                        <tr
                          key={st.id}
                          onClick={() => setSelectedStudent(st)}
                          className="hover:bg-muted/30 cursor-pointer transition-colors"
                        >
                          <td className="p-3.5 font-extrabold font-mono text-indigo-600 dark:text-indigo-400">
                            #{idx + 1}
                          </td>
                          <td className="p-3.5 font-bold text-foreground">
                            {st.name}
                            {st.is_live && (
                              <Badge variant="outline" className="ml-2 text-[9px] border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 py-0">
                                LIVE
                              </Badge>
                            )}
                          </td>
                          <td className="p-3.5 text-muted-foreground">
                            {st.branch} • {getTrackDisplayName(st.account_track)}
                          </td>
                          <td className="p-3.5 font-mono">{st.sessions_completed} runs</td>
                          <td className="p-3.5 font-bold tabular-nums">{st.readiness_score}%</td>
                          <td className="p-3.5">
                            <Badge variant="outline" className={`text-[10px] ${sealClass}`}>
                              {sealLabel}
                            </Badge>
                          </td>
                        </tr>
                      );
                    })}
                    {meritLeaderboard.length === 0 && (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-muted-foreground">
                          No completed runs found yet. Once members record sessions, rankings update live here.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}

        {/* ── TAB 4: SCORING GUIDE & PLATFORM FEATURES ── */}
        {activeTab === 'criteria' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                {
                  title: 'Top Performer (82%+)',
                  badge: 'Gold Division Ready',
                  style: 'border-emerald-500/30 bg-emerald-500/[0.04]',
                  points: [
                    'Steady camera eye contact (75%+ across the full session)',
                    'Natural speaking pace (130–155 WPM) with minimal filler words',
                    'Clear structure across interviews, debates, keynotes & technical viva',
                  ],
                },
                {
                  title: 'Strong Foundation (70% – 81%)',
                  badge: 'Silver Division',
                  style: 'border-indigo-500/30 bg-indigo-500/[0.04]',
                  points: [
                    'Consistent posture alignment and clear audio delivery',
                    'Good topic coverage with minor speed or hesitation adjustments needed',
                    'Ready for campus drives, panel discussions & competitions',
                  ],
                },
                {
                  title: 'Developing Skills (60% – 69%)',
                  badge: 'Guided Practice',
                  style: 'border-amber-500/30 bg-amber-500/[0.04]',
                  points: [
                    'Eye gaze drift or uneven speed spotted in session comparison',
                    'Benefits from AI Enhanced Answers & alternative vocabulary suggestions',
                    'Recommended target: 3–5 sessions on Practice Studio',
                  ],
                },
                {
                  title: 'Needs Coaching (< 60%)',
                  badge: 'Mentor Focus',
                  style: 'border-rose-500/30 bg-rose-500/[0.04]',
                  points: [
                    'Low eye contact, very brief spoken answers, or frequent hesitation pauses',
                    'Assign warm-up drills and English/Hinglish bilingual practice tracks',
                    'Review full AI session reports together before re-testing',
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

            <Card className="border-border/60 bg-card">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold">Core Capabilities Available to Your Institution</CardTitle>
                <CardDescription className="text-xs">
                  Everything included in your VaniDarpan Campus Workspace with zero extra hardware costs
                </CardDescription>
              </CardHeader>
              <CardContent className="p-4 pt-2 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="p-3.5 rounded-lg bg-muted/30 border border-border/40 space-y-1">
                  <div className="font-bold text-foreground">AI Transcript Fix &amp; Better Answers</div>
                  <p className="text-muted-foreground leading-relaxed">
                    Every session gives speakers corrected transcripts, sharper alternative words, and an upgraded model version tailored to their exact topic.
                  </p>
                </div>
                <div className="p-3.5 rounded-lg bg-muted/30 border border-border/40 space-y-1">
                  <div className="font-bold text-foreground">Verified Progress Certificates</div>
                  <p className="text-muted-foreground leading-relaxed">
                    Learners unlock cumulative Gold, Silver, and Challenger certificates after 3+ runs showing real score growth from baseline to peak.
                  </p>
                </div>
                <div className="p-3.5 rounded-lg bg-muted/30 border border-border/40 space-y-1">
                  <div className="font-bold text-foreground">Student, School &amp; Faculty Tracks</div>
                  <p className="text-muted-foreground leading-relaxed">
                    Supports engineering/MBA interviews, school debates, leadership speeches, and inter-department Professors Communication Leagues.
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      {/* Speaker Profile & Session History Modal */}
      <Dialog open={!!selectedStudent} onOpenChange={(open) => !open && setSelectedStudent(null)}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span>{selectedStudent?.name}</span>
                {selectedStudent?.is_live && (
                  <Badge variant="outline" className="text-[9px] border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                    LIVE
                  </Badge>
                )}
              </div>
              <Badge variant="outline" className={`text-[10px] ${getTierBadgeStyle(selectedStudent?.tier_badge || 'core')}`}>
                {selectedStudent ? getCleanTierLabel(selectedStudent.tier_badge, selectedStudent.tier) : ''}
              </Badge>
            </DialogTitle>
            <DialogDescription className="text-xs font-mono">
              {selectedStudent?.roll_number} • {selectedStudent?.branch_full} • {getTrackDisplayName(selectedStudent?.account_track)}
              {selectedStudent?.email ? ` • ${selectedStudent.email}` : ''}
            </DialogDescription>
          </DialogHeader>

          {selectedStudent && (
            <div className="space-y-4 py-2 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-lg bg-muted/40 border border-border/40">
                  <span className="text-[10px] text-muted-foreground uppercase block">Avg Score</span>
                  <span className="text-lg font-bold text-indigo-600 dark:text-indigo-400">
                    {selectedStudent.readiness_score}%
                  </span>
                </div>
                <div className="p-3 rounded-lg bg-muted/40 border border-border/40">
                  <span className="text-[10px] text-muted-foreground uppercase block">Sessions</span>
                  <span className="text-lg font-bold">{selectedStudent.sessions_completed}</span>
                </div>
                <div className="p-3 rounded-lg bg-muted/40 border border-border/40">
                  <span className="text-[10px] text-muted-foreground uppercase block">Eye / Posture</span>
                  <span className="text-sm font-bold">{selectedStudent.eye_contact}% / {selectedStudent.posture ?? 0}%</span>
                </div>
                <div className="p-3 rounded-lg bg-muted/40 border border-border/40">
                  <span className="text-[10px] text-muted-foreground uppercase block">Speed / Fillers</span>
                  <span className="text-sm font-bold">
                    {selectedStudent.wpm} / {selectedStudent.filler_count}
                  </span>
                </div>
              </div>

              {/* Milestone & Referral Eligibility Status */}
              <div className="p-3 rounded-lg bg-indigo-500/[0.06] border border-indigo-500/20 flex items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-foreground block">
                    {selectedStudent.sessions_completed >= 3 && selectedStudent.readiness_score >= 55
                      ? 'Mastery Certificate Unlocked'
                      : `Certificate Progress: ${Math.min(selectedStudent.sessions_completed, 3)} of 3 Sessions Completed`}
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    {selectedStudent.sessions_completed >= 3 && selectedStudent.readiness_score >= 75
                      ? 'Qualifies as Referral-Ready (Score ≥ 75% across 3+ runs)'
                      : 'Needs 3+ sessions with 75%+ average for Referral Shortlist'}
                  </span>
                </div>
                <Award className="h-5 w-5 text-amber-500 shrink-0" />
              </div>

              {selectedStudent.recent_sessions && selectedStudent.recent_sessions.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-border/40">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-primary" />
                    <span>Recorded Sessions ({selectedStudent.recent_sessions.length})</span>
                  </div>
                  <div className="space-y-2">
                    {selectedStudent.recent_sessions.map((rs) => (
                      <div key={rs.id} className="p-2.5 rounded-lg bg-muted/25 border border-border/40 flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-foreground truncate">{rs.topic}</div>
                          <div className="text-[10px] text-muted-foreground font-mono">
                            {rs.duration}s • Eye {rs.eye_contact}% • {rs.wpm} WPM • {rs.filler_count} fillers
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <Badge variant="secondary" className="text-[10px] font-bold">
                            {rs.confidence_score}%
                          </Badge>
                          <Link href={`/report/${rs.id}`}>
                            <Button size="sm" variant="outline" className="h-7 px-2 text-[10px] gap-1">
                              <span>Report</span>
                              <ExternalLink className="h-2.5 w-2.5" />
                            </Button>
                          </Link>
                        </div>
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
