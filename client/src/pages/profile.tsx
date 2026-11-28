// client/src/pages/profile.tsx
import { useEffect, useState, useMemo } from 'react';
import { useLocation, Link } from 'wouter';
import {
  User,
  ArrowLeft,
  LogOut,
  Download,
  Award,
  Clock,
  Video,
  Eye,
  Volume2,
  Sparkles,
  ArrowRight,
  TrendingUp,
  Edit2,
  Check,
  Building2,
  GraduationCap,
  Phone,
  Save,
  Loader2,
  Mail,
  Briefcase,
  BookOpen,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useQuery } from '@tanstack/react-query';
import { useToast } from '@/hooks/use-toast';
import { getCurrentUser, logout, getUserProfileMeta, setUserProfileMeta, type AccountTrackType } from '@/utils/auth';
import type { Session } from '@shared/schema';

const getConfidence = (s: any): number => Math.round(s?.confidenceScore ?? s?.confidence_score ?? 0);
const getEyeContact = (s: any): number => Math.round(s?.eyeContactPercentage ?? s?.eye_contact_percentage ?? 0);
const getWpm = (s: any): number => Math.round(s?.wordsPerMinute ?? s?.words_per_minute ?? 0);
const getFillers = (s: any): number => Number(s?.fillerWordsCount ?? s?.filler_words_count ?? 0);
const getDuration = (s: any): number => Number(s?.duration ?? 0);
const getCreatedAt = (s: any): string => s?.createdAt ?? s?.created_at ?? new Date().toISOString();

const GOAL_PRESETS = [
  'Public Speaking & Stage Confidence',
  'Debate, Elocution & Model UN',
  'Presentations & Teaching Lectures',
  'Job Interviews & Career Growth',
  'Startup & Project Pitching',
  'Everyday Spoken English / Hindi Fluency',
];

const TRACK_LABELS: Record<string, string> = {
  school: 'School Student',
  college: 'College / University Student',
  campus: 'College / University Student',
  professional: 'Educator / Professional / Founder',
  individual: 'Independent Learner',
};

