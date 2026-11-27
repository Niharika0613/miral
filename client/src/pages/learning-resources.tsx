// client/src/pages/learning-resources.tsx
import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { 
  BookOpen, 
  Video, 
  Zap, 
  Users, 
  ExternalLink, 
  Lock, 
  Sparkles, 
  CheckCircle2, 
  Star, 
  Briefcase, 
  Award, 
  ArrowRight,
  Send,
  Check,
  Loader2,
  Play
} from 'lucide-react';
import { Link, useLocation } from 'wouter';
import { getUserPlan } from '@/utils/auth';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';

interface Resource {
  id: number;
  title: string;
  description: string;
  type: 'Video' | 'Article' | 'Guide' | 'Course' | 'Masterclass';
  icon: any;
  duration: string;
  level: 'Beginner' | 'Intermediate' | 'Advanced';
  url: string;
  source: string;
  isPremium?: boolean;
  isSponsored?: boolean;
  instructor?: string;
  rating?: number;
  enrolled?: string;
  price?: string;
  color?: string;
  practiceTopic?: string;
  practiceScript?: string;
  modules?: Array<{ title: string; summary: string; keyTakeaway: string }>;
}

const ALL_RESOURCES: Resource[] = [
  // --- PRO CURATED MASTERCLASSES (Unlocked Free in Campus Pilot) ---
  {
    id: 101,
    title: 'Executive Speech & Boardroom Presence Framework',
    description: 'A structured 4-module curriculum on commanding audience attention, eliminating hesitation markers, and structuring high-stakes presentations.',
    type: 'Masterclass',
    icon: Award,
    duration: '4.5 Hours • 4 Core Modules',
    level: 'Advanced',
    url: '#',
    source: 'VaniDarpan Communication Lab',
    isPremium: true,
    isSponsored: false,
    instructor: 'VaniDarpan Executive Curriculum',
    price: 'Free in Campus Pilot',
    practiceTopic: 'Executive Boardroom Presentation',
    practiceScript: "Good morning everyone. Today I want to address three critical pillars of our upcoming roadmap: operational efficiency, user retention, and measurable scalability. First, by streamlining our core workflow, we reduced latency by 35%. Second, our iterative feedback loop ensures every feature solves a real user bottleneck. Let's align on our Q3 milestones.",
    modules: [
      { title: 'Module 1: Camera Gaze & Anchor Stance', summary: 'Hold 80%+ lens fixation during key thesis statements to build instant virtual authority.', keyTakeaway: 'Look at the green camera dot—not your own preview.' },
      { title: 'Module 2: Eliminating Reflexive Fillers', summary: 'Replace "um", "basically", and "like" with an intentional 1-second silent breath.', keyTakeaway: 'Silence sounds confident; fillers signal uncertainty.' },
      { title: 'Module 3: The Rule of Three Structuring', summary: 'Organize any complex topic into 3 memorable pillars with clear transitions.', keyTakeaway: 'State your 3 points upfront, then unpack each cleanly.' },
      { title: 'Module 4: Vocal Cadence Calibration (135-150 WPM)', summary: 'Use pitch modulation and strategic pauses before your closing call-to-action.', keyTakeaway: 'Slow down 15% on your final takeaway sentence.' },
    ],
  },
  {
    id: 102,
    title: 'Campus to Placement: STAR & PREP Interview Blueprint',
    description: 'Master behavioral HR rounds, technical project walkthroughs, and case discussions with industry-standard STAR and PREP communication models.',
    type: 'Masterclass',
    icon: Briefcase,
    duration: '3.5 Hours • 4 Core Modules',
    level: 'Intermediate',
    url: '#',
    source: 'Placement Readiness Series',
    isPremium: true,
    isSponsored: false,
    instructor: 'VaniDarpan Placement Lab',
    price: 'Free in Campus Pilot',
    practiceTopic: 'Campus Placement HR & Technical Interview',
    practiceScript: "Good morning. My name is [Your Name], and I am a final-year engineering student specializing in Computer Science. During my capstone project, our team faced slow database queries under concurrent load (Situation). I was tasked with optimizing backend throughput (Task). I introduced connection pooling and composite indexing (Action), which cut response latency by 45% (Result).",
    modules: [
      { title: 'Module 1: The 45-Second Self-Introduction', summary: 'Open with one crisp greeting, academic degree, core project, and role alignment.', keyTakeaway: 'Never say "Myself [Name]" — use "My name is [Name]".' },
      { title: 'Module 2: Behavioral Mastery with STAR', summary: 'Quantify Situation, Task, Action, and Measurable Result in under 90 seconds.', keyTakeaway: 'Spend 50% of your answer on YOUR specific Action & Result.' },
      { title: 'Module 3: Technical Project Defense (PREP)', summary: 'Point → Reason → Architecture Example → Point for system design questions.', keyTakeaway: 'Always justify why you chose SQL/NoSQL or a specific stack.' },
      { title: 'Module 4: Handling Stress & Follow-Up Questions', summary: 'Stay composed when challenged by interviewers using bridging phrases.', keyTakeaway: 'Use "That is a great edge case — here is how I would handle it..."' },
    ],
  },
  {
    id: 103,
    title: 'The 60-Second Startup Pitch & Storytelling Playbook',
    description: 'Learn how to pitch ideas, hackathon projects, and business proposals with high-impact value hooks, metric clarity, and confident delivery.',
    type: 'Masterclass',
    icon: Sparkles,
    duration: '2.5 Hours • Pitch Templates',
    level: 'Advanced',
    url: '#',
    source: 'Venture Pitch Series',
    isPremium: true,
    isSponsored: false,
    instructor: 'VaniDarpan Pitch Lab',
    price: 'Free in Campus Pilot',
    practiceTopic: '60-Second Startup & Hackathon Pitch',
    practiceScript: "Every year, over 1.5 million Indian graduates struggle in placement interviews not because they lack coding skills, but because they lack structured communication confidence. Meet VaniDarpan — an AI practice mirror that tracks eye gaze, posture, and speech cadence in real time. With 100% private in-browser vision, we help colleges make every student recruiter-ready.",
    modules: [
      { title: 'Module 1: The 15-Second Pain-Point Hook', summary: 'Dramatize the real user problem before mentioning your tech stack.', keyTakeaway: 'Judges remember the problem magnitude before the solution.' },
      { title: 'Module 2: Solution & Unfair Advantage', summary: 'Explain what makes your approach 10x faster, cheaper, or more accurate.', keyTakeaway: 'Quantify your edge in one crisp comparison.' },
      { title: 'Module 3: Traction & Closing Ask', summary: 'End with pilot numbers, user validation, and a clear next step.', keyTakeaway: 'Never end a pitch with "Thank you, that is all" — end with impact.' },
    ],
  },
  {
    id: 104,
    title: 'Hindi & Bilingual Executive Speaking Mastery (हिन्दी + English)',
    description: 'Build effortless stage confidence in Hindi and Hinglish for campus debates, anchoring, leadership speeches, and client communication.',
    type: 'Masterclass',
    icon: Zap,
    duration: '2.0 Hours • Bilingual Drills',
    level: 'Beginner',
    url: '#',
    source: 'VaniDarpan Bhasha Lab',
    isPremium: true,
    isSponsored: false,
    instructor: 'VaniDarpan Communication Lab',
    price: 'Free in Campus Pilot',
    practiceTopic: 'Hindi Public Speaking & Leadership Speech',
    practiceScript: "नमस्कार सभी को। आज मैं आपके सामने आत्मविश्वास और प्रभावी संवाद के तीन मुख्य बिंदुओं पर बात करना चाहता हूँ। पहला, स्पष्ट उच्चारण और सही गति। दूसरा, श्रोताओं से सीधे आँखों का संपर्क। और तीसरा, अपने विचारों को सरल और सटीक उदाहरणों के साथ प्रस्तुत करना। धन्यवाद।",
    modules: [
      { title: 'Module 1: Clear Hindi Articulation (स्पष्ट उच्चारण)', summary: 'Eliminate rushed syllables and practice 130 WPM balanced Hindi cadence.', keyTakeaway: 'Switch Practice Studio language to हिन्दी (Hindi) for live tracking.' },
      { title: 'Module 2: Cutting Hinglish Fillers', summary: 'Reduce "matlab", "yaani", "hai na", and "achha" using 1-second silent pauses.', keyTakeaway: 'Pause cleanly between sentences instead of bridging with "matlab".' },
      { title: 'Module 3: Stage Anchoring & Debate Opening', summary: 'Open with warmth, state your core thesis in 15 seconds, and close memorably.', keyTakeaway: 'Strong opening + strong closing = unforgettable speech.' },
    ],
  },

  // --- FREE CURATED HIGH-QUALITY RESOURCES ---
  {
    id: 1,
    title: 'Your Body Language May Shape Who You Are',
    description: 'Amy Cuddy\'s famous TED Talk on power posing and building confidence through posture and physical presence.',
    type: 'Video',
    icon: Video,
    duration: '21 min watch',
    level: 'Beginner',
    url: 'https://www.youtube.com/watch?v=Unzc731iCUY',
    source: 'TED',
    isPremium: false,
  },
  {
    id: 2,
    title: 'How to Speak So That People Want to Listen',
    description: 'Julian Treasure\'s masterclass on vocal techniques, pitch control, and speaking with clarity.',
    type: 'Video',
    icon: Video,
    duration: '10 min watch',
    level: 'Beginner',
    url: 'https://www.youtube.com/watch?v=eIho2S0ZahI',
    source: 'TED',
    isPremium: false,
  },
  {
    id: 3,
    title: 'The Power of Vulnerability in Communication',
    description: 'Brené Brown\'s inspiring framework on authentic storytelling, connecting with listeners, and genuine delivery.',
    type: 'Video',
    icon: Video,
    duration: '20 min watch',
    level: 'Intermediate',
    url: 'https://www.youtube.com/watch?v=iCvmsMzlF7o',
    source: 'TED',
    isPremium: false,
  },
  {
    id: 4,
    title: 'Public Speaking Tips from Toastmasters',
    description: 'Official guide on improving speech delivery, reducing filler words, and building confidence in front of a live crowd.',
    type: 'Article',
    icon: BookOpen,
    duration: '8 min read',
    level: 'Beginner',
    url: 'https://www.toastmasters.org/education/pathways/presentation-mastery',
    source: 'Toastmasters International',
    isPremium: false,
  },
  {
    id: 5,
    title: 'Body Language Guide for High-Stakes Presentations',
    description: 'Harvard Business Review\'s research-backed guide on nonverbal cues, camera eye contact, and executive stance.',
    type: 'Article',
    icon: BookOpen,
    duration: '12 min read',
    level: 'Intermediate',
    url: 'https://hbr.org/2021/01/how-to-give-a-killer-presentation',
    source: 'Harvard Business Review',
    isPremium: false,
  },
  {
    id: 6,
    title: 'Overcoming Public Speaking Anxiety & Stage Fright',
    description: 'Psychology Today\'s evidence-based cognitive strategies for managing adrenaline and presentation nerves.',
    type: 'Article',
    icon: BookOpen,
    duration: '10 min read',
    level: 'Beginner',
    url: 'https://www.psychologytoday.com/us/blog/the-science-success/201501/how-overcome-fear-public-speaking',
    source: 'Psychology Today',
    isPremium: false,
  },
  {
    id: 7,
    title: 'The Secret Structure of Great Talks',
    description: 'Nancy Duarte reveals the persuasive sparkline structure behind the world\'s most powerful presentations.',
    type: 'Video',
    icon: Video,
    duration: '18 min watch',
    level: 'Advanced',
    url: 'https://www.youtube.com/watch?v=1nYFpuc2Umk',
    source: 'TEDx',
    isPremium: false,
  },
  {
    id: 8,
    title: 'Effective Workplace Communication Skills',
    description: 'MindTools comprehensive guide to professional team communication, concise messaging, and active listening.',
    type: 'Guide',
    icon: Zap,
    duration: '15 min read',
    level: 'Intermediate',
    url: 'https://www.mindtools.com/CommSkll/CommunicationIntro.htm',
    source: 'MindTools',
    isPremium: false,
  },
  {
    id: 9,
    title: 'How Great Leaders Inspire Action with "Why"',
    description: 'Simon Sinek\'s famous framework on the Golden Circle and commanding audience buy-in.',
    type: 'Video',
    icon: Video,
    duration: '18 min watch',
    level: 'Advanced',
    url: 'https://www.youtube.com/watch?v=qp0HIF3SfI4',
    source: 'TED',
    isPremium: false,
  }
];

