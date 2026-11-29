// client/src/pages/pricing.tsx
import { useState } from 'react';
import { Link } from 'wouter';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Check,
  Sparkles,
  Building2,
  ShieldCheck,
  Video,
  ArrowRight,
  Award,
  Target,
  Layers,
  GraduationCap,
  Flame,
  Lock,
  Clock,
  Briefcase,
  Users,
} from 'lucide-react';

type ProBillingCycle = 'monthly' | 'quarterly' | 'annual';

const PRO_PASS_OPTIONS: Record<
  ProBillingCycle,
  {
    label: string;
    shortTag: string;
    price: string;
    original: string;
    period: string;
    subtext: string;
  }
> = {
  monthly: {
    label: '₹49 / Month',
    shortTag: 'Less than ₹2/day',
    price: '₹49',
    original: '₹149',
    period: '/ month',
    subtext: 'Affordable for every school student, graduate, teacher & speaker',
  },
  quarterly: {
    label: '₹129 / 3 Mos',
    shortTag: 'Save 12% • Season Pass',
    price: '₹129',
    original: '₹399',
    period: '/ 3 months',
    subtext: 'Earn +30 Bonus Days Free by completing your growth streak',
  },
  annual: {
    label: '₹399 / Year',
    shortTag: 'Best Value • 32% Off',
    price: '₹399',
    original: '₹999',
    period: '/ year',
    subtext: 'Full-year access to Interview Banks, Competitions & Speech Comparison',
  },
};