export default function Profile() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [currentUser, setCurrentUser] = useState<{ id: string; name: string } | null>(null);
  const [isEditingName, setIsEditingName] = useState(false);
  const [editedName, setEditedName] = useState('');

  // Universal Speaker Profile Form State (for everyone: school, college, professional, solo)
  const [accountTrack, setAccountTrack] = useState<'school' | 'college' | 'professional' | 'individual'>('individual');
  const [college, setCollege] = useState('');
  const [collegeContact, setCollegeContact] = useState('');
  const [branch, setBranch] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [batchYear, setBatchYear] = useState('');
  const [section, setSection] = useState('');
  const [phone, setPhone] = useState('');
  const [targetRole, setTargetRole] = useState('Public Speaking & Stage Confidence');
  const [skillLevel, setSkillLevel] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Intermediate');
  const [preferredLanguage, setPreferredLanguage] = useState<'en-IN' | 'hi-IN' | 'en-US'>('en-IN');
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const normalizeTrack = (t?: AccountTrackType): 'school' | 'college' | 'professional' | 'individual' => {
    if (t === 'school') return 'school';
    if (t === 'college' || t === 'campus') return 'college';
    if (t === 'professional') return 'professional';
    return 'individual';
  };

  useEffect(() => {
    const user = getCurrentUser();
    const uid = user?.id || 'guest-user';
    if (user) {
      setCurrentUser(user);
      setEditedName(user.name);
    } else {
      setCurrentUser({ id: 'guest-user', name: 'Speaker' });
      setEditedName('Speaker');
    }

    const cached = getUserProfileMeta(uid);
    if (cached.accountTrack) setAccountTrack(normalizeTrack(cached.accountTrack));
    if (cached.college) setCollege(cached.college);
    if (cached.collegeContact) setCollegeContact(cached.collegeContact);
    if (cached.branch) setBranch(cached.branch);
    if (cached.rollNumber) setRollNumber(cached.rollNumber);
    if (cached.batchYear) setBatchYear(cached.batchYear);
    if (cached.section) setSection(cached.section);
    if (cached.phone) setPhone(cached.phone);
    if (cached.targetRole) setTargetRole(cached.targetRole);
    if (cached.skillLevel === 'Beginner' || cached.skillLevel === 'Intermediate' || cached.skillLevel === 'Advanced') {
      setSkillLevel(cached.skillLevel);
    }
    if (cached.preferredLanguage === 'en-IN' || cached.preferredLanguage === 'hi-IN' || cached.preferredLanguage === 'en-US') {
      setPreferredLanguage(cached.preferredLanguage);
    }

    if (uid && uid !== 'guest-user') {
      fetch(`/api/users/${uid}/profile`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          const u = data?.user;
          if (!u) return;
          if (u.name) {
            setCurrentUser({ id: uid, name: u.name });
            setEditedName(u.name);
          }
          if (u.accountTrack) setAccountTrack(normalizeTrack(u.accountTrack));
          if (u.college) setCollege(u.college);
          if (u.collegeContact) setCollegeContact(u.collegeContact);
          if (u.branch) setBranch(u.branch);
          if (u.rollNumber) setRollNumber(u.rollNumber);
          if (u.batchYear) setBatchYear(u.batchYear);
          if (u.section) setSection(u.section);
          if (u.phone) setPhone(u.phone);
          if (u.targetRole) setTargetRole(u.targetRole);
          if (u.skillLevel === 'Beginner' || u.skillLevel === 'Intermediate' || u.skillLevel === 'Advanced') {
            setSkillLevel(u.skillLevel);
          }
          if (u.preferredLanguage === 'en-IN' || u.preferredLanguage === 'hi-IN' || u.preferredLanguage === 'en-US') {
            setPreferredLanguage(u.preferredLanguage);
          }
          setUserProfileMeta(uid, u);
        })
        .catch(() => {});
    }
  }, []);

  const userId = currentUser?.id;

  const { data: apiSessions } = useQuery<Session[]>({
    queryKey: ['/api/sessions', userId],
    queryFn: async () => {
      const response = await fetch(`/api/sessions${userId && userId !== 'guest-user' ? `?userId=${userId}` : ''}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (response.ok) {
        const data = await response.json();
        return Array.isArray(data) ? data : [];
      }
      return [];
    },
    refetchOnMount: 'always',
  });

  const mergedSessions = useMemo(() => {
    const apiList = Array.isArray(apiSessions) ? apiSessions : [];
    let localList: any[] = [];
    try {
      const userKey = userId && userId !== 'guest-user' ? `miral_completed_sessions_${userId}` : 'miral_completed_sessions_guest';
      const stored = localStorage.getItem(userKey);
      localList = stored ? JSON.parse(stored) : [];
      if (!Array.isArray(localList)) localList = [];
    } catch {
      localList = [];
    }

    const validApiList = apiList.filter((s: any) => getDuration(s) > 0 && (!userId || userId === 'guest-user' || !s.userId || s.userId === userId));
    const validLocalList = localList.filter((s: any) => getDuration(s) > 0 && (!userId || userId === 'guest-user' || !s.userId || s.userId === userId));

    const map = new Map<string, any>();
    [...validApiList, ...validLocalList].forEach((item) => {
      if (item && item.id && !map.has(item.id)) {
        map.set(item.id, item);
      }
    });

    return Array.from(map.values()).sort((a, b) => new Date(getCreatedAt(b)).getTime() - new Date(getCreatedAt(a)).getTime());
  }, [apiSessions, userId]);

  const stats = useMemo(() => {
    if (!mergedSessions.length) {
      return { totalSessions: 0, avgScore: 0, totalTimeMinutes: 0, bestScore: 0, avgEyeContact: 0, avgWpm: 0, totalFillers: 0 };
    }
    const totalSessions = mergedSessions.length;
    const totalTimeSec = mergedSessions.reduce((acc, s) => acc + getDuration(s), 0);
    const totalConfidence = mergedSessions.reduce((acc, s) => acc + getConfidence(s), 0);
    const totalEye = mergedSessions.reduce((acc, s) => acc + getEyeContact(s), 0);
    const totalWpm = mergedSessions.reduce((acc, s) => acc + getWpm(s), 0);
    const totalFillers = mergedSessions.reduce((acc, s) => acc + getFillers(s), 0);
    const bestScore = Math.max(...mergedSessions.map((s) => getConfidence(s)), 0);

    return {
      totalSessions,
      avgScore: Math.round(totalConfidence / totalSessions),
      totalTimeMinutes: Math.round(totalTimeSec / 60) || (totalSessions > 0 ? 1 : 0),
      bestScore,
      avgEyeContact: Math.round(totalEye / totalSessions),
      avgWpm: Math.round(totalWpm / totalSessions),
      totalFillers,
    };
  }, [mergedSessions]);

  const isInstitutional = accountTrack === 'school' || accountTrack === 'college';

  const profileCompletion = useMemo(() => {
    const checks = [
      Boolean((editedName || currentUser?.name || '').trim()),
      Boolean(accountTrack),
      Boolean(targetRole.trim()),
      isInstitutional ? Boolean(college.trim()) : Boolean(skillLevel),
    ];
    const pct = Math.round((checks.filter(Boolean).length / checks.length) * 100);
    return {
      pct,
      isComplete: checks.every(Boolean),
    };
  }, [editedName, currentUser, accountTrack, targetRole, isInstitutional, college, skillLevel]);

  const handleSaveName = async () => {
    if (!editedName.trim()) return;
    const clean = editedName.trim();
    localStorage.setItem('userName', clean);
    sessionStorage.setItem('userName', clean);
    setCurrentUser((prev) => (prev ? { ...prev, name: clean } : { id: 'guest-user', name: clean }));
    setIsEditingName(false);
    if (userId && userId !== 'guest-user') {
      try {
        await fetch(`/api/users/${userId}/profile`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: clean }),
        });
      } catch {}
    }
  };

  const handleSaveFullProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isInstitutional && !college.trim()) {
      toast({
        title: accountTrack === 'school' ? 'School Name Required' : 'College Name Required',
        description: `Please enter your ${accountTrack === 'school' ? 'School' : 'College / University'} name so we can set up your profile & programs.`,
        variant: 'destructive',
      });
      return;
    }

    setIsSavingProfile(true);
    const payload = {
      name: (editedName || currentUser?.name || 'Speaker').trim(),
      accountTrack,
      college: college.trim(),
      collegeContact: collegeContact.trim(),
      branch: branch.trim(),
      rollNumber: rollNumber.trim(),
      batchYear: batchYear.trim(),
      section: section.trim(),
      phone: phone.trim(),
      targetRole: targetRole.trim(),
      skillLevel,
      preferredLanguage,
    };

    try {
      if (userId && userId !== 'guest-user') {
        const res = await fetch(`/api/users/${userId}/profile`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.user) {
            setUserProfileMeta(userId, data.user);
            if (data.user.name) setCurrentUser({ id: userId, name: data.user.name });
          }
        } else {
          setUserProfileMeta(userId, { ...payload, profileComplete: profileCompletion.isComplete, completionPercentage: profileCompletion.pct });
        }
      } else if (userId) {
        setUserProfileMeta(userId, { ...payload, profileComplete: profileCompletion.isComplete, completionPercentage: profileCompletion.pct });
      }

      toast({
        title: 'Speaker Profile Updated',
        description: college.trim()
          ? `Profile saved for ${college.trim()} — your AI Progress Card is now calibrated to your goals.`
          : 'Your speaker profile and AI Progress Card calibration are saved.',
      });
    } catch {
      if (userId) {
        setUserProfileMeta(userId, { ...payload, profileComplete: profileCompletion.isComplete, completionPercentage: profileCompletion.pct });
      }
      toast({
        title: 'Profile Saved Locally',
        description: 'Your speaker profile details have been updated.',
      });
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleExport = () => {
    const exportData = {
      user: currentUser,
      profile: getUserProfileMeta(userId),
      stats,
      sessions: mergedSessions,
      exportedAt: new Date().toISOString(),
    };
    const dataBlob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(dataBlob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `vanidarpan-profile-${new Date().toISOString().split('T')[0]}.json`;
    link.click();
  };

  return (
    <div className="min-h-screen bg-background pb-12">
      <div className="container max-w-5xl mx-auto px-4 py-6 sm:py-8 space-y-6">
        {/* Navigation & Header */}
        <div className="flex items-center justify-between">
          <Button variant="ghost" size="sm" className="gap-2 text-xs font-semibold" onClick={() => setLocation('/dashboard')}>
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Dashboard</span>
          </Button>

          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={handleExport} className="text-xs h-8 gap-1.5">
              <Download className="h-3.5 w-3.5" />
              <span>Export History</span>
            </Button>

            <Button size="sm" variant="destructive" onClick={logout} className="text-xs h-8 gap-1.5">
              <LogOut className="h-3.5 w-3.5" />
              <span>Logout</span>
            </Button>
          </div>
        </div>

        {/* Universal Speaker Identity Banner */}
        <Card className="border border-border/80 bg-card shadow-xs">
          <CardContent className="p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="h-16 w-16 rounded-2xl bg-primary/10 border-2 border-primary/30 flex items-center justify-center text-primary text-2xl font-extrabold shadow-inner">
                  {(currentUser?.name || 'U').charAt(0).toUpperCase()}
                </div>

                <div className="space-y-1">
                  {isEditingName ? (
                    <div className="flex items-center gap-2">
                      <Input
                        value={editedName}
                        onChange={(e) => setEditedName(e.target.value)}
                        className="h-8 text-sm font-semibold max-w-[200px]"
                        placeholder="Enter your name"
                      />
                      <Button size="sm" onClick={handleSaveName} className="h-8 px-2.5 text-xs">
                        <Check className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <h1 className="text-xl sm:text-2xl font-bold text-foreground">{currentUser?.name || 'Speaker'}</h1>
                      <button
                        onClick={() => setIsEditingName(true)}
                        className="text-muted-foreground hover:text-foreground transition-colors p-1"
                        title="Edit Name"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  <div className="flex items-center gap-2 flex-wrap text-xs text-muted-foreground">
                    <Badge variant="outline" className="text-[10px] border-primary/30 text-primary font-semibold">
                      {TRACK_LABELS[accountTrack] || 'Speaker'} {college.trim() ? `• ${college.trim()}` : ''}
                    </Badge>
                    {targetRole && (
                      <Badge variant="outline" className="text-[10px] border-border text-muted-foreground">
                        {targetRole}
                      </Badge>
                    )}
                    <Badge
                      variant="secondary"
                      className={`text-[10px] ${
                        profileCompletion.isComplete
                          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                          : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
                      }`}
                    >
                      Profile {profileCompletion.pct}% Complete
                    </Badge>
                  </div>
                </div>
              </div>

              <Link href="/practice">
                <Button className="text-xs font-semibold h-10 px-5 gap-2 shadow-sm">
                  <Video className="h-4 w-4" />
                  <span>Start New Practice</span>
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>

        {/* Universal Profile & Personalization Form */}
        <Card className="border border-primary/25 bg-card shadow-xs">
          <CardHeader className="pb-3 border-b border-border/40">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GraduationCap className="h-4 w-4 text-primary" />
                <div>
                  <CardTitle className="text-sm font-bold text-foreground">
                    Complete Your Speaker Profile
                  </CardTitle>
                  <CardDescription className="text-xs text-muted-foreground mt-0.5">
                    Built for everyone — whether you're a school debater, college student, educator, or professional. These details power your AI Progress Card, challenges & institutional certificates.
                  </CardDescription>
                </div>
              </div>
              <Badge variant="outline" className="text-[10px] font-mono w-fit">
                {profileCompletion.pct}% Complete
              </Badge>
            </div>
            <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden mt-3">
              <div
                className="h-full bg-indigo-600 rounded-full transition-all duration-300"
                style={{ width: `${profileCompletion.pct}%` }}
              />
            </div>
          </CardHeader>

          <CardContent className="p-5">
            <form onSubmit={handleSaveFullProfile} className="space-y-4 text-xs">
              {/* 4 Inclusive Speaker Personas */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-foreground">Who are you practicing as?</Label>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {[
                    {
                      id: 'school' as const,
                      title: 'School Student',
                      desc: 'Debates, Elocution, MUN & Stage Confidence',
                      icon: BookOpen,
                    },
                    {
                      id: 'college' as const,
                      title: 'College / University',
                      desc: 'Presentations, Viva, Debates, GDs & Career',
                      icon: GraduationCap,
                    },
                    {
                      id: 'professional' as const,
                      title: 'Educator / Professional',
                      desc: 'Keynotes, Teaching, Pitches & Leadership',
                      icon: Briefcase,
                    },
                    {
                      id: 'individual' as const,
                      title: 'Independent Learner',
                      desc: 'Everyday Confidence, Hindi/English Fluency',
                      icon: User,
                    },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    const active = accountTrack === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAccountTrack(opt.id)}
                        className={`p-3 rounded-xl border text-left transition-all flex items-start gap-2.5 ${
                          active
                            ? 'border-indigo-600 bg-indigo-500/[0.06] ring-1 ring-indigo-600/30'
                            : 'border-border/60 bg-muted/20 hover:bg-muted/40'
                        }`}
                      >
                        <Icon className={`h-4 w-4 mt-0.5 shrink-0 ${active ? 'text-indigo-600' : 'text-muted-foreground'}`} />
                        <div>
                          <div className="font-bold text-foreground">{opt.title}</div>
                          <p className="text-[10px] text-muted-foreground mt-0.5 leading-snug">{opt.desc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Core Identity, Comfort Level, Language & Contact */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="prof-name" className="text-xs font-medium">Full Name</Label>
                  <Input
                    id="prof-name"
                    value={editedName}
                    onChange={(e) => setEditedName(e.target.value)}
                    placeholder="Your full name"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="prof-level" className="text-xs font-medium">Speaking Comfort Level</Label>
                  <select
                    id="prof-level"
                    value={skillLevel}
                    onChange={(e) => setSkillLevel(e.target.value as 'Beginner' | 'Intermediate' | 'Advanced')}
                    className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs font-medium"
                  >
                    <option value="Beginner">Beginner (Building stage confidence)</option>
                    <option value="Intermediate">Intermediate (Refining pace & clarity)</option>
                    <option value="Advanced">Advanced (Executive / Competition polish)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="prof-lang" className="text-xs font-medium">Preferred Practice Language</Label>
                  <select
                    id="prof-lang"
                    value={preferredLanguage}
                    onChange={(e) => setPreferredLanguage(e.target.value as 'en-IN' | 'hi-IN' | 'en-US')}
                    className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs font-medium"
                  >
                    <option value="en-IN">English (India)</option>
                    <option value="hi-IN">हिन्दी (Hindi / Bilingual)</option>
                    <option value="en-US">English (US)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="prof-phone" className="text-xs font-medium flex items-center gap-1">
                    <Phone className="h-3 w-3 text-muted-foreground" />
                    <span>Phone / WhatsApp (Optional)</span>
                  </Label>
                  <Input
                    id="prof-phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. +91 98XXXXXXXX"
                    className="h-9 text-xs"
                  />
                </div>
              </div>

              {/* Primary Speaking Goal + Quick Presets */}
              <div className="space-y-2">
                <Label htmlFor="prof-goal" className="text-xs font-semibold text-foreground">
                  What do you want to improve or prepare for?
                </Label>
                <Input
                  id="prof-goal"
                  value={targetRole}
                  onChange={(e) => setTargetRole(e.target.value)}
                  placeholder="e.g. Inter-school Debate Competition, TEDx Talk, Storytelling, Interview..."
                  className="h-9 text-xs"
                />
                <div className="flex flex-wrap gap-1.5">
                  {GOAL_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setTargetRole(preset)}
                      className={`px-2.5 py-1 rounded-full border text-[10px] font-medium transition-all ${
                        targetRole === preset
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-muted/40 text-muted-foreground border-border/60 hover:text-foreground'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* School / College / Organization Section (shown for School/College students & optional for Professionals) */}
              <div className="p-3.5 rounded-xl bg-muted/25 border border-border/50 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5 text-primary" />
                    {accountTrack === 'school'
                      ? 'School & Debate Club Details'
                      : accountTrack === 'college'
                      ? 'College / University Details'
                      : 'Organization / Institution Details (Optional)'}
                  </span>
                  <span className="text-[10px] text-muted-foreground">
                    Helps connect your school/college programs, competitions & certificates
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="prof-college" className="text-xs font-semibold">
                      {accountTrack === 'school'
                        ? 'School Name'
                        : accountTrack === 'college'
                        ? 'College / University Name'
                        : 'School / College / Organization Name'}
                      {isInstitutional && <span className="text-rose-500"> *</span>}
                    </Label>
                    <Input
                      id="prof-college"
                      value={college}
                      onChange={(e) => setCollege(e.target.value)}
                      placeholder={
                        accountTrack === 'school'
                          ? 'e.g. Delhi Public School / Kendriya Vidyalaya'
                          : 'e.g. St. Xavier’s College / Apex Institute / Your Org'
                      }
                      className="h-9 text-xs bg-background"
                      required={isInstitutional}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="prof-college-contact" className="text-xs font-semibold flex items-center gap-1">
                      <Mail className="h-3 w-3 text-muted-foreground" />
                      <span>Teacher / Club Coordinator / Institutional Contact Email (Optional)</span>
                    </Label>
                    <Input
                      id="prof-college-contact"
                      type="email"
                      value={collegeContact}
                      onChange={(e) => setCollegeContact(e.target.value)}
                      placeholder="e.g. principal@school.edu or coordinator@college.edu"
                      className="h-9 text-xs bg-background"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="prof-branch" className="text-xs font-medium">
                      {accountTrack === 'school' ? 'Class / Stream / Club' : 'Department / Field / Role'}
                    </Label>
                    <Input
                      id="prof-branch"
                      value={branch}
                      onChange={(e) => setBranch(e.target.value)}
                      placeholder={accountTrack === 'school' ? 'e.g. Class 10, Debate Society' : 'e.g. BA English, CSE, Marketing'}
                      className="h-9 text-xs bg-background"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="prof-roll" className="text-xs font-medium">Student / Member ID (Optional)</Label>
                    <Input
                      id="prof-roll"
                      value={rollNumber}
                      onChange={(e) => setRollNumber(e.target.value)}
                      placeholder="e.g. 10A-24 or 23CS1001"
                      className="h-9 text-xs bg-background"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="prof-batch" className="text-xs font-medium">Year / Academic Batch (Optional)</Label>
                    <Input
                      id="prof-batch"
                      value={batchYear}
                      onChange={(e) => setBatchYear(e.target.value)}
                      placeholder="e.g. 2026-27"
                      className="h-9 text-xs bg-background"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <Button type="submit" disabled={isSavingProfile} className="h-9 px-5 text-xs font-semibold gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white">
                  {isSavingProfile ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  <span>{isSavingProfile ? 'Saving Profile...' : 'Save Complete Profile'}</span>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Primary Performance Telemetry */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="border border-border/60 bg-card shadow-xs p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
              <span>Total Sessions</span>
              <Video className="h-4 w-4 text-primary" />
            </div>
            <div className="text-2xl sm:text-3xl font-bold font-mono text-foreground tabular-nums">{stats.totalSessions}</div>
            <p className="text-[11px] text-muted-foreground">Completed practice audits</p>
          </Card>

          <Card className="border border-border/60 bg-card shadow-xs p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
              <span>Avg Confidence</span>
              <Award className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="text-2xl sm:text-3xl font-bold font-mono text-emerald-600 tabular-nums">{stats.avgScore > 0 ? `${stats.avgScore}%` : '0%'}</div>
            <p className="text-[11px] text-muted-foreground">Overall performance index</p>
          </Card>

          <Card className="border border-border/60 bg-card shadow-xs p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
              <span>Practice Time</span>
              <Clock className="h-4 w-4 text-blue-600" />
            </div>
            <div className="text-2xl sm:text-3xl font-bold font-mono text-blue-600 tabular-nums">{stats.totalTimeMinutes}m</div>
            <p className="text-[11px] text-muted-foreground">Active speaking minutes</p>
          </Card>

          <Card className="border border-border/60 bg-card shadow-xs p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
              <span>Highest Score</span>
              <TrendingUp className="h-4 w-4 text-amber-500" />
            </div>
            <div className="text-2xl sm:text-3xl font-bold font-mono text-amber-500 tabular-nums">{stats.bestScore > 0 ? `${stats.bestScore}%` : '0%'}</div>
            <p className="text-[11px] text-muted-foreground">Personal best session</p>
          </Card>
        </div>

        {/* Secondary Metric Breakdown */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card className="border border-border/60 bg-card shadow-xs p-4 flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600">
              <Eye className="h-5 w-5" />
            </div>
            <div>
              <span className="text-[11px] text-muted-foreground block font-medium">Average Eye Focus</span>
              <span className="text-lg font-bold font-mono text-foreground tabular-nums">{stats.avgEyeContact > 0 ? `${stats.avgEyeContact}%` : '0%'}</span>
            </div>
          </Card>

          <Card className="border border-border/60 bg-card shadow-xs p-4 flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-600">
              <Volume2 className="h-5 w-5" />
            </div>
            <div>
              <span className="text-[11px] text-muted-foreground block font-medium">Average Speaking Pace</span>
              <span className="text-lg font-bold font-mono text-foreground tabular-nums">{stats.avgWpm > 0 ? `${stats.avgWpm} WPM` : '0 WPM'}</span>
            </div>
          </Card>

          <Card className="border border-border/60 bg-card shadow-xs p-4 flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-600">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <span className="text-[11px] text-muted-foreground block font-medium">Total Fillers Tracked</span>
              <span className="text-lg font-bold font-mono text-foreground tabular-nums">{stats.totalFillers} detected</span>
            </div>
          </Card>
        </div>

        {/* Recent Practice History */}
        <Card className="border border-border/60 bg-card shadow-xs">
          <CardHeader className="pb-3 border-b border-border/40 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-bold uppercase tracking-wider text-foreground">Your Practice History & Diagnostics</CardTitle>
              <CardDescription className="text-xs text-muted-foreground mt-0.5">
                Review detailed reports and speech metrics from all completed sessions.
              </CardDescription>
            </div>
            <Badge variant="outline" className="text-xs">{mergedSessions.length} Total</Badge>
          </CardHeader>
          <CardContent className="p-4">
            {mergedSessions.length === 0 ? (
              <div className="text-center py-10 space-y-3">
                <Video className="h-10 w-10 text-muted-foreground/50 mx-auto" />
                <h3 className="text-sm font-semibold text-foreground">No practice sessions recorded yet</h3>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  Launch your first practice session to get real-time vision and acoustic metrics.
                </p>
                <Link href="/practice">
                  <Button size="sm" className="text-xs font-semibold">Launch Practice Now</Button>
                </Link>
              </div>
            ) : (
              <div className="space-y-3">
                {mergedSessions.map((s, idx) => {
                  const conf = getConfidence(s);
                  const eye = getEyeContact(s);
                  const wpm = getWpm(s);
                  const dur = getDuration(s);
                  const dateStr = new Date(getCreatedAt(s)).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  });

                  return (
                    <div
                      key={s.id || idx}
                      className="p-3.5 rounded-xl border border-border/60 bg-muted/20 hover:bg-muted/40 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-foreground text-sm">{s.topic || 'General Practice Session'}</span>
                          <Badge variant="secondary" className="text-[10px]">{dur > 0 ? `${dur}s` : 'Quick Attempt'}</Badge>
                        </div>
                        <div className="flex items-center gap-3 text-muted-foreground text-[11px]">
                          <span>{dateStr}</span>
                          <span>•</span>
                          <span>Eye Focus: <strong className="text-foreground">{eye}%</strong></span>
                          <span>•</span>
                          <span>Pace: <strong className="text-foreground">{wpm} WPM</strong></span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 justify-between sm:justify-end">
                        <div className="text-right">
                          <span className="text-[10px] text-muted-foreground block font-medium">Confidence</span>
                          <span className="text-base font-bold font-mono text-emerald-600 tabular-nums">{conf}%</span>
                        </div>
                        <Link href={`/report/${s.id}`}>
                          <Button size="sm" variant="outline" className="text-xs h-8 gap-1 border-primary/30 text-primary hover:bg-primary/10">
                            <span>View Report</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