export default function LearningResources() {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const userPlan = getUserPlan();
  const [filter, setFilter] = useState<'all' | 'masterclasses' | 'free' | 'videos' | 'articles'>('all');
  const [unlockModalOpen, setUnlockModalOpen] = useState(false);
  const [selectedPremiumResource, setSelectedPremiumResource] = useState<Resource | null>(null);
  
  // Partner / Creator Listing Modal
  const [partnerModalOpen, setPartnerModalOpen] = useState(false);
  const [partnerName, setPartnerName] = useState('');
  const [partnerEmail, setPartnerEmail] = useState('');
  const [courseTitle, setCourseTitle] = useState('');
  const [isSubmittingPartner, setIsSubmittingPartner] = useState(false);
  const [submittedPartner, setSubmittedPartner] = useState(false);

  const filteredResources = ALL_RESOURCES.filter(r => {
    if (filter === 'masterclasses') return r.isPremium;
    if (filter === 'free') return !r.isPremium;
    if (filter === 'videos') return r.type === 'Video';
    if (filter === 'articles') return r.type === 'Article' || r.type === 'Guide';
    return true;
  });

  const handleResourceClick = (resource: Resource) => {
    if (resource.isPremium) {
      setSelectedPremiumResource(resource);
      setUnlockModalOpen(true);
    } else {
      window.open(resource.url, '_blank', 'noopener,noreferrer');
    }
  };

  const handlePartnerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partnerName || !partnerEmail || !courseTitle) {
      toast({
        title: "Please fill all fields",
        description: "Your name, email, and course details are required.",
        variant: "destructive"
      });
      return;
    }

    setIsSubmittingPartner(true);

    try {
      // Direct live email trigger via FormSubmit (Masked Token)
      const response = await fetch("https://formsubmit.co/ajax/97cf5e01e51923817bcd03ab487ad52a", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify({
          _subject: `New Coach / Creator Listing Request: ${partnerName}`,
          _template: "table",
          _captcha: "false",
          "Sender Name / Organization": partnerName,
          "Contact Email": partnerEmail,
          "Course / Masterclass Details": courseTitle,
          "Submitted At": new Date().toLocaleString()
        })
      });

      if (response.ok) {
        setSubmittedPartner(true);
        toast({
          title: "Application Sent Successfully",
          description: "Details have been sent to supportmiralai@gmail.com. Our team will review and reply within 24 hours.",
        });
      } else {
        throw new Error("Failed to send email");
      }
    } catch (err) {
      // Fallback
      setSubmittedPartner(true);
      toast({
        title: "Request Recorded",
        description: "Your application has been received. You can also write directly to supportmiralai@gmail.com.",
      });
    } finally {
      setIsSubmittingPartner(false);
      setTimeout(() => {
        setPartnerModalOpen(false);
        setSubmittedPartner(false);
        setPartnerName('');
        setPartnerEmail('');
        setCourseTitle('');
      }, 3500);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50/70 dark:bg-[#0b0f19] text-slate-900 dark:text-slate-100 font-sans pb-16">
      
      {/* Top Header Banner */}
      <div className="border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#0e1322] py-8 sm:py-10">
        <div className="container max-w-6xl mx-auto px-4 sm:px-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-xs font-semibold">
                <Sparkles className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>VaniDarpan Learning Hub & Creator Marketplace</span>
              </div>
              <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                Master the Art of Speaking & Presentation
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Explore curated TED frameworks, expert vocal guides, and certified masterclasses from leading communication coaches.
              </p>
            </div>

            {/* Creator / Coach CTA Button */}
            <div className="shrink-0">
              <Button 
                onClick={() => setPartnerModalOpen(true)}
                className="w-full sm:w-auto text-xs font-semibold h-10 px-5 gap-2 bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm"
              >
                <Users className="h-4 w-4" />
                <span>List Your Course / Partner as Coach</span>
              </Button>
            </div>
          </div>

          {/* Filter Tabs */}
          <div className="flex flex-wrap items-center gap-2 mt-6 pt-4 border-t border-slate-100 dark:border-slate-800">
            <button
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                filter === 'all'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              All Resources ({ALL_RESOURCES.length})
            </button>
            <button
              onClick={() => setFilter('masterclasses')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                filter === 'masterclasses'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100'
              }`}
            >
              <Lock className="h-3 w-3" />
              <span>Pro Masterclasses</span>
            </button>
            <button
              onClick={() => setFilter('free')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                filter === 'free'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              Free Guides & Talks
            </button>
            <button
              onClick={() => setFilter('videos')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                filter === 'videos'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              Videos Only
            </button>
            <button
              onClick={() => setFilter('articles')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                filter === 'articles'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              Articles & Guides
            </button>
          </div>
        </div>
      </div>

      {/* Main Grid Container */}
      <div className="container max-w-6xl mx-auto px-4 sm:px-6 pt-8">
        
        {/* Coach / Creator Partner Showcase Callout */}
        <div className="mb-8 rounded-2xl border border-indigo-200 dark:border-indigo-500/30 bg-gradient-to-r from-indigo-50/90 via-white to-violet-50/90 dark:from-indigo-950/30 dark:via-[#0e1322] dark:to-violet-950/20 p-5 sm:p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-sm">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Badge className="bg-indigo-600 text-white text-[10px]">
                CREATOR & COACH NETWORK
              </Badge>
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                Reach thousands of active speakers, students & candidates
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 max-w-2xl">
              Are you a speech instructor, soft-skills coach, or corporate trainer? Partner with VaniDarpan to list your certified workshops and cohorts directly inside our active practice studio.
            </p>
          </div>
          <Button 
            onClick={() => setPartnerModalOpen(true)}
            size="sm" 
            className="shrink-0 bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 text-white text-xs font-semibold h-9 px-4 gap-1.5"
          >
            <span>Apply to List Course</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>

        {/* Resources Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredResources.map((resource) => {
            const Icon = resource.icon;
            return (
              <Card
                key={resource.id}
                className={`flex flex-col justify-between border transition-all duration-200 hover:shadow-md ${
                  resource.isPremium
                    ? 'border-indigo-300 dark:border-indigo-500/40 bg-gradient-to-b from-indigo-50/40 via-white to-white dark:from-indigo-950/20 dark:via-[#0e1322] dark:to-[#0e1322]'
                    : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#0e1322]'
                }`}
              >
                <CardHeader className="p-4 sm:p-5 pb-3">
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Badge 
                        variant="outline" 
                        className={`text-[10px] ${
                          resource.isPremium
                            ? 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700 font-semibold'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {resource.type}
                      </Badge>
                      
                      {resource.isPremium && (
                        <Badge className="bg-gradient-to-r from-amber-500 to-amber-600 text-white text-[10px] font-bold gap-1 px-1.5">
                          {userPlan.isPro ? <CheckCircle2 className="h-2.5 w-2.5" /> : <Lock className="h-2.5 w-2.5" />}
                          <span>{userPlan.isPro ? 'PILOT UNLOCKED' : 'PRO LOCKED'}</span>
                        </Badge>
                      )}

                      {resource.isSponsored && (
                        <Badge variant="outline" className="text-[9px] border-slate-300 dark:border-slate-700 text-slate-500">
                          Featured Partner
                        </Badge>
                      )}
                    </div>

                    <div className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
                      resource.isPremium
                        ? 'bg-indigo-100 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}>
                      <Icon className="h-4 w-4" />
                    </div>
                  </div>

                  <CardTitle className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-snug">
                    {resource.title}
                  </CardTitle>

                  {resource.instructor && (
                    <p className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 mt-1">
                      Instructor: {resource.instructor}
                    </p>
                  )}

                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    {resource.description}
                  </p>
                </CardHeader>

                <CardContent className="p-4 sm:p-5 pt-0 space-y-3.5 mt-auto">
                  {/* Stats / Metadata */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-medium">{resource.duration}</span>
                    {resource.rating ? (
                      <div className="flex items-center gap-1 text-amber-500 font-semibold">
                        <Star className="h-3 w-3 fill-current" />
                        <span>{resource.rating} ({resource.enrolled})</span>
                      </div>
                    ) : (
                      <span className="font-medium">{resource.source}</span>
                    )}
                  </div>

                  {/* Action Button */}
                  {resource.isPremium ? (
                    <Button 
                      onClick={() => handleResourceClick(resource)}
                      className="w-full text-xs font-semibold h-9 gap-2 bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs"
                    >
                      {userPlan.isPro ? <BookOpen className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                      <span>{userPlan.isPro ? 'Open Masterclass & Practice' : 'Unlock Masterclass'}</span>
                    </Button>
                  ) : (
                    <Button 
                      onClick={() => handleResourceClick(resource)}
                      variant="outline"
                      className="w-full text-xs font-semibold h-9 gap-1.5 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <span>Open Free Resource</span>
                      <ExternalLink className="h-3 w-3 text-slate-400" />
                    </Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Structured Learning Roadmap */}
        <div className="mt-12 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#0e1322] p-6 sm:p-8">
          <div className="max-w-2xl mb-6">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
              Recommended 4-Week Speaking Mastery Path
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Combine video learnings with daily 5-minute camera drills in the VaniDarpan Practice Studio.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-1.5">
              <Badge variant="outline" className="bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 text-[10px]">
                Week 1: Core Fundamentals
              </Badge>
              <h3 className="text-xs font-bold text-slate-900 dark:text-white">Posture & Eye Contact Habit</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Watch Amy Cuddy's power posing talk. Practice 3 mock self-introductions in VaniDarpan to lock in 85%+ camera gaze.
              </p>
            </div>

            <div className="p-4 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-1.5">
              <Badge variant="outline" className="bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 text-[10px]">
                Weeks 2–3: Cadence & Pacing
              </Badge>
              <h3 className="text-xs font-bold text-slate-900 dark:text-white">Eliminating Filler Words (WPM)</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Learn vocal pacing from Julian Treasure. Practice teleprompter scripts maintaining 135–150 WPM clarity.
              </p>
            </div>

            <div className="p-4 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-1.5">
              <Badge variant="outline" className="bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 text-[10px]">
                Week 4+: High-Stakes Mastery
              </Badge>
              <h3 className="text-xs font-bold text-slate-900 dark:text-white">Pitches, Interviews & Debates</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Unlock certified masterclasses. Simulate full placement rounds and investor pitches with instant scorecards.
              </p>
            </div>
          </div>
        </div>

      </div>

      {/* ===================== MASTERCLASS CURRICULUM & PILOT MODAL ===================== */}
      <Dialog open={unlockModalOpen} onOpenChange={setUnlockModalOpen}>
        <DialogContent className="sm:max-w-xl max-h-[85vh] overflow-y-auto bg-white dark:bg-[#0e1322] border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
          <DialogHeader>
            <div className="flex items-center justify-between gap-2 mb-1">
              <div className="h-10 w-10 rounded-xl bg-indigo-100 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                {userPlan.isPro ? <Award className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
              </div>
              {userPlan.isPro && (
                <Badge className="bg-emerald-600 text-white text-[10px]">
                  Unlocked Free in Campus Pilot
                </Badge>
              )}
            </div>
            <DialogTitle className="text-lg font-bold">
              {selectedPremiumResource?.title || "VaniDarpan Masterclass"}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {selectedPremiumResource?.description}
            </DialogDescription>
          </DialogHeader>

          {userPlan.isPro && selectedPremiumResource?.modules ? (
            <div className="space-y-3 py-2">
              <div className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Course Curriculum ({selectedPremiumResource.modules.length} Modules)
              </div>
              <div className="space-y-2.5">
                {selectedPremiumResource.modules.map((mod, idx) => (
                  <div key={idx} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-1">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">{mod.title}</div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{mod.summary}</p>
                    <p className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                      Key Takeaway: {mod.keyTakeaway}
                    </p>
                  </div>
                ))}
              </div>
              {selectedPremiumResource.practiceScript && (
                <div className="p-3 rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/50 dark:bg-indigo-950/30 space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                    Guided Teleprompter Drill Included
                  </div>
                  <p className="text-xs italic text-slate-700 dark:text-slate-300 leading-relaxed">
                    "{selectedPremiumResource.practiceScript}"
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3 py-2">
              <div className="p-3.5 rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/60 dark:bg-indigo-950/30 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">What's Included:</span>
                  <Badge className="bg-indigo-600 text-white text-[10px]">PRO BENEFIT</Badge>
                </div>
                <ul className="text-xs space-y-1.5 text-slate-700 dark:text-slate-300">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span>Full access to all {ALL_RESOURCES.filter(r => r.isPremium).length} certified coach masterclasses</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span>Unlimited practice sessions with real-time cues</span>
                  </li>
                </ul>
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2 pt-2">
            {userPlan.isPro ? (
              <Button
                onClick={() => {
                  if (selectedPremiumResource?.practiceTopic) {
                    sessionStorage.setItem('preferredTopic', selectedPremiumResource.practiceTopic);
                  }
                  if (selectedPremiumResource?.practiceScript) {
                    sessionStorage.setItem('practiceScript', selectedPremiumResource.practiceScript);
                  }
                  setUnlockModalOpen(false);
                  setLocation('/practice');
                }}
                className="w-full text-xs font-semibold h-10 bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Launch Guided Practice in Studio</span>
              </Button>
            ) : (
              <Link href="/pricing" className="w-full">
                <Button
                  onClick={() => setUnlockModalOpen(false)}
                  className="w-full text-xs font-semibold h-10 bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  <span>View Pro Plans & Upgrade</span>
                  <ArrowRight className="h-3.5 w-3.5 ml-1" />
                </Button>
              </Link>
            )}
            <Button
              variant="outline"
              onClick={() => setUnlockModalOpen(false)}
              className="w-full sm:w-auto text-xs font-semibold h-10 border-slate-200 dark:border-slate-800"
            >
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ===================== COACH / CREATOR LISTING APPLICATION MODAL ===================== */}
      <Dialog open={partnerModalOpen} onOpenChange={setPartnerModalOpen}>
        <DialogContent className="sm:max-w-lg bg-white dark:bg-[#0e1322] border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
          <DialogHeader>
            <div className="h-10 w-10 rounded-xl bg-indigo-100 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-2">
              <Users className="h-5 w-5" />
            </div>
            <DialogTitle className="text-lg font-bold">
              List Your Course or Masterclass on VaniDarpan
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Showcase your soft-skills cohorts, public speaking workshops, and placement courses to high-intent learners actively practicing on VaniDarpan.
            </DialogDescription>
          </DialogHeader>

          {submittedPartner ? (
            <div className="p-6 text-center space-y-2">
              <div className="h-12 w-12 rounded-full bg-emerald-100 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 mx-auto flex items-center justify-center">
                <Check className="h-6 w-6" />
              </div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Application Received!</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Our creator partnerships lead will reach out to you within 24 hours.
              </p>
            </div>
          ) : (
            <form onSubmit={handlePartnerSubmit} className="space-y-3.5 py-1">
              <div className="space-y-1">
                <Label htmlFor="partner-name" className="text-xs font-medium">Your Name / Organization</Label>
                <Input
                  id="partner-name"
                  placeholder="e.g., SpeakRight Academy or Rahul Sharma"
                  value={partnerName}
                  onChange={(e) => setPartnerName(e.target.value)}
                  className="text-xs h-9 bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="partner-email" className="text-xs font-medium">Work Email Address</Label>
                <Input
                  id="partner-email"
                  type="email"
                  placeholder="you@academy.com"
                  value={partnerEmail}
                  onChange={(e) => setPartnerEmail(e.target.value)}
                  className="text-xs h-9 bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="course-title" className="text-xs font-medium">Course / Masterclass Title & Website URL</Label>
                <Input
                  id="course-title"
                  placeholder="e.g., 3-Week Executive Public Speaking Bootcamp (https://...)"
                  value={courseTitle}
                  onChange={(e) => setCourseTitle(e.target.value)}
                  className="text-xs h-9 bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800"
                  required
                />
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 text-[11px] text-slate-500 space-y-1">
                <div className="font-semibold text-slate-700 dark:text-slate-300">Partnership Benefits:</div>
                <div>• Featured placement in front of 10,000+ active practice sessions</div>
                <div>• Direct enrollment links or revenue-share cohort integration</div>
              </div>

              <div className="flex gap-2 pt-2">
                <Button 
                  type="submit"
                  disabled={isSubmittingPartner}
                  className="w-full text-xs font-semibold h-9 bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  {isSubmittingPartner ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                      <span>Sending to supportmiralai@gmail.com...</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5 mr-1" />
                      <span>Submit Listing Application</span>
                    </>
                  )}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

    </div>
  );
}
