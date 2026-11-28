// client/src/utils/auth.ts
export type AccountTrackType = 'school' | 'college' | 'professional' | 'individual' | 'campus' | '';

export interface UserProfileMeta {
  id?: string;
  email?: string;
  name?: string;
  accountTrack?: AccountTrackType;
  college?: string;
  collegeContact?: string;
  branch?: string;
  rollNumber?: string;
  batchYear?: string;
  section?: string;
  phone?: string;
  targetRole?: string;
  skillLevel?: string;
  preferredLanguage?: 'en-IN' | 'hi-IN' | 'en-US' | string;
  profileComplete?: boolean;
  completionPercentage?: number;
}

export const setAuth = (userId: string, userName: string, plan: string = 'free', proUntil?: string) => {
  localStorage.setItem('userId', userId);
  localStorage.setItem('userName', userName);
  localStorage.setItem('userPlan', plan);
  if (proUntil) localStorage.setItem('proUntil', proUntil);
  sessionStorage.setItem('userId', userId);
  sessionStorage.setItem('userName', userName);
  sessionStorage.setItem('userPlan', plan);
  if (proUntil) sessionStorage.setItem('proUntil', proUntil);
};

export const logout = () => {
  localStorage.removeItem('userId');
  localStorage.removeItem('userName');
  localStorage.removeItem('userPlan');
  localStorage.removeItem('proUntil');
  sessionStorage.clear();
  window.location.href = '/login';
};

export const isLoggedIn = (): boolean => {
  return !!(localStorage.getItem('userId') || sessionStorage.getItem('userId'));
};

export const getCurrentUser = () => {
  const userId = localStorage.getItem('userId') || sessionStorage.getItem('userId');
  const userName = localStorage.getItem('userName') || sessionStorage.getItem('userName');
  
  if (!userId) return null;
  
  return {
    id: userId,
    name: userName || 'Speaker',
    plan: localStorage.getItem('userPlan') || 'free',
    proUntil: localStorage.getItem('proUntil') || '2028-12-31T23:59:59Z',
  };
};

export const getUserProfileMeta = (userId?: string | null): UserProfileMeta => {
  const uid = userId || localStorage.getItem('userId') || sessionStorage.getItem('userId');
  if (!uid) return {};
  try {
    const raw = localStorage.getItem(`vanidarpan_profile_${uid}`);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

export const setUserProfileMeta = (userId: string, meta: UserProfileMeta) => {
  if (!userId) return;
  try {
    localStorage.setItem(`vanidarpan_profile_${userId}`, JSON.stringify(meta));
    if (meta.name) {
      localStorage.setItem('userName', meta.name);
      sessionStorage.setItem('userName', meta.name);
    }
    if (meta.preferredLanguage === 'en-IN' || meta.preferredLanguage === 'hi-IN' || meta.preferredLanguage === 'en-US') {
      localStorage.setItem('vanidarpan_speech_lang', meta.preferredLanguage);
    }
  } catch {}
};

export const isProfileComplete = (userId?: string | null): boolean => {
  const meta = getUserProfileMeta(userId);
  if (typeof meta.profileComplete === 'boolean') return meta.profileComplete;
  if (!meta.accountTrack || !meta.targetRole) return false;
  if (meta.accountTrack === 'school' || meta.accountTrack === 'college' || meta.accountTrack === 'campus') {
    return Boolean(meta.college);
  }
  return true;
};

export const getUserPlan = () => {
  const storedPlan = localStorage.getItem('userPlan') || sessionStorage.getItem('userPlan') || 'free';
  const proUntil = localStorage.getItem('proUntil') || '2028-12-31T23:59:59Z';
  
  // Extended Campus Pilot Wave
  const pilotExpiry = new Date('2028-12-31T23:59:59Z');
  const isPilotActive = new Date() <= pilotExpiry;
  const isPro = storedPlan === 'pro' || isPilotActive;

  return {
    plan: isPro ? 'pro' : 'free',
    basePlan: storedPlan,
    proUntil,
    isPro,
    isPilotActive,
    badgeText: "Free in Pilot Wave • Extended Access",
    englishBadge: "Free in Pilot Wave • Extended Access",
  };
};

export const getDailyAnalysisUsage = () => {
  const userId = localStorage.getItem('userId') || sessionStorage.getItem('userId') || 'guest';
  const today = new Date().toISOString().slice(0, 10);
  const key = `vanidarpan_daily_transcript_analyses_${userId}_${today}`;
  
  let count = 0;
  try {
    count = parseInt(localStorage.getItem(key) || '0', 10);
    if (isNaN(count)) count = 0;
  } catch {
    count = 0;
  }

  const limit = 999;
  const remaining = 999;

  return {
    count,
    limit,
    remaining,
    isCapped: false,
    recordAnalysis: () => {
      const next = count + 1;
      try {
        localStorage.setItem(key, next.toString());
      } catch {}
      return next;
    }
  };
};