export default function Pricing() {
  const [proCycle, setProCycle] = useState<ProBillingCycle>('monthly');
  const activePro = PRO_PASS_OPTIONS[proCycle];

  return (
    <div className="min-h-screen bg-background py-14 sm:py-20">
      <div className="container max-w-6xl mx-auto px-4 sm:px-6 space-y-16">

        {/* Hero Section */}
        <div className="text-center max-w-3xl mx-auto space-y-4">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary px-3.5 py-1 rounded-full bg-primary/10 border border-primary/20">
            <Sparkles className="h-3.5 w-3.5" />
            <span>4-Week Launch Pilot • Built for Students, Faculty &amp; Professionals</span>
          </div>
          <h1 className="text-3xl md:text-5xl font-extrabold tracking-tight text-foreground">
            Simple, Honest Plans Starting at <span className="text-primary">₹49 / month</span>
          </h1>
          <p className="text-sm md:text-base text-muted-foreground leading-relaxed">
            Because camera analysis runs directly inside your browser without expensive video servers, we keep Pro affordable for everyone. Start with our <strong>4-Week Free Pilot</strong>, or upgrade to unlock Company Interview Question Banks, Faculty &amp; Global Competitions, and Multi-Speech Comparison.
          </p>
        </div>

        {/* 4-Week Controlled Launch Pilot Banner */}
        <div className="p-5 sm:p-6 rounded-2xl border-2 border-primary/40 bg-gradient-to-r from-primary/10 via-primary/5 to-indigo-500/5 text-foreground flex flex-col lg:flex-row lg:items-center justify-between gap-5 shadow-xs">
          <div className="space-y-2 text-center lg:text-left">
            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2">
              <Badge className="bg-primary text-primary-foreground text-xs font-bold gap-1">
                <Clock className="h-3 w-3" />
                <span>4-Week Launch Pilot Active</span>
              </Badge>
              <span className="text-xs sm:text-sm font-bold text-foreground">
                AI Enhanced Answers + Progress Comparison + Milestone Certificate Included
              </span>
            </div>
            <p className="text-xs text-muted-foreground max-w-2xl leading-relaxed">
              Try VaniDarpan free for 4 weeks (up to <strong>5 guided sessions per week</strong>) with real-time eye contact &amp; posture feedback, AI-improved speech rewrites, progress comparison, and your 3-session Mastery Certificate. Pro exclusives like Top-Company Question Banks, Global &amp; Faculty Competitions, and the future Alumni Job Referral Network support long-term platform growth.
            </p>
          </div>
          <Link href="/practice" className="shrink-0 mx-auto lg:mx-0">
            <Button className="text-xs font-semibold h-10 px-6 gap-2 shadow-xs">
              <Video className="h-3.5 w-3.5" />
              <span>Start 4-Week Pilot Free</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>

        {/* 3 Pricing Tiers Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-7 items-stretch">

          {/* Tier 1: Starter Plan */}
          <Card className="rounded-2xl border border-border/60 shadow-xs bg-card flex flex-col justify-between">
            <CardHeader className="pb-4 border-b border-border/30">
              <div className="flex items-center justify-between gap-2 mb-2">
                <Badge variant="outline" className="text-[10px] font-semibold border-border/70 text-muted-foreground">
                  Starter Access
                </Badge>
                <Badge variant="secondary" className="text-[10px] font-semibold text-primary">
                  4-Week Pilot Included
                </Badge>
              </div>
              <CardTitle className="text-xl font-bold text-foreground">Starter Mirror</CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Build your speaking baseline with live camera feedback, AI enhanced answers, and progress tracking.
              </CardDescription>
              <div className="pt-4 flex items-baseline gap-1.5">
                <span className="text-3xl font-bold text-foreground">₹0</span>
                <span className="text-xs text-muted-foreground">/ 4-week pilot</span>
              </div>
              <span className="text-[11px] text-muted-foreground pt-1 block">
                After 4 weeks: 2 practice sessions per week with core feedback
              </span>
            </CardHeader>

            <CardContent className="p-6 space-y-6 flex-1 flex flex-col justify-between">
              <ul className="space-y-3 text-xs text-muted-foreground">
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <span><strong className="text-foreground">5 practice sessions / week</strong> during 4-week pilot (2/wk after)</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <span>Live eye contact, posture, speaking speed &amp; filler tracking (English &amp; Hinglish)</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <span><strong className="text-foreground">AI Enhanced Response</strong> &amp; automatic transcript typo correction (4-Week Pilot)</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <span><strong className="text-foreground">Session Comparison</strong> (compare first attempt vs latest score)</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <span><strong className="text-foreground">Mastery Milestone Certificate</strong> (Unlocks after 3+ completed runs in Pilot)</span>
                </li>
                <li className="flex items-start gap-2 opacity-75">
                  <Lock className="h-3.5 w-3.5 text-muted-foreground shrink-0 mt-0.5" />
                  <span>Company Interview Question Banks, Speech Comparison Lab, Global Competitions &amp; Job Referrals require Pro</span>
                </li>
              </ul>

              <Link href="/practice" className="w-full">
                <Button variant="outline" className="w-full text-xs font-semibold h-10">
                  Start 4-Week Pilot Free
                </Button>
              </Link>
            </CardContent>
          </Card>

          {/* Tier 2: VaniDarpan Pro Pass */}
          <Card className="rounded-2xl border-2 border-primary shadow-xl bg-card relative flex flex-col justify-between">
            <div className="absolute -top-3 left-1/2 transform -translate-x-1/2">
              <Badge className="bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-[10px] font-bold uppercase tracking-wider py-0.5 px-3 shadow-xs whitespace-nowrap">
                Most Popular • Tailored to Your Goal
              </Badge>
            </div>

            <CardHeader className="pb-4 border-b border-border/30 pt-7 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge variant="outline" className="text-[10px] font-semibold border-primary/40 text-primary">
                  Pro Pass
                </Badge>
                <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[10px] font-bold px-2 py-0.5">
                  +30 Days Streak Bonus
                </Badge>
              </div>

              <div>
                <CardTitle className="text-xl font-bold text-foreground">VaniDarpan Pro Pass</CardTitle>
                <CardDescription className="text-xs text-muted-foreground mt-1">
                  Unlimited practice, Company Interview Packs, Faculty &amp; Global Competitions, and Speech Comparison Lab.
                </CardDescription>
              </div>

              {/* Interactive Pass Selector anchored at ₹49 */}
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-muted/60 border border-border/50">
                {(['monthly', 'quarterly', 'annual'] as ProBillingCycle[]).map((cycle) => (
                  <button
                    key={cycle}
                    type="button"
                    onClick={() => setProCycle(cycle)}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition-all ${
                      proCycle === cycle
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {PRO_PASS_OPTIONS[cycle].label}
                  </button>
                ))}
              </div>

              <div className="pt-1 space-y-1">
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-extrabold text-primary">{activePro.price}</span>
                  <span className="text-xs text-muted-foreground font-medium">{activePro.period}</span>
                  <span className="text-xs line-through text-muted-foreground/70">{activePro.original}</span>
                  <Badge variant="secondary" className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/20">
                    {activePro.shortTag}
                  </Badge>
                </div>
                <span className="text-[11px] text-muted-foreground block">{activePro.subtext}</span>
              </div>
            </CardHeader>

            <CardContent className="p-6 space-y-5 flex-1 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="p-3 rounded-xl bg-indigo-500/[0.07] border border-indigo-500/25 space-y-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                    <Target className="h-3.5 w-3.5" />
                    <span>Unlocks Matched to Your Profile:</span>
                  </span>
                  <ul className="space-y-1 text-[11px] text-foreground/90">
                    <li>• <strong>College &amp; Job Seekers:</strong> Real Interview Questions from Top Companies</li>
                    <li>• <strong>School &amp; Debate:</strong> Debate Topics, Counter-Arguments &amp; Judging Prep</li>
                    <li>• <strong>Professors &amp; Leaders:</strong> Compare 5–6 Speeches to Pick Your Strongest Version</li>
                  </ul>
                </div>

                <ul className="space-y-2.5 text-xs text-foreground">
                  <li className="flex items-start gap-2">
                    <Check className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                    <span><strong>Unlimited</strong> Practice Runs, Smart Transcript Fixes &amp; AI Enhanced Answers</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                    <span><strong>Global Student &amp; Professors Communication League</strong> Leaderboard Access</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                    <span><strong>Consistency Reward:</strong> 12 sessions + 10% score improvement earns <strong>+30 Free Days</strong></span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                    <span><strong>Detailed Speech Insights:</strong> Focus Consistency, Word Variety &amp; Structure Flow</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                    <span><strong>Gold &amp; Silver Shareable Certificates</strong> (<code className="text-[10px]">/verify/:id</code>)</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Sparkles className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                    <span><strong>Coming Soon:</strong> <strong>Verified Alumni &amp; Company Job Referral Pool</strong> for top Gold/Silver performers</span>
                  </li>
                </ul>
              </div>

              <div className="space-y-2">
                <Link href="/practice" className="w-full">
                  <Button className="w-full text-xs font-bold h-10 gap-1.5 shadow-sm">
                    <Flame className="h-3.5 w-3.5" />
                    <span>Start 4-Week Pilot • ₹49/mo Afterwards</span>
                  </Button>
                </Link>
                <p className="text-[10px] text-center text-muted-foreground">
                  Cancel anytime • Simple UPI payment when upgrading after your 4-week pilot
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Tier 3: Campus & Institutional License */}
          <Card className="rounded-2xl border border-border/60 shadow-xs bg-card flex flex-col justify-between">
            <CardHeader className="pb-4 border-b border-border/30">
              <div className="flex items-center justify-between gap-2 mb-2">
                <Badge variant="outline" className="text-[10px] font-semibold border-border/70 text-muted-foreground">
                  Colleges • Schools • Faculty
                </Badge>
                <Badge variant="outline" className="text-[10px] font-semibold border-emerald-500/40 text-emerald-700 dark:text-emerald-300 bg-emerald-500/10">
                  4-Week Free Sandbox
                </Badge>
              </div>
              <CardTitle className="text-xl font-bold text-foreground">Campus &amp; Institution</CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Prepare batches for interviews, school debates, and inter-department faculty competitions.
              </CardDescription>
              <div className="pt-4 space-y-1">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl sm:text-3xl font-bold text-foreground">₹12K – ₹59K</span>
                  <span className="text-xs text-muted-foreground">/ semester</span>
                </div>
                <span className="text-[11px] text-muted-foreground block">
                  Schools &amp; Clubs from ₹12K (≤250 seats) • Universities ~₹25–₹45 per student
                </span>
              </div>
            </CardHeader>

            <CardContent className="p-6 space-y-6 flex-1 flex flex-col justify-between">
              <ul className="space-y-3 text-xs text-muted-foreground">
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span className="text-foreground font-semibold">4-Week Campus Pilot (₹0, up to 100 speakers in 1 batch)</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span><strong className="text-foreground">Host Faculty &amp; Student Leagues:</strong> Run campus-wide communication contests with objective scores</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span><strong className="text-foreground">Full Pro Features for Every Member:</strong> Company Question Banks, Speech Comparison &amp; Certificates</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span><strong className="text-foreground">Admin Command Portal:</strong> Department Skill Overview, Ready CSV Reports &amp; Leaderboard</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Works on regular lab computers &amp; phones — zero hardware upgrades needed</span>
                </li>
              </ul>

              <div className="space-y-2">
                <Link href="/contact" className="w-full">
                  <Button variant="outline" className="w-full text-xs font-semibold h-10 gap-1.5">
                    <Building2 className="h-3.5 w-3.5" />
                    <span>Book 4-Week Campus Pilot</span>
                  </Button>
                </Link>
                <Link href="/tpo" className="block text-center text-[11px] font-medium text-primary hover:underline">
                  Open Institutional Portal →
                </Link>
              </div>
            </CardContent>
          </Card>

        </div>

        {/* Upcoming & Category-First Roadmap Cards */}
        <div className="space-y-4">
          <div className="text-center space-y-1">
            <h2 className="text-lg sm:text-xl font-bold text-foreground">
              What Makes VaniDarpan Different — Current &amp; Upcoming Roadmap
            </h2>
            <p className="text-xs text-muted-foreground">
              Purpose-built tools for students, faculty, professionals, and hiring teams.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-2xl border border-amber-500/30 bg-amber-500/[0.04] space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-700 dark:text-amber-300">
                <Award className="h-4 w-4" />
                <span>Industry First • Pro / Campus</span>
              </div>
              <h3 className="text-sm font-bold text-foreground">Professors Speaking League</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                The first communication competition where faculty and trainers benchmark talks, compare delivery, and inspire student participation.
              </p>
            </div>
            <div className="p-5 rounded-2xl border border-indigo-500/30 bg-indigo-500/[0.04] space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                <Users className="h-4 w-4" />
                <span>Future Feature • Pro</span>
              </div>
              <h3 className="text-sm font-bold text-foreground">Verified Company Referral Pool</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Working professionals &amp; alumni unlock free Pro coaching by reviewing top Gold/Silver speakers and referring ready talent for jobs.
              </p>
            </div>
            <div className="p-5 rounded-2xl border border-border/60 bg-card space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-primary">
                <Briefcase className="h-4 w-4" />
                <span>Placement &amp; Career • Pro</span>
              </div>
              <h3 className="text-sm font-bold text-foreground">Top-Company Interview Vault</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Practice real HR, Behavioral &amp; Technical interview questions modeled after leading tech and consulting firms.
              </p>
            </div>
            <div className="p-5 rounded-2xl border border-border/60 bg-card space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-primary">
                <Layers className="h-4 w-4" />
                <span>Speech Lab • Upcoming Pro</span>
              </div>
              <h3 className="text-sm font-bold text-foreground">Compare 5–6 Speeches</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Practice or upload multiple versions of a speech and let AI rank which delivery works best for your target event.
              </p>
            </div>
          </div>
        </div>

        {/* Feature Comparison Matrix Table */}
        <div className="space-y-6 pt-2">
          <div className="text-center space-y-2">
            <h2 className="text-xl sm:text-2xl font-bold text-foreground">
              Compare Features Across Plans
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Clear, transparent access from our 4-Week Pilot through Pro and Campus tiers.
            </p>
          </div>

          <div className="border border-border/60 rounded-2xl overflow-hidden bg-card shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/40 border-b border-border/50 text-foreground font-semibold">
                  <tr>
                    <th className="p-4 w-1/3">Feature</th>
                    <th className="p-4 text-center">Starter Mirror (₹0)</th>
                    <th className="p-4 text-center bg-primary/5 text-primary">Pro Pass (₹49/mo)</th>
                    <th className="p-4 text-center">Campus &amp; Institution</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/30 text-muted-foreground">
                  <tr>
                    <td className="p-4 font-medium text-foreground">Weekly Practice Sessions</td>
                    <td className="p-4 text-center">5/wk in 4-Wk Pilot → 2/wk after</td>
                    <td className="p-4 text-center font-semibold text-foreground bg-primary/5">Unlimited</td>
                    <td className="p-4 text-center font-semibold text-foreground">Unlimited for Cohort</td>
                  </tr>
                  <tr>
                    <td className="p-4 font-medium text-foreground">Live Eye Contact, Posture, Speed &amp; Fillers</td>
                    <td className="p-4 text-center text-primary"><Check className="h-4 w-4 mx-auto" /></td>
                    <td className="p-4 text-center text-primary bg-primary/5"><Check className="h-4 w-4 mx-auto" /></td>
                    <td className="p-4 text-center text-primary"><Check className="h-4 w-4 mx-auto" /></td>
                  </tr>
                  <tr>
                    <td className="p-4 font-medium text-foreground">AI Enhanced Response &amp; Smart Transcript Fix</td>
                    <td className="p-4 text-center font-medium text-emerald-600 dark:text-emerald-400">Included in 4-Wk Pilot</td>
                    <td className="p-4 text-center font-semibold text-foreground bg-primary/5">Unlimited + Word Upgrades</td>
                    <td className="p-4 text-center text-primary"><Check className="h-4 w-4 mx-auto" /></td>
                  </tr>
                  <tr>
                    <td className="p-4 font-medium text-foreground">Progress Comparison (Start vs Latest)</td>
                    <td className="p-4 text-center font-medium text-emerald-600 dark:text-emerald-400">Included in 4-Wk Pilot</td>
                    <td className="p-4 text-center font-semibold text-foreground bg-primary/5">Full History + 6-Speech Lab</td>
                    <td className="p-4 text-center text-primary"><Check className="h-4 w-4 mx-auto" /></td>
                  </tr>
                  <tr>
                    <td className="p-4 font-medium text-foreground">Mastery Certificate (After 3+ Runs)</td>
                    <td className="p-4 text-center font-medium text-emerald-600 dark:text-emerald-400">Included in 4-Wk Pilot</td>
                    <td className="p-4 text-center font-semibold text-foreground bg-primary/5">Gold/Silver Seal + Verification Link</td>
                    <td className="p-4 text-center font-semibold text-foreground">Co-Branded Certificates</td>
                  </tr>
                  <tr>
                    <td className="p-4 font-medium text-foreground">Top-Company Interview Questions &amp; Debate Vault</td>
                    <td className="p-4 text-center text-muted-foreground/40">—</td>
                    <td className="p-4 text-center text-primary bg-primary/5"><Check className="h-4 w-4 mx-auto" /></td>
                    <td className="p-4 text-center text-primary"><Check className="h-4 w-4 mx-auto" /></td>
                  </tr>
                  <tr>
                    <td className="p-4 font-medium text-foreground">Global Student &amp; Professors League Leaderboard</td>
                    <td className="p-4 text-center text-muted-foreground/40">—</td>
                    <td className="p-4 text-center text-primary bg-primary/5"><Check className="h-4 w-4 mx-auto" /></td>
                    <td className="p-4 text-center font-semibold text-foreground">Custom Campus Competitions</td>
                  </tr>
                  <tr>
                    <td className="p-4 font-medium text-foreground">Alumni &amp; Company Referral Network <em>(Future)</em></td>
                    <td className="p-4 text-center text-muted-foreground/40">—</td>
                    <td className="p-4 text-center font-medium text-indigo-600 dark:text-indigo-400 bg-primary/5">Gold/Silver Eligible</td>
                    <td className="p-4 text-center font-medium text-indigo-600 dark:text-indigo-400">Priority Campus Pool</td>
                  </tr>
                  <tr>
                    <td className="p-4 font-medium text-foreground">Department Skill Overview &amp; CSV Reports</td>
                    <td className="p-4 text-center text-muted-foreground/40">—</td>
                    <td className="p-4 text-center text-muted-foreground/40">—</td>
                    <td className="p-4 text-center text-primary"><Check className="h-4 w-4 mx-auto" /></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Security, Privacy & Low-Cost Architecture Box */}
        <div className="p-6 rounded-2xl border border-border/60 bg-muted/20 space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
            <ShieldCheck className="h-4 w-4" />
            <span>Safe, Private &amp; Built for Sustainable Scale</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-muted-foreground leading-relaxed">
            <div className="p-4 rounded-xl bg-card border border-border/40 space-y-1.5">
              <span className="font-bold text-foreground block">Runs Directly in Browser</span>
              <p>Eye contact and posture checks run on your device without expensive video servers—keeping Pro affordable at ₹49/month.</p>
            </div>
            <div className="p-4 rounded-xl bg-card border border-border/40 space-y-1.5">
              <span className="font-bold text-foreground block">100% Video Privacy</span>
              <p>Camera video never leaves your device or gets saved online. Institutions stay completely compliant with student privacy standards.</p>
            </div>
            <div className="p-4 rounded-xl bg-card border border-border/40 space-y-1.5">
              <span className="font-bold text-foreground block">Protected Against Abuse</span>
              <p>Built with encrypted passwords, request rate limits, input checks, and firewall protection so accounts and sessions stay safe.</p>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
