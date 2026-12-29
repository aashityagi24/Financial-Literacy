import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import axios from 'axios';
import { API, getAssetUrl } from '@/App';
import { toast } from 'sonner';
import { TrendingUp, LogOut, ChevronRight, Shield, GraduationCap, Users, Handshake } from 'lucide-react';
import { useFirstVisitAnimation } from '@/hooks/useFirstVisitAnimation';
import NotificationCenter from '@/components/NotificationCenter';
import ClassmatesSection from '@/components/ClassmatesSection';
import DashboardFooter from '@/components/DashboardFooter';
import { ChildHomework } from '@/components/ChildHomework';
import { getDefaultAvatar } from '@/utils/avatars';
import { hasGarden, hasStocks, LENDING_ENABLED } from '@/config/features';

export default function Dashboard({ user, setUser }) {
  const navigate = useNavigate();
  const [wallet, setWallet] = useState(null);
  const [savingsGoals, setSavingsGoals] = useState([]);
  const [myJobs, setMyJobs] = useState({ family_jobs: [], payday_jobs: [] });
  const [loading, setLoading] = useState(true);
  const [hasCalendarAccess, setHasCalendarAccess] = useState(false);
  const [hasClassroom, setHasClassroom] = useState(true);
  const [nextLesson, setNextLesson] = useState(null);
  const [nextLessonLoading, setNextLessonLoading] = useState(true);
  const [activeQuestCount, setActiveQuestCount] = useState(0);
  const [gardenSummary, setGardenSummary] = useState({ planted: 0, thirsty: 0, total: 0 });
  const showAnimations = useFirstVisitAnimation('dashboard');
  
  const gradeNames = ['Starter', 'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6', 'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12'];
  const LESSON_TYPE_EMOJI = { worksheet: '📝', activity: '🎮', book: '📖', workbook: '📓', video: '🎬' };
  
  // Redirect non-child users to their respective dashboards
  useEffect(() => {
    if (user?.role === 'admin') {
      navigate('/admin', { replace: true });
    } else if (user?.role === 'teacher') {
      navigate('/teacher-dashboard', { replace: true });
    } else if (user?.role === 'parent') {
      navigate('/parent-dashboard', { replace: true });
    }
  }, [user, navigate]);
  
  useEffect(() => {
    // Don't fetch data if user is not a child (will be redirected)
    if (user?.role && user.role !== 'child') return;
    fetchDashboardData();
    refreshStreak();
    fetchNextLesson();
    if (hasGarden(user?.grade ?? 3)) {
      fetchGardenSummary();
    }
  }, [user]);

  // Streak now advances on a real lesson completion, not on login — this just
  // pulls the current streak_count fresh each time the dashboard is opened,
  // so it reflects any lessons finished on the learning page moments ago.
  const refreshStreak = async () => {
    try {
      const response = await axios.get(`${API}/auth/me`);
      setUser((prev) => {
        if (!prev || prev.streak_count === response.data.streak_count) return prev;
        return { ...prev, streak_count: response.data.streak_count };
      });
    } catch (error) {
      console.error('Failed to refresh streak:', error);
    }
  };
  
  const fetchGardenSummary = async () => {
    try {
      const res = await axios.get(`${API}/garden/farm`);
      const plots = res.data?.plots || [];
      setGardenSummary({
        planted: plots.filter((p) => p.plant_id).length,
        thirsty: plots.filter((p) => ['water_needed', 'wilting'].includes(p.status)).length,
        total: plots.length,
      });
    } catch (error) {
      console.error('Failed to fetch garden summary:', error);
    }
  };
  
  const fetchNextLesson = async () => {
    try {
      const response = await axios.get(`${API}/content/next-lesson`);
      setNextLesson(response.data);
    } catch (error) {
      console.error('Failed to fetch next lesson:', error);
    } finally {
      setNextLessonLoading(false);
    }
  };
  
  const fetchDashboardData = async () => {
    try {
      const [walletRes, questsRes, goalsRes, jobsRes, calendarAccessRes] = await Promise.all([
        axios.get(`${API}/wallet`).catch(e => { if (e.response?.status !== 401) return { data: null }; throw e; }),
        axios.get(`${API}/child/quests-new`).catch(e => { if (e.response?.status !== 401) return { data: [] }; throw e; }),
        axios.get(`${API}/child/savings-goals`).catch(() => ({ data: [] })),
        axios.get(`${API}/child/jobs`).catch(() => ({ data: { family_jobs: [], payday_jobs: [] } })),
        axios.get(`${API}/live-classes/access`).catch(() => ({ data: { has_access: false } }))
      ]);
      
      setWallet(walletRes.data);
      setHasCalendarAccess(!!calendarAccessRes.data?.has_access);
      // Filter out completed AND expired quests - check status, user_status, is_completed, has_earned, and is_expired
      const activeQuests = (questsRes.data || []).filter(q => 
        q.status !== 'approved' && 
        q.status !== 'completed' &&
        q.user_status !== 'completed' && 
        q.user_status !== 'expired' &&
        !q.is_completed && 
        !q.has_earned &&
        !q.is_expired
      );
      setActiveQuestCount(activeQuests.length);
      
      // Set active savings goals (up to 2 for dashboard display)
      const activeGoals = (goalsRes.data || []).filter(g => !g.completed);
      setSavingsGoals(activeGoals);
      setMyJobs(jobsRes.data);
    } catch (error) {
      console.error('Failed to fetch dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };
  
  const handleLogout = async () => {
    try {
      await axios.post(`${API}/auth/logout`);
      navigate('/');
    } catch (error) {
      console.error('Logout failed:', error);
      navigate('/');
    }
  };
  
  // Dynamic nav items based on grade
  const grade = user?.grade ?? 3;
  const getInvestmentItem = () => {
    if (hasGarden(grade)) return { icon: TrendingUp, label: 'My Garden', path: '/garden', color: '#228B22', emoji: '🌻' };
    if (hasStocks(grade)) return { icon: TrendingUp, label: 'Stocks', path: '/stock-market', color: '#10B981', emoji: '📈' };
    return null; // No investments for Kindergarten
  };
  
  const investmentItem = getInvestmentItem();

  // Simplified nav cards for the learning-first layout, all grades (each card is a
  // single-purpose entry point with a short, REAL subtitle reflecting live data —
  // replaces the old icon-tile grid).
  const myWalletBalance = wallet?.accounts?.find((a) => a.account_type === 'my_wallet')?.balance || 0;
  const myXpBalance = wallet?.accounts?.find((a) => a.account_type === 'spending')?.balance || 0;
  const investingBalance = wallet?.accounts?.find((a) => a.account_type === 'investing')?.balance || 0;
  
  const getInvestmentSubtitle = () => {
    if (!investmentItem) return '';
    if (investmentItem.label === 'My Garden') {
      if (gardenSummary.planted === 0) return 'Plant your first seed';
      if (gardenSummary.thirsty > 0) return `${gardenSummary.thirsty} plant${gardenSummary.thirsty > 1 ? 's' : ''} thirsty`;
      return 'All plants happy';
    }
    return investingBalance > 0 ? `${investingBalance.toFixed(0)} XP to invest` : 'Watch it grow';
  };
  
  // Picks a real, fitting emoji for a paid job based on its activity name
  // (e.g. "Walk the dog" -> 🐕) instead of a generic placeholder icon.
  const getJobEmoji = (activity) => {
    const a = (activity || '').toLowerCase();
    if (a.includes('dog') || a.includes('pet') || a.includes('cat') || a.includes('walk')) return '🐕';
    if (a.includes('plant') || a.includes('water') || a.includes('garden')) return '🌱';
    if (a.includes('table') || a.includes('dish') || a.includes('plate') || a.includes('kitchen')) return '🍽️';
    if (a.includes('clean') || a.includes('tidy') || a.includes('vacuum') || a.includes('room')) return '🧹';
    if (a.includes('car') || a.includes('wash')) return '🚗';
    if (a.includes('trash') || a.includes('garbage') || a.includes('bin')) return '🗑️';
    if (a.includes('laundry') || a.includes('cloth') || a.includes('fold')) return '👕';
    if (a.includes('book') || a.includes('read')) return '📚';
    if (a.includes('bed') || a.includes('make')) return '🛏️';
    return '💰';
  };
  
  // Matches the frequency options offered on MyJobsPage.jsx so the label shown
  // here ("Once a week", "Three times a week", ...) is identical everywhere.
  const JOB_FREQUENCIES = {
    daily: 'Every day',
    twice_week: 'Twice a week',
    three_week: 'Three times a week',
    weekly: 'Once a week',
    as_needed: 'As needed',
  };
  const getJobFreqLabel = (val) => JOB_FREQUENCIES[val] || val;
  
  const dashboardNavItems = [
    { emoji: '👛', label: 'My Money', path: '/wallet', color: '#D6336C', subtitle: `₹${myWalletBalance.toFixed(0)} to spend` },
    investmentItem ? { emoji: investmentItem.label === 'My Garden' ? '🌱' : '📈', label: investmentItem.label, path: investmentItem.path, color: '#5B2C82', subtitle: getInvestmentSubtitle() } : null,
    { emoji: '🎯', label: 'Quests', path: '/quests', color: '#2FBFA6', subtitle: activeQuestCount > 0 ? `${activeQuestCount} quest${activeQuestCount > 1 ? 's' : ''} left` : 'Find your next quest' },
    { emoji: '💬', label: 'Money Words', path: '/glossary', color: '#F5A623', subtitle: 'Word of the day' },
  ].filter(Boolean);
  
  if (loading) {
    return (
      <div className="min-h-screen bg-[#E0FBFC] flex items-center justify-center">
        <div className="w-16 h-16 border-4 border-[#1D3557] border-t-[#FFD23F] rounded-full animate-spin"></div>
      </div>
    );
  }
  
  // Non-child users should not see this dashboard - show loading while redirecting
  if (user?.role && user.role !== 'child') {
    return (
      <div className="min-h-screen bg-[#E0FBFC] flex items-center justify-center">
        <div className="w-16 h-16 border-4 border-[#1D3557] border-t-[#FFD23F] rounded-full animate-spin"></div>
      </div>
    );
  }
  
  return (
    <div className={`min-h-screen bg-[#ECE6F7]`} data-testid="dashboard">
      {/* Header */}
      <header className="bg-white border-b-3 border-[#1D3557]">
        <div className="container mx-auto px-4 py-1">
          <div className="flex items-center justify-between">
            <Link to="/dashboard" className="flex items-center min-w-0">
              <img 
                src="https://customer-assets.emergentagent.com/job_6e7204b4-e7e4-42b3-b74e-111b68302b75/artifacts/ul81dgc9_Friendly%20%27Money%20Matter%27%20Logo%20Design%20%281%29.png"
                alt="CoinQuest"
                className="h-36 w-auto object-contain -my-6"
              />
            </Link>
            
            <div className="flex items-center gap-1.5 sm:gap-4 flex-shrink-0">
              {/* Admin link */}
              {user?.role === 'admin' && (
                <Link 
                  to="/admin" 
                  className="p-2 rounded-xl border-2 border-[#1D3557] bg-[#1D3557] hover:bg-[#3D5A80] transition-colors"
                  title="Admin Dashboard"
                  data-testid="admin-dashboard-link"
                >
                  <Shield className="w-5 h-5 text-white" />
                </Link>
              )}
              
              {/* Teacher dashboard link */}
              {user?.role === 'teacher' && (
                <Link 
                  to="/teacher-dashboard" 
                  className="p-2 rounded-xl border-2 border-[#1D3557] bg-[#EE6C4D] hover:bg-[#FF8A6C] transition-colors"
                  title="Teacher Dashboard"
                  data-testid="teacher-dashboard-link"
                >
                  <GraduationCap className="w-5 h-5 text-white" />
                </Link>
              )}
              
              {/* Parent dashboard link */}
              {user?.role === 'parent' && (
                <Link 
                  to="/parent-dashboard" 
                  className="p-2 rounded-xl border-2 border-[#1D3557] bg-[#06D6A0] hover:bg-[#42E8B3] transition-colors"
                  title="Parent Dashboard"
                  data-testid="parent-dashboard-link"
                >
                  <Users className="w-5 h-5 text-white" />
                </Link>
              )}
              
              {/* XP + streak chips */}
              <div className="flex items-center gap-1 sm:gap-2 bg-white shadow-sm px-2 sm:px-4 py-2 rounded-full whitespace-nowrap text-sm sm:text-base" data-testid="header-xp-chip">
                <span className="sm:text-lg">⭐</span>
                <span className="font-bold text-[#1A1A1A]">{myXpBalance.toFixed(0)} XP</span>
              </div>
              <div className="flex items-center gap-1 sm:gap-2 bg-white shadow-sm px-2 sm:px-4 py-2 rounded-full whitespace-nowrap text-sm sm:text-base" data-testid="header-streak-chip">
                <span className="sm:text-lg">🔥</span>
                <span className="font-bold text-[#1A1A1A]">{user?.streak_count || 0} days</span>
              </div>
              
              {/* Total balance - removed, shown on dashboard */}
              
              {/* Notifications */}
              <NotificationCenter 
                onGiftRequestAction={async (requestId, action) => {
                  try {
                    await axios.post(`${API}/child/gift-requests/${requestId}/respond`, { action });
                    toast.success(action === 'accept' ? 'Gift sent!' : 'Request declined');
                    fetchDashboardData();
                  } catch (error) {
                    toast.error(error.response?.data?.detail || 'Failed to respond');
                  }
                }}
              />
              
              {/* Profile */}
              <Link to="/profile" className="flex items-center gap-2 hover:opacity-80">
                <img 
                  src={user?.picture || getDefaultAvatar(user?.role, user?.name)} 
                  alt={user?.name} 
                  className="w-10 h-10 rounded-full border-2 border-[#1D3557] object-cover flex-shrink-0"
                />
              </Link>
              
              <button
                data-testid="logout-btn"
                onClick={handleLogout}
                className="p-2 rounded-xl border-2 border-[#1D3557] hover:bg-[#EE6C4D]/20 transition-colors"
              >
                <LogOut className="w-5 h-5 text-[#1D3557]" />
              </button>
            </div>
          </div>
        </div>
      </header>
      
      {/* Main Content */}
      <main className="container mx-auto px-4 py-6">
        {/* Welcome Section */}
        <div className={`mb-6 ${showAnimations ? 'animate-bounce-in' : ''}`}>
          <h1 className={`text-3xl md:text-4xl font-bold mb-1 text-[#1A1A1A]`} style={{ fontFamily: 'Fredoka' }}>
            Hey, {user?.name?.split(' ')[0]}! 👋
          </h1>
          <p className={`text-lg text-[#6B6459]`}>
            {user?.grade !== null && user?.grade !== undefined ? gradeNames[user.grade] : 'Grade not set'} • ready to learn about money?
          </p>
        </div>
        
        {/* Learning-first hero: next lesson + daily goal */}
          <div className={`grid grid-cols-1 md:grid-cols-3 gap-4 mb-6 ${showAnimations ? 'animate-bounce-in' : ''}`}>
            {/* Next Lesson Hero */}
            <div
              className="md:col-span-2 rounded-3xl p-6 bg-[#5B2C82] relative overflow-hidden flex items-center shadow-sm"
              data-testid="next-lesson-hero"
            >
              <div className="absolute -right-10 -top-10 w-48 h-48 rounded-full bg-white/5 pointer-events-none" />
              {nextLessonLoading ? (
                <div className="w-full h-24 flex items-center justify-center">
                  <div className="w-10 h-10 border-4 border-white/60 border-t-transparent rounded-full animate-spin" />
                </div>
              ) : nextLesson?.content_id ? (
                <div className="flex items-center gap-6 w-full relative z-10">
                  {nextLesson.thumbnail ? (
                    <img
                      src={getAssetUrl(nextLesson.thumbnail)}
                      alt=""
                      className="w-24 h-24 rounded-2xl bg-[#E4DBF5] object-contain flex-shrink-0"
                    />
                  ) : (
                    <div className="w-24 h-24 rounded-2xl bg-[#E4DBF5] flex items-center justify-center flex-shrink-0">
                      <span className="text-4xl">{LESSON_TYPE_EMOJI[nextLesson.content_type] || '📚'}</span>
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <span className="block text-white/70 text-xs font-bold uppercase tracking-widest mb-1">
                      {nextLesson.is_new_user ? 'Your First Lesson' : "Today's Lesson"}
                    </span>
                    <h2 className="text-3xl font-bold text-white truncate mb-1" style={{ fontFamily: 'Fredoka' }} data-testid="next-lesson-title">
                      {nextLesson.title}
                    </h2>
                    <p className="text-sm text-white/70 mb-4">Earn {nextLesson.reward_coins} XP</p>
                    <Link
                      to={`/learn/topic/${nextLesson.subtopic_id}?highlight=${nextLesson.content_id}`}
                      data-testid="start-next-lesson-btn"
                      className="inline-flex items-center gap-2 bg-gradient-to-r from-[#8CF0C7] to-[#4FD9A0] text-[#0F3D2E] font-bold px-6 py-2.5 rounded-xl hover:brightness-105 transition-all animate-cta-pulse"
                    >
                      {nextLesson.is_new_user ? 'Start Learning' : 'Continue Learning'}
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-6 w-full relative z-10">
                  <div className="w-24 h-24 rounded-2xl bg-[#E4DBF5] flex items-center justify-center flex-shrink-0 text-4xl">
                    🎉
                  </div>
                  <div>
                    <h2 className="text-2xl font-bold text-white mb-1" style={{ fontFamily: 'Fredoka' }} data-testid="next-lesson-title">
                      {nextLesson?.has_lessons === false ? 'Lessons coming soon!' : "You've completed everything!"}
                    </h2>
                    <p className="text-sm text-white/70 mb-4">{nextLesson?.has_lessons === false ? "We're getting your lessons ready. Try a quest while you wait!" : 'New lessons coming soon — great job learning!'}</p>
                    <Link
                      to="/learn"
                      data-testid="start-next-lesson-btn"
                      className="inline-flex items-center gap-2 bg-gradient-to-r from-[#8CF0C7] to-[#4FD9A0] text-[#0F3D2E] font-bold px-6 py-2.5 rounded-xl hover:brightness-105 transition-all"
                    >
                      Browse Learn
                    </Link>
                  </div>
                </div>
              )}
            </div>
            
            {/* Today's Goal Ring */}
            <div className="rounded-3xl p-5 bg-white shadow-sm flex items-center gap-4" data-testid="today-goal-card">
              {(() => {
                const completed = nextLesson?.completed_today || 0;
                const goal = nextLesson?.daily_goal || 3;
                const pct = Math.min(completed / goal, 1);
                const radius = 40;
                const circumference = 2 * Math.PI * radius;
                const offset = circumference * (1 - pct);
                return (
                  <svg width="88" height="88" viewBox="0 0 100 100" className="flex-shrink-0" data-testid="today-goal-ring">
                    <circle cx="50" cy="50" r={radius} fill="none" stroke="#E4DBF5" strokeWidth="10" />
                    <circle
                      cx="50" cy="50" r={radius} fill="none" stroke="#5B2C82" strokeWidth="10"
                      strokeDasharray={circumference} strokeDashoffset={offset} strokeLinecap="round"
                      transform="rotate(-90 50 50)"
                      style={{ transition: 'stroke-dashoffset 0.6s ease' }}
                    />
                    <text x="50" y="47" textAnchor="middle" fontSize="24" fontWeight="bold" fill="#1A1A1A">{completed}</text>
                    <text x="50" y="66" textAnchor="middle" fontSize="11" fill="#8A8378">of {goal}</text>
                  </svg>
                );
              })()}
              <div className="min-w-0">
                <h3 className="font-bold text-[#1A1A1A] text-lg" style={{ fontFamily: 'Fredoka' }}>Today's goal</h3>
                <p className="text-sm text-[#8A8378] mb-2" data-testid="today-goal-label">
                  {(nextLesson?.completed_today || 0) >= (nextLesson?.daily_goal || 3)
                    ? '3 lessons and today is done'
                    : `${(nextLesson?.daily_goal || 3) - (nextLesson?.completed_today || 0)} lesson${((nextLesson?.daily_goal || 3) - (nextLesson?.completed_today || 0)) > 1 ? 's' : ''} to go`}
                </p>
                <div className="flex gap-1.5">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className={`w-4 h-4 rounded-md ${i < (nextLesson?.completed_today || 0) ? 'bg-[#5B2C82]' : 'bg-[#E4DBF5]'}`} />
                  ))}
                </div>
              </div>
            </div>
          </div>
        
        {/* Simplified nav cards + savings/jobs - matches the reference
            layout exactly: 4 nav cards, then exactly 2 detail cards. No extra rows. */}
          <>
            <ChildHomework variant="banner" />
            {hasCalendarAccess && (
              <Link
                to="/calendar"
                data-testid="live-classes-link"
                className="bg-white rounded-2xl shadow-sm p-4 mb-4 flex items-center gap-3 hover:shadow-md transition-shadow"
              >
                <span className="text-2xl">📅</span>
                <span className="font-bold text-[#1A1A1A] flex-1" style={{ fontFamily: 'Fredoka' }}>My live classes</span>
                <ChevronRight className="w-5 h-5 text-[#8A8378]" />
              </Link>
            )}
            
            <div className={`grid grid-cols-2 md:grid-cols-4 gap-4 mb-4 ${showAnimations ? 'animate-bounce-in' : ''}`}>
              {dashboardNavItems.map((item, index) => (
                <Link
                  key={item.path}
                  to={item.path}
                  data-testid={`nav-${item.label.toLowerCase().replace(/\s+/g, '-')}`}
                  className="bg-white rounded-2xl overflow-hidden shadow-sm hover:-translate-y-0.5 transition-transform"
                  style={showAnimations ? { animationDelay: `${index * 0.05}s` } : {}}
                >
                  <div className="h-1.5" style={{ backgroundColor: item.color }} />
                  <div className="p-4">
                    <span className="text-2xl block mb-2">{item.emoji}</span>
                    <p className="font-bold text-[#1A1A1A]" style={{ fontFamily: 'Fredoka' }}>{item.label}</p>
                    <p className="text-sm text-[#8A8378] mt-0.5 truncate">{item.subtitle}</p>
                  </div>
                </Link>
              ))}
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start mb-28">
              {/* Savings — simplified */}
              {savingsGoals.length === 0 ? (
                <div className="bg-white rounded-2xl shadow-sm p-5 flex items-center justify-between gap-4" data-testid="dashboard-savings-goal">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-14 h-14 rounded-xl bg-[#E4DBF5] flex items-center justify-center flex-shrink-0 text-2xl">
                      🎯
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-bold text-[#1A1A1A]" style={{ fontFamily: 'Fredoka' }}>What are you saving for?</h3>
                      <p className="text-sm text-[#8A8378] truncate">Pick something you want to buy and start saving.</p>
                    </div>
                  </div>
                  <Link to="/savings-goals" className="flex-shrink-0 border-2 border-[#1A1A1A] rounded-xl px-4 py-2 font-bold text-[#1A1A1A] hover:bg-[#1A1A1A] hover:text-white transition-colors">
                    Add a goal
                  </Link>
                </div>
              ) : (
                <Link to="/savings-goals" className="bg-white rounded-2xl shadow-sm p-5 flex flex-col gap-3 hover:shadow-md transition-shadow" data-testid="dashboard-savings-goal">
                  {(() => {
                    const goal = savingsGoals[0];
                    const gp = Math.min(((goal.current_amount || 0) / goal.target_amount) * 100, 100);
                    return (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-bold text-[#1A1A1A] truncate" style={{ fontFamily: 'Fredoka' }}>
                            Saving for {goal.title}
                          </h3>
                          <span className="text-sm text-[#8A8378] flex-shrink-0">Goal 1 of {savingsGoals.length}</span>
                        </div>
                        <div className="h-3 rounded-full bg-[#E4DBF5] overflow-hidden">
                          <div className="h-full rounded-full bg-[#5B2C82]" style={{ width: `${Math.max(gp, 4)}%` }} />
                        </div>
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-[#5B2C82] font-bold">₹{goal.current_amount?.toFixed(0) || 0} saved</span>
                          <span className="text-[#8A8378]">₹{(goal.target_amount - (goal.current_amount || 0)).toFixed(0)} to go</span>
                        </div>
                        <span className="text-sm font-bold text-[#5B2C82]">See all my goals →</span>
                      </>
                    );
                  })()}
                </Link>
              )}
              
              {/* Classroom leaderboard when the child is in a class, otherwise My Jobs */}
              {hasClassroom ? (
                <div className="bg-white rounded-2xl shadow-sm p-5">
                  <ClassmatesSection
                    giftingBalance={wallet?.accounts?.find((a) => a.account_type === 'gifting')?.balance || 0}
                    compact={true}
                    variant="leaderboard"
                    wallet={wallet}
                    grade={grade}
                    currentUserName={user?.name?.split(' ')[0]}
                    currentUserXp={wallet?.accounts?.find((a) => a.account_type === 'spending')?.balance || 0}
                    onRefresh={fetchDashboardData}
                    onClassroomStatusChange={setHasClassroom}
                  />
                </div>
              ) : myJobs.payday_jobs.length === 0 ? (
                <div className="bg-white rounded-2xl shadow-sm p-5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-14 h-14 rounded-xl bg-[#E4DBF5] flex items-center justify-center flex-shrink-0 text-2xl">
                      💼
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-bold text-[#1A1A1A]" style={{ fontFamily: 'Fredoka' }}>My jobs</h3>
                      <p className="text-sm text-[#8A8378] truncate">Jobs are things you do to earn money. Add your first one.</p>
                    </div>
                  </div>
                  <Link to="/my-jobs" className="flex-shrink-0 border-2 border-[#1A1A1A] rounded-xl px-4 py-2 font-bold text-[#1A1A1A] hover:bg-[#1A1A1A] hover:text-white transition-colors">
                    Add a job
                  </Link>
                </div>
              ) : (
                <div className="bg-white rounded-2xl shadow-sm p-5 flex flex-col gap-2.5">
                  <h3 className="font-bold text-[#1A1A1A]" style={{ fontFamily: 'Fredoka' }}>My jobs</h3>
                  {myJobs.payday_jobs.slice(0, 3).map((job) => (
                    <div key={job.job_id} className="flex items-center gap-2.5">
                      <span className="text-lg flex-shrink-0">{getJobEmoji(job.activity)}</span>
                      <span className="text-sm text-[#1A1A1A] font-medium truncate flex-1 min-w-0">{job.activity}</span>
                      <span className="text-xs text-[#8A8378] flex-shrink-0 whitespace-nowrap">
                        {job.payment_amount > 0
                          ? `₹${job.payment_amount} for ${getJobFreqLabel(job.frequency).toLowerCase()}`
                          : getJobFreqLabel(job.frequency)}
                      </span>
                    </div>
                  ))}
                  <Link
                    to="/my-jobs"
                    className="self-start mt-1 border-2 border-[#1A1A1A] rounded-xl px-4 py-2 font-bold text-[#1A1A1A] hover:bg-[#1A1A1A] hover:text-white transition-colors text-sm"
                  >
                    See all my jobs
                  </Link>
                </div>
              )}
            </div>
          </>
        
        {/* Lending Banner - only for grades 4-5 */}
        {LENDING_ENABLED && grade >= 4 && (
          <div className={`mt-8 ${showAnimations ? 'animate-bounce-in stagger-5' : ''}`}>
            <Link 
              to="/lending"
              className="block p-6 bg-gradient-to-r from-amber-500 to-orange-500 rounded-3xl border-3 border-[#1D3557] shadow-[4px_4px_0px_0px_#1D3557] hover:scale-[1.02] transition-transform"
            >
              <div className="flex items-center gap-6">
                <div className="w-16 h-16 bg-white rounded-2xl border-3 border-[#1D3557] flex items-center justify-center">
                  <Handshake className="w-8 h-8 text-amber-600" />
                </div>
                <div className="flex-1">
                  <h3 className="text-xl font-bold text-white mb-1" style={{ fontFamily: 'Fredoka' }}>
                    Lending Center 🤝
                  </h3>
                  <p className="text-amber-100">Borrow & lend money to learn about loans and credit!</p>
                </div>
                <ChevronRight className="w-8 h-8 text-white" />
              </div>
            </Link>
          </div>
        )}
      </main>
      <DashboardFooter />
    </div>
  );
}
