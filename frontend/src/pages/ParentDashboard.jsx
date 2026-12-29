import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { API } from '@/App';
import { toast } from 'sonner';
import { 
  Users, ChevronLeft, Plus, Gift, Target, Wallet, 
  Check, Clock, X, ChevronRight, Eye, Calendar, Trash2,
  School, Megaphone, Store, LogOut, User, TrendingUp, TrendingDown,
  Sprout, LineChart, BookOpen, Award, CheckCircle, XCircle, History,
  Filter, ArrowLeft, ArrowRight, HandCoins, AlertTriangle, RefreshCw,
  Briefcase, Heart, DollarSign, CreditCard, Banknote, IndianRupee, MousePointerClick
} from 'lucide-react';
import { ChildSeatOffer, useChildSeats } from '@/components/ChildSeats';
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { STORE_ENABLED } from '@/config/features';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import NotificationCenter from '@/components/NotificationCenter';
import DashboardFooter from '@/components/DashboardFooter';
import { getDefaultAvatar } from '@/utils/avatars';
import { JobGuideDialog } from '@/components/JobGuideDialog';
import { MoneyBreakdownChart } from '@/components/MoneyBreakdownChart';
// MoneyMastersPurchase import intentionally removed — its dashboard banner is
// commented out below while the module is paused; restore both together.

const gradeLabels = ['Starter', 'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6', 'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12'];

// Friendly label for a pending "My Wallet" transaction so parents can trace what they owe.
const PENDING_TYPE_LABELS = {
  chore_reward: 'Chore reward',
  chore: 'Chore reward',
  quest_reward: 'Quest reward',
  lesson_reward: 'Lesson reward',
  allowance: 'Allowance',
  reward: 'Reward',
  gift_received: 'Gift received',
  gift: 'Gift',
  job_payment: 'Job payment',
  job_reward: 'Job payment',
  penalty: 'Penalty',
};

function pendingEntryLabel(t) {
  const desc = (t.description || '').trim();
  if (desc) return desc;
  const type = t.transaction_type || t.type || '';
  return PENDING_TYPE_LABELS[type] || (type ? type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : 'Earning');
}

function formatPendingDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export default function ParentDashboard({ user }) {
  const navigate = useNavigate();
  const [dashboard, setDashboard] = useState(null);
  const [chores, setChores] = useState([]);
  const [rewardPenalties, setRewardPenalties] = useState([]);
  const [allowances, setAllowances] = useState([]);
  const [savingsGoals, setSavingsGoals] = useState([]);
  const [childClassrooms, setChildClassrooms] = useState({});
  const [childrenPurchases, setChildrenPurchases] = useState([]);
  const [childrenPending, setChildrenPending] = useState({}); // { [childId]: { pending_total, pending_count } }
  const [settling, setSettling] = useState(null); // childId currently being settled
  const [moneyStoryChild, setMoneyStoryChild] = useState(null);
  const [moneyStory, setMoneyStory] = useState(null);
  const [moneyStoryPage, setMoneyStoryPage] = useState(1);
  const [moneyStoryLoading, setMoneyStoryLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selectedChild, setSelectedChild] = useState(null);
  const [childProgress, setChildProgress] = useState(null);
  const [showChildInsights, setShowChildInsights] = useState(null);
  const [childInsights, setChildInsights] = useState(null);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [showPurchases, setShowPurchases] = useState(false);
  const [parentSection, setParentSection] = useState('overview');
  const [selectedTabChild, setSelectedTabChild] = useState('all');
  
  // Full transactions view state
  const [showAllTransactions, setShowAllTransactions] = useState(false);
  const [transactionsPage, setTransactionsPage] = useState(1);
  const [transactionsDateFilter, setTransactionsDateFilter] = useState('all'); // 'all', 'today', 'week', 'month'
  const TRANSACTIONS_PER_PAGE = 15;
  
  // Dialogs
  const [showLinkChild, setShowLinkChild] = useState(false);
  const [showCreateChore, setShowCreateChore] = useState(false);
  const [showRewardPenalty, setShowRewardPenalty] = useState(false);
  const [showGiveMoney, setShowGiveMoney] = useState(false);
  const [showAllowance, setShowAllowance] = useState(false);
  const [showSendMoney, setShowSendMoney] = useState(false);
  const [sendMoneyTab, setSendMoneyTab] = useState('gift'); // 'gift' | 'allowance'
  const [showSavingsGoal, setShowSavingsGoal] = useState(false);
  const [activeRPTab, setActiveRPTab] = useState('chores'); // 'chores', 'rewards', 'penalties'
  
  // Forms
  const [linkEmail, setLinkEmail] = useState('');
  // Link existing child by username + password (works for admin-created accounts)
  const [linkExistingForm, setLinkExistingForm] = useState({ username: '', password: '' });
  // Which tab of the Link Child dialog is active
  const [linkChildTab, setLinkChildTab] = useState('existing'); // 'existing' | 'email' | 'new'
  // Brand-new child without email — parent picks username + password.
  const [newChildForm, setNewChildForm] = useState({ name: '', username: '', password: '', grade: 0 });
  const [newChildCreds, setNewChildCreds] = useState(null);
  const [childSeats, refreshChildSeats] = useChildSeats();
  // Keep new login details on screen even when that child used the last place
  const needsSeat = childSeats?.has_plan && !childSeats.can_link && !newChildCreds;
  const [choreForm, setChoreForm] = useState({ 
    child_id: '', 
    title: '', 
    description: '', 
    reward_amount: 5, 
    reward_type: 'money',
    frequency: 'one_time',
    weekly_days: [],
    monthly_date: 1
  });
  const [rpForm, setRpForm] = useState({
    child_id: '',
    title: '',
    description: '',
    amount: 5,
    category: 'reward'
  });
  const [giveMoneyForm, setGiveMoneyForm] = useState({ child_id: '', amount: 10, reason: '' });
  const [allowanceForm, setAllowanceForm] = useState({ child_id: '', amount: 10, frequency: 'weekly' });
  const [goalForm, setGoalForm] = useState({ child_id: '', title: '', target_amount: 50 });
  const [choreRequests, setChoreRequests] = useState([]);
  
  // Lending state
  const [lendingRequests, setLendingRequests] = useState([]);
  const [childrenLoans, setChildrenLoans] = useState({});
  const [showRespondLoan, setShowRespondLoan] = useState(false);
  
  // Jobs state
  const [childJobs, setChildJobs] = useState([]);
  const [showApproveJob, setShowApproveJob] = useState(null);
  const [parentGuide, setParentGuide] = useState('');
  const [parentGuidePageAudios, setParentGuidePageAudios] = useState([]);
  const [showJobGuide, setShowJobGuide] = useState(false);
  
  // Subscription state
  const [subscription, setSubscription] = useState(null);
  const [secondParentEmail, setSecondParentEmail] = useState('');
  const [inviteLoading, setInviteLoading] = useState(false);
  const [approveJobForm, setApproveJobForm] = useState({
    payment_amount: 10,
    payment_type: 'digital',
    reminder_day: 'sunday'
  });
  const [selectedLoanRequest, setSelectedLoanRequest] = useState(null);
  const [hasCalendarAccess, setHasCalendarAccess] = useState(false);
  const [loanResponseForm, setLoanResponseForm] = useState({
    action: '',
    counter_amount: '',
    counter_interest: '',
    counter_return_date: '',
    message: ''
  });
  
  useEffect(() => {
    if (user?.role !== 'parent') {
      toast.error('Parent access required');
      navigate('/dashboard');
      return;
    }
    fetchData();
  }, [user, navigate]);
  
  const fetchData = async () => {
    try {
      const [dashRes, choresRes, rpRes, allowRes, goalsRes, choreReqRes, purchasesRes, lendingReqRes, jobsRes, guideRes] = await Promise.all([
        axios.get(`${API}/parent/dashboard`).catch(e => { if (e.response?.status !== 401) return { data: null }; throw e; }),
        axios.get(`${API}/parent/chores-new`).catch(() => ({ data: [] })),
        axios.get(`${API}/parent/reward-penalty`).catch(() => ({ data: [] })),
        axios.get(`${API}/parent/allowances`).catch(() => ({ data: [] })),
        axios.get(`${API}/parent/savings-goals`).catch(() => ({ data: [] })),
        axios.get(`${API}/parent/chore-requests`).catch(() => ({ data: [] })),
        axios.get(`${API}/parent/children-purchases`).catch(() => ({ data: [] })),
        axios.get(`${API}/lending/requests/received`).catch(() => ({ data: [] })),
        axios.get(`${API}/parent/child-jobs`).catch(() => ({ data: { jobs: [] } })),
        axios.get(`${API}/jobs/guidebook`).catch(() => ({ data: {} }))
      ]);
      setDashboard(dashRes.data);
      setChores(choresRes.data);
      setRewardPenalties(rpRes.data);
      setAllowances(allowRes.data);
      setSavingsGoals(goalsRes.data);
      setChoreRequests(choreReqRes.data);
      setChildrenPurchases(purchasesRes.data);
      setLendingRequests(lendingReqRes.data || []);
      setChildJobs(jobsRes.data?.jobs || []);
      setParentGuide(guideRes.data?.parent_guide || '');
      setParentGuidePageAudios(guideRes.data?.parent_page_audios || []);

      axios.get(`${API}/live-classes/access`)
        .then(res => setHasCalendarAccess(!!res.data?.has_access))
        .catch(() => setHasCalendarAccess(false));
      
      // Fetch subscription info
      axios.get(`${API}/subscriptions/my-subscription`)
        .then(res => setSubscription(res.data?.subscription))
        .catch(() => {});
      
      // Fetch classroom info and lending data for each child
      if (dashRes.data?.children) {
        const classroomData = {};
        const loanData = {};
        const pendingData = {};
        await Promise.all(
          dashRes.data.children.map(async (child) => {
            try {
              const classRes = await axios.get(`${API}/parent/children/${child.user_id}/classroom`);
              classroomData[child.user_id] = classRes.data;
            } catch (err) {
              classroomData[child.user_id] = { has_classroom: false };
            }

            // Pending My Wallet (real money owed) for this child
            try {
              const pRes = await axios.get(`${API}/parent/wallet/pending/${child.user_id}`);
              pendingData[child.user_id] = {
                pending_total: pRes.data?.pending_total || 0,
                pending_count: pRes.data?.pending_count || 0,
                pending: pRes.data?.pending || []
              };
            } catch (err) {
              pendingData[child.user_id] = { pending_total: 0, pending_count: 0, pending: [] };
            }
            
            // Fetch lending data for grade 4-5 children
            if (child.grade >= 4) {
              try {
                const loanRes = await axios.get(`${API}/lending/parent/child-loans/${child.user_id}`);
                loanData[child.user_id] = loanRes.data;
              } catch (err) {
                loanData[child.user_id] = null;
              }
            }
          })
        );
        setChildClassrooms(classroomData);
        setChildrenLoans(loanData);
        setChildrenPending(pendingData);
      }
    } catch (error) {
      toast.error('Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  };
  
  const fetchChildProgress = async (childId) => {
    try {
      const response = await axios.get(`${API}/parent/children/${childId}/progress`);
      setChildProgress(response.data);
      setSelectedChild(childId);
    } catch (error) {
      toast.error('Failed to load child progress');
    }
  };
  
  const openMoneyStory = async (child, p = 1) => {
    setMoneyStoryChild(child);
    setMoneyStoryPage(p);
    setMoneyStoryLoading(true);
    try {
      const res = await axios.get(`${API}/parent/child/${child.user_id}/money-story?page=${p}&page_size=10`);
      setMoneyStory(res.data);
    } catch (e) {
      toast.error('Could not load money story');
    } finally {
      setMoneyStoryLoading(false);
    }
  };


  const handleSettleChildWallet = async (childId, childName, total) => {
    if (!total || total <= 0) {
      toast.info('Nothing to settle for this child');
      return;
    }
    if (!window.confirm(`Mark ₹${Number(total).toFixed(0)} as paid to ${childName}? This records that you've handed over the real cash / transfer.`)) {
      return;
    }
    setSettling(childId);
    try {
      const res = await axios.post(`${API}/parent/wallet/settle`, { child_id: childId });
      toast.success(res.data?.message || 'Settled');
      setChildrenPending(prev => ({
        ...prev,
        [childId]: { pending_total: 0, pending_count: 0, pending: [] }
      }));
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to settle');
    } finally {
      setSettling(null);
    }
  };
  
  const fetchChildInsights = async (child) => {
    if (!child?.user_id) return;
    setShowChildInsights(child);
    setInsightsLoading(true);
    try {
      const res = await axios.get(`${API}/parent/children/${child.user_id}/insights`);
      setChildInsights(res.data);
    } catch (error) {
      toast.error('Failed to load child insights');
      console.error(error);
    } finally {
      setInsightsLoading(false);
    }
  };
  
  const handleLinkChild = async () => {
    try {
      await axios.post(`${API}/parent/link-child`, { child_email: linkEmail });
      toast.success('Child linked successfully!');
      setShowLinkChild(false);
      setLinkEmail('');
      fetchData();
      refreshChildSeats();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to link child');
    }
  };

  const handleLinkExistingChild = async () => {
    if (!linkExistingForm.username.trim() || !linkExistingForm.password) {
      toast.error("Please enter your child's username and password");
      return;
    }
    try {
      const res = await axios.post(`${API}/parent/link-child-by-username`, {
        username: linkExistingForm.username.trim(),
        password: linkExistingForm.password,
      });
      toast.success(`${res.data.child?.name || 'Child'} linked to your account`);
      setShowLinkChild(false);
      setLinkExistingForm({ username: '', password: '' });
      fetchData();
      refreshChildSeats();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to link child');
    }
  };
  
  const handleCreateChildNoEmail = async () => {
    if (!newChildForm.name.trim()) {
      toast.error('Name is required');
      return;
    }
    if (!newChildForm.username.trim() || !newChildForm.password) {
      toast.error('Please choose a username and a password for your child');
      return;
    }
    if (newChildForm.password.length < 6) {
      toast.error('Password must be at least 6 characters');
      return;
    }
    try {
      const res = await axios.post(`${API}/parent/create-child`, {
        name: newChildForm.name.trim(),
        username: newChildForm.username.trim(),
        password: newChildForm.password,
        grade: newChildForm.grade,
      });
      const child = res.data.child || {};
      setNewChildCreds({
        name: child.name || newChildForm.name.trim(),
        username: child.username || newChildForm.username.trim(),
        password: newChildForm.password,
      });
      toast.success(`${child.name || 'Child'} created and linked to your account`);
      setNewChildForm({ name: '', username: '', password: '', grade: 0 });
      fetchData();
      refreshChildSeats();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to create child');
    }
  };
  const handleCreateChore = async () => {
    try {
      await axios.post(`${API}/parent/chores-new`, choreForm);
      toast.success('Chore created!');
      setShowCreateChore(false);
      setShowRewardPenalty(false);
      setChoreForm({ child_id: '', title: '', description: '', reward_amount: 5, reward_type: 'money', frequency: 'one_time', weekly_days: [], monthly_date: 1 });
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to create chore');
    }
  };
  
  const handleValidateChore = async (requestId, action) => {
    try {
      await axios.post(`${API}/parent/chore-requests/${requestId}/validate`, { action });
      toast.success(action === 'approve' ? 'Chore approved! Reward sent.' : 'Chore rejected');
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to validate chore');
    }
  };
  
  const handleDeleteChore = async (choreId) => {
    try {
      await axios.delete(`${API}/parent/chores-new/${choreId}`);
      toast.success('Chore deleted');
      fetchData();
    } catch (error) {
      toast.error('Failed to delete chore');
    }
  };
  
  const handleCreateRewardPenalty = async () => {
    try {
      await axios.post(`${API}/parent/reward-penalty`, rpForm);
      const isReward = rpForm.category === 'reward';
      toast.success(`${isReward ? 'Reward' : 'Penalty'} applied!`);
      setShowRewardPenalty(false);
      setRpForm({ child_id: '', title: '', description: '', amount: 5, category: 'reward' });
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to apply reward/penalty');
    }
  };
  
  const handleGiveMoney = async () => {
    try {
      await axios.post(`${API}/parent/give-money`, giveMoneyForm);
      toast.success(`Gave ₹${giveMoneyForm.amount} to child!`);
      setShowGiveMoney(false);
      setShowSendMoney(false);
      setGiveMoneyForm({ child_id: '', amount: 10, reason: '' });
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed');
    }
  };
  
  const handleSetAllowance = async () => {
    try {
      await axios.post(`${API}/parent/allowances`, allowanceForm);
      toast.success('Allowance set up!');
      setShowAllowance(false);
      setShowSendMoney(false);
      setAllowanceForm({ child_id: '', amount: 10, frequency: 'weekly' });
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed');
    }
  };
  
  const handleCancelAllowance = async (allowanceId) => {
    try {
      await axios.delete(`${API}/parent/allowances/${allowanceId}`);
      toast.success('Allowance cancelled');
      fetchData();
    } catch (error) {
      toast.error('Failed to cancel allowance');
    }
  };
  
  const handleCreateGoal = async () => {
    try {
      await axios.post(`${API}/parent/savings-goals`, goalForm);
      toast.success('Savings goal created!');
      setShowSavingsGoal(false);
      setGoalForm({ child_id: '', title: '', target_amount: 50 });
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed');
    }
  };
  
  // Lending handlers
  const handleRespondToLoan = async () => {
    if (!selectedLoanRequest || !loanResponseForm.action) return;
    
    try {
      const res = await axios.post(`${API}/lending/requests/${selectedLoanRequest.request_id}/respond`, loanResponseForm);
      toast.success(res.data.message);
      setShowRespondLoan(false);
      setSelectedLoanRequest(null);
      setLoanResponseForm({ action: '', counter_amount: '', counter_interest: '', counter_return_date: '', message: '' });
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to respond');
    }
  };
  
  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    return new Date(dateStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  };
  
  const getLoanStatusBadge = (status) => {
    const config = {
      pending: { bg: "bg-yellow-100", text: "text-yellow-700", label: "Pending" },
      countered: { bg: "bg-purple-100", text: "text-purple-700", label: "Counter Offer" },
      active: { bg: "bg-blue-100", text: "text-blue-700", label: "Active" },
      paid: { bg: "bg-green-100", text: "text-green-700", label: "Paid Off" },
      bad_debt: { bg: "bg-red-100", text: "text-red-700", label: "Bad Debt" },
    };
    const c = config[status] || config.pending;
    return <span className={`px-2 py-1 rounded-full text-xs font-medium ${c.bg} ${c.text}`}>{c.label}</span>;
  };
  
  const getCreditScoreColor = (score) => {
    if (score >= 80) return "text-green-600";
    if (score >= 60) return "text-yellow-600";
    if (score >= 40) return "text-orange-600";
    return "text-red-600";
  };
  
  const choreStatusColors = {
    pending: 'bg-[#FFD23F]/20 text-[#1D3557]',
    completed: 'bg-[#3D5A80]/20 text-[#3D5A80]',
    approved: 'bg-[#06D6A0]/20 text-[#06D6A0]'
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
  
  const handleApproveJob = async (job) => {
    try {
      const payload = {};
      if (job.job_type === 'payday') {
        payload.payment_amount = approveJobForm.payment_amount;
        payload.payment_type = approveJobForm.payment_type;
        payload.reminder_day = approveJobForm.reminder_day;
      }
      await axios.put(`${API}/parent/child-jobs/${job.job_id}/approve`, payload);
      toast.success(`Job "${job.activity}" approved!`);
      setShowApproveJob(null);
      setApproveJobForm({ payment_amount: 10, payment_type: 'digital', reminder_day: 'sunday' });
      fetchData();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to approve job');
    }
  };
  
  const handleRejectJob = async (jobId) => {
    try {
      await axios.put(`${API}/parent/child-jobs/${jobId}/reject`);
      toast.success('Job rejected');
      fetchData();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to reject job');
    }
  };
  
  const handlePayJob = async (job) => {
    try {
      const res = await axios.post(`${API}/parent/child-jobs/${job.job_id}/pay`);
      toast.success(res.data.message);
      fetchData();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to process payment');
    }
  };
  
  const FREQUENCIES_MAP = {
    daily: 'Every day', twice_week: 'Twice/week', three_week: '3x/week',
    weekly: 'Once/week', as_needed: 'As needed'
  };
  const DAYS_MAP = {
    monday: 'Mon', tuesday: 'Tue', wednesday: 'Wed', thursday: 'Thu',
    friday: 'Fri', saturday: 'Sat', sunday: 'Sun'
  };
  
  const ChildFilter = () => {
    if (!dashboard?.children?.length) return null;
    return (
      <div className="flex items-center gap-2 mb-4 overflow-x-auto pb-1">
        <span className="text-xs font-bold text-[#3D5A80] whitespace-nowrap">Show for:</span>
        <button
          onClick={() => setSelectedTabChild('all')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${
            selectedTabChild === 'all' ? 'bg-[#1D3557] text-white' : 'bg-[#1D3557]/8 text-[#3D5A80] hover:bg-[#1D3557]/15'
          }`}
        >
          All Children
        </button>
        {dashboard.children.map(c => (
          <button
            key={c.user_id}
            onClick={() => setSelectedTabChild(c.user_id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${
              selectedTabChild === c.user_id ? 'bg-[#1D3557] text-white' : 'bg-[#1D3557]/8 text-[#3D5A80] hover:bg-[#1D3557]/15'
            }`}
            data-testid={`filter-child-${c.user_id}`}
          >
            {c.name.split(' ')[0]}
          </button>
        ))}
      </div>
    );
  };
  
  const filterByChild = (items, childIdField = 'child_id') => {
    if (selectedTabChild === 'all') return items;
    return items.filter(item => item[childIdField] === selectedTabChild);
  };
  
  const filteredChores = filterByChild(chores);
  const filteredJobs = filterByChild(childJobs);
  const filteredAllowances = filterByChild(allowances);
  const filteredGoals = filterByChild(savingsGoals);
  
  if (loading) {
    return (
      <div className="min-h-screen bg-[#E0FBFC] flex items-center justify-center">
        <div className="w-16 h-16 border-4 border-[#1D3557] border-t-[#FFD23F] rounded-full animate-spin"></div>
      </div>
    );
  }
  
  const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
  const recentRewards = rewardPenalties.filter(r => r.category === 'reward' && new Date(r.created_at) >= threeDaysAgo);
  const recentPenalties = rewardPenalties.filter(r => r.category === 'penalty' && new Date(r.created_at) >= threeDaysAgo);
  const historyRP = rewardPenalties.filter(r => new Date(r.created_at) < threeDaysAgo);
  const filteredRecentRewards = filterByChild(recentRewards);
  const filteredRecentPenalties = filterByChild(recentPenalties);
  const filteredHistoryRP = filterByChild(historyRP);


  return (
    <div className="min-h-screen bg-[#E0FBFC]" data-testid="parent-dashboard">
      {/* Header */}
      <header className="bg-[#06D6A0] border-b-3 border-[#1D3557]">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <div className="w-9 h-9 sm:w-10 sm:h-10 bg-white rounded-xl border-3 border-[#1D3557] flex items-center justify-center flex-shrink-0">
                <Users className="w-5 h-5 sm:w-6 sm:h-6 text-[#06D6A0]" />
              </div>
              <h1 className="text-lg sm:text-2xl font-bold text-white truncate" style={{ fontFamily: 'Fredoka' }}>Parent Dashboard</h1>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-3 flex-shrink-0">
              <NotificationCenter />
              {hasCalendarAccess && (
                <Link to="/calendar" className="flex items-center gap-2 px-3 py-2 bg-white/20 rounded-xl hover:bg-white/30 transition-colors" data-testid="parent-calendar-link">
                  <Calendar className="w-4 h-4 text-white" />
                  <span className="text-sm font-medium text-white hidden sm:inline">Live Classes</span>
                </Link>
              )}
              <Link to="/profile" className="flex items-center gap-2 px-2.5 sm:px-3 py-2 bg-white/20 rounded-xl hover:bg-white/30 transition-colors" data-testid="parent-profile-link">
                <User className="w-4 h-4 text-white flex-shrink-0" />
                <span className="text-sm font-medium text-white hidden sm:inline max-w-[140px] truncate">{user?.name || 'Parent'}</span>
              </Link>
              <button
                onClick={handleLogout}
                className="p-2 rounded-xl border-2 border-white hover:bg-white/20 transition-colors"
                data-testid="parent-logout-btn"
              >
                <LogOut className="w-5 h-5 text-white" />
              </button>
            </div>
          </div>
        </div>
      </header>
      
      <main className="container mx-auto px-4 py-6">
        {/* Section Navigation */}
        
        {!selectedChild ? (
          <>
        {/* Section Navigation */}
        <div className="flex gap-2 mb-5 overflow-x-auto pb-1 scrollbar-hide" data-testid="parent-section-nav">
          {[
            { id: 'overview', label: 'Overview', icon: Users, color: '#1D3557', bg: '#1D3557' },
            { id: 'chores', label: 'Chores & Rewards', icon: Target, color: '#06D6A0', bg: '#06D6A0' },
            { id: 'jobs', label: 'Jobs', icon: Briefcase, color: '#EE6C4D', bg: '#EE6C4D' },
            { id: 'savings', label: 'Money & Goals', icon: Wallet, color: '#B8860B', bg: '#B8860B' },
          ].map(sec => (
            <button
              key={sec.id}
              onClick={() => { setParentSection(sec.id); setSelectedTabChild('all'); }}
              className={`flex items-center gap-2 px-3.5 sm:px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm whitespace-nowrap transition-all border-2 ${
                parentSection === sec.id
                  ? 'text-white shadow-lg'
                  : 'bg-white hover:shadow-md'
              }`}
              style={parentSection === sec.id
                ? { backgroundColor: sec.bg, borderColor: sec.bg }
                : { borderColor: `${sec.color}40`, color: sec.color }
              }
              data-testid={`parent-nav-${sec.id}`}
            >
              <sec.icon className="w-4 h-4" />
              {sec.label}
            </button>
          ))}
        </div>

        {/* ===== OVERVIEW SECTION ===== */}
        {parentSection === 'overview' && (
        <>
        {/* Compact Action Grid - All actions in one place */}
        {STORE_ENABLED && (
        <div className="grid grid-cols-2 gap-2 mb-5">
          <Link to="/parent/shopping-list" className="flex flex-col items-center gap-1.5 p-3 rounded-xl bg-[#EE6C4D] hover:bg-[#E05A3A] transition-colors shadow-sm" data-testid="parent-shopping-link">
            <Store className="w-5 h-5 text-white" />
            <span className="text-[11px] font-bold text-white text-center leading-tight">Shopping List</span>
          </Link>
          <button onClick={() => setShowPurchases(true)} className="flex flex-col items-center gap-1.5 p-3 rounded-xl bg-[#06D6A0] hover:bg-[#05C493] transition-colors shadow-sm" data-testid="children-purchases-btn">
            <History className="w-5 h-5 text-white" />
            <span className="text-[11px] font-bold text-white text-center leading-tight">Purchases</span>
          </button>
        </div>
        )}
        
        {/* Money Masters & Entrepreneurship standalone module — temporarily paused, banner hidden so parents don't register for it */}
        {/* <MoneyMastersPurchase children={dashboard?.children || []} user={user} /> */}

        {/* Invite Second Parent - only for two_parents plan */}
        {subscription?.plan_type === 'two_parents' && subscription?.parent_emails?.length < 2 && (
          <div className="bg-[#FFF3E0] border-2 border-[#EE6C4D]/30 rounded-xl p-4 mb-5 flex flex-col sm:flex-row items-start sm:items-center gap-3" data-testid="invite-second-parent">
            <div className="flex-1">
              <p className="text-sm font-bold text-[#1D3557]">Invite Second Parent</p>
              <p className="text-xs text-[#3D5A80]">Your plan includes 2 parent logins. Add the other parent's email below.</p>
            </div>
            <div className="flex gap-2 w-full sm:w-auto">
              <Input
                data-testid="second-parent-email"
                type="email"
                placeholder="parent@email.com"
                value={secondParentEmail}
                onChange={(e) => setSecondParentEmail(e.target.value)}
                className="text-sm h-9"
              />
              <Button
                data-testid="invite-parent-btn"
                size="sm"
                disabled={inviteLoading || !secondParentEmail.includes('@')}
                onClick={async () => {
                  setInviteLoading(true);
                  try {
                    await axios.post(`${API}/subscriptions/add-parent`, { email: secondParentEmail });
                    toast.success('Second parent added! They can now sign in with Google.');
                    setSecondParentEmail('');
                    const res = await axios.get(`${API}/subscriptions/my-subscription`);
                    setSubscription(res.data?.subscription);
                  } catch (err) {
                    toast.error(err.response?.data?.detail || 'Failed to add parent');
                  } finally {
                    setInviteLoading(false);
                  }
                }}
                className="bg-[#EE6C4D] hover:bg-[#E05A3A] text-white whitespace-nowrap h-9"
              >
                {inviteLoading ? '...' : 'Invite'}
              </Button>
            </div>
          </div>
        )}
        
        {/* Show second parent info if already added */}
        {subscription?.plan_type === 'two_parents' && subscription?.parent_emails?.length >= 2 && (
          <div className="bg-[#D1FAE5] border border-[#06D6A0]/30 rounded-xl p-3 mb-5 flex items-center justify-between" data-testid="second-parent-info">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#06D6A0]" />
              <span className="text-sm text-[#1D3557]">
                <span className="font-bold">Second Parent:</span> {subscription.parent_emails.find(e => e !== user?.email?.toLowerCase())}
              </span>
            </div>
            <button
              data-testid="remove-second-parent-btn"
              onClick={async () => {
                const otherEmail = subscription.parent_emails.find(e => e !== user?.email?.toLowerCase());
                if (!otherEmail) return;
                try {
                  await axios.delete(`${API}/subscriptions/remove-parent?email=${encodeURIComponent(otherEmail)}`);
                  toast.success('Second parent removed');
                  const res = await axios.get(`${API}/subscriptions/my-subscription`);
                  setSubscription(res.data?.subscription);
                } catch (err) {
                  toast.error(err.response?.data?.detail || 'Failed to remove');
                }
              }}
              className="text-xs text-red-500 hover:text-red-700 font-medium"
            >
              Remove
            </button>
          </div>
        )}
        
        {/* Learning Content - Compact */}
        {dashboard?.children?.length > 0 && (
          <div className="bg-[#1D3557] rounded-xl p-3 mb-5">
            <div className="flex items-center gap-2 flex-wrap">
              <BookOpen className="w-4 h-4 text-[#FFD23F]" />
              <span className="text-sm font-bold text-white">Learning:</span>
              {dashboard.children.map((child) => (
                <Link
                  key={child.user_id}
                  to={`/learn?grade=${child.grade}`}
                  className="flex items-center gap-1 bg-white/15 hover:bg-white/25 px-2.5 py-1 rounded-lg text-white text-xs font-medium transition-colors"
                  data-testid={`learn-link-${child.user_id}`}
                >
                  {child.name} <span className="opacity-60">({gradeLabels[child.grade]})</span>
                  <ChevronRight className="w-3 h-3" />
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Money Story — per-child real money breakdown */}
        {dashboard?.children?.length > 0 && (
          <div className="bg-white rounded-2xl border-2 border-[#1D3557]/10 p-4 mb-5" data-testid="money-story-panel">
            <h3 className="text-base font-bold text-[#1D3557] flex items-center gap-1.5 mb-2" style={{ fontFamily: 'Fredoka' }}>
              📊 Money Story
            </h3>
            <p className="text-xs text-[#3D5A80] mb-3">See how each child spends, saves & gives their real money.</p>
            <div className="flex flex-wrap gap-2">
              {dashboard.children.map((child) => (
                <button
                  key={child.user_id}
                  onClick={() => openMoneyStory(child)}
                  className="flex items-center gap-1.5 bg-[#0EA5E9]/10 hover:bg-[#0EA5E9]/20 border-2 border-[#0EA5E9]/30 px-3 py-1.5 rounded-xl text-[#1D3557] text-sm font-bold transition-colors"
                  data-testid={`money-story-btn-${child.user_id}`}
                >
                  {child.name.split(' ')[0]}'s money <ChevronRight className="w-4 h-4" />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Money You Owe — pending My Wallet balances per child */}
        {dashboard?.children?.length > 0 && (() => {
          const totalOwed = dashboard.children.reduce(
            (sum, c) => sum + (childrenPending[c.user_id]?.pending_total || 0),
            0
          );
          if (totalOwed <= 0) return null;
          return (
            <div className="bg-gradient-to-r from-sky-50 to-blue-50 border-2 border-sky-200 rounded-2xl p-4 mb-5" data-testid="money-you-owe-panel">
              <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
                <div>
                  <h3 className="text-base font-bold text-[#1D3557] flex items-center gap-1.5" style={{ fontFamily: 'Fredoka' }}>
                    <IndianRupee className="w-4 h-4" strokeWidth={2.5} /> Real Earnings to Pay Your Children
                  </h3>
                  <p className="text-xs text-[#3D5A80] mt-0.5">
                    Money your children have earned via chores, jobs, gifts, allowance & rewards. It's already in their My Wallet — tap <em>Mark as Paid</em> once you've handed over the actual cash.
                  </p>
                </div>
                <span className="text-2xl font-bold text-sky-700" style={{ fontFamily: 'Fredoka' }}>
                  ₹{totalOwed.toFixed(0)}
                </span>
              </div>
              <div className="space-y-2">
                {dashboard.children
                  .filter((c) => (childrenPending[c.user_id]?.pending_total || 0) > 0)
                  .map((child) => {
                    const p = childrenPending[child.user_id] || {};
                    const entries = p.pending || [];
                    return (
                      <div
                        key={child.user_id}
                        className="bg-white rounded-xl p-3 border border-sky-100"
                        data-testid={`owe-row-${child.user_id}`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 shrink-0 rounded-full bg-sky-100 flex items-center justify-center text-sky-700 font-bold">
                              {child.name?.[0]?.toUpperCase() || '?'}
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold text-[#1D3557]">{child.name}</p>
                              <p className="text-xs text-[#3D5A80]">
                                {p.pending_count} pending {p.pending_count === 1 ? 'entry' : 'entries'}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="text-xl font-bold text-sky-700" style={{ fontFamily: 'Fredoka' }}>
                              ₹{Number(p.pending_total || 0).toFixed(0)}
                            </span>
                            <button
                              onClick={() => handleSettleChildWallet(child.user_id, child.name, p.pending_total)}
                              disabled={settling === child.user_id}
                              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-sky-600 hover:bg-sky-700 text-white disabled:opacity-50"
                              data-testid={`settle-btn-${child.user_id}`}
                            >
                              {settling === child.user_id ? 'Marking…' : 'Mark as Paid'}
                            </button>
                          </div>
                        </div>
                        {entries.length > 0 && (
                          <ul className="mt-3 pt-3 border-t border-sky-100 space-y-1.5" data-testid={`owe-breakdown-${child.user_id}`}>
                            {entries.map((t, i) => (
                              <li
                                key={t.transaction_id || i}
                                className="flex items-center justify-between gap-2 text-sm"
                                data-testid={`owe-entry-${child.user_id}-${i}`}
                              >
                                <span className="flex items-center gap-2 min-w-0 text-[#3D5A80]">
                                  <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0" />
                                  <span className="truncate">{pendingEntryLabel(t)}</span>
                                  {formatPendingDate(t.created_at) && (
                                    <span className="text-xs text-[#8BA0B5] shrink-0">· {formatPendingDate(t.created_at)}</span>
                                  )}
                                </span>
                                <span className="font-bold text-[#1D3557] shrink-0">
                                  ₹{Number(t.amount || 0).toFixed(0)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          );
        })()}
        
            {/* Children Overview */}
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold text-[#1D3557]" style={{ fontFamily: 'Fredoka' }}>My Children</h2>
              <div className="relative">
              <Dialog
                open={showLinkChild}
                onOpenChange={(o) => {
                  setShowLinkChild(o);
                  if (o) refreshChildSeats();
                  if (!o) {
                    setNewChildCreds(null);
                    setLinkChildTab('existing');
                  }
                }}
              >
                <DialogTrigger asChild>
                  <button
                    className={`btn-primary px-4 py-2 flex items-center gap-2 ${(!loading && (dashboard?.children?.length || 0) === 0 && !showLinkChild && user?.has_completed_onboarding) ? 'nudge-highlight' : ''}`}
                    data-testid="parent-link-child-btn"
                  >
                    <Plus className="w-4 h-4" /> Link Child
                  </button>
                </DialogTrigger>
                <DialogContent className="bg-white border-3 border-[#1D3557] rounded-3xl max-w-lg">
                  <DialogHeader>
                    <DialogTitle className="text-xl font-bold text-[#1D3557]" style={{ fontFamily: 'Fredoka' }}>
                      Link a Child
                    </DialogTitle>
                  </DialogHeader>
                  {needsSeat ? (
                    <ChildSeatOffer seats={childSeats} user={user} onPaid={() => { refreshChildSeats(); setShowLinkChild(true); }} onCheckoutOpen={() => setShowLinkChild(false)} />
                  ) : (
                  <Tabs value={linkChildTab} onValueChange={setLinkChildTab} className="mt-4">
                    <TabsList className="grid grid-cols-3 w-full bg-[#E0FBFC]">
                      <TabsTrigger value="existing" data-testid="link-tab-existing">Existing Account</TabsTrigger>
                      <TabsTrigger value="email" data-testid="link-tab-email">By Email</TabsTrigger>
                      <TabsTrigger value="new" data-testid="link-tab-new">New (no email)</TabsTrigger>
                    </TabsList>

                    {/* Tab 1 — Link an existing child by username + password */}
                    <TabsContent value="existing" className="space-y-4 mt-4">
                      <div className="p-3 rounded-xl bg-[#E0FBFC] border border-[#98C1D9] text-sm text-[#1D3557]">
                        If your child already has an account (created by their school, admin, or another parent),
                        enter their username and password to link them to you.
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-[#1D3557] mb-1">Child&apos;s Username</label>
                        <Input
                          placeholder="e.g. aarav_g2"
                          value={linkExistingForm.username}
                          onChange={(e) => setLinkExistingForm({ ...linkExistingForm, username: e.target.value })}
                          className="border-3 border-[#1D3557]"
                          data-testid="link-existing-username-input"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-[#1D3557] mb-1">Child&apos;s Password</label>
                        <Input
                          type="password"
                          placeholder="Enter password"
                          value={linkExistingForm.password}
                          onChange={(e) => setLinkExistingForm({ ...linkExistingForm, password: e.target.value })}
                          className="border-3 border-[#1D3557]"
                          data-testid="link-existing-password-input"
                        />
                      </div>
                      <button
                        onClick={handleLinkExistingChild}
                        className="btn-primary w-full py-3"
                        data-testid="link-existing-submit-btn"
                      >
                        Link Account
                      </button>
                    </TabsContent>

                    {/* Tab 2 — Legacy invite-by-email flow */}
                    <TabsContent value="email" className="space-y-4 mt-4">
                      <p className="text-sm text-[#3D5A80]">Enter your child&apos;s account email to link their account.</p>
                      <Input
                        type="email"
                        placeholder="Child's email"
                        value={linkEmail}
                        onChange={(e) => setLinkEmail(e.target.value)}
                        className="border-3 border-[#1D3557]"
                        data-testid="link-email-input"
                      />
                      <button onClick={handleLinkChild} className="btn-primary w-full py-3" data-testid="link-email-submit-btn">
                        Link Account
                      </button>
                    </TabsContent>

                    {/* Tab 3 — Create a brand-new child (no email) */}
                    <TabsContent value="new" className="space-y-4 mt-4">
                      <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">
                        For children who don&apos;t have an email yet. Pick a username and password — your child will log in with these. Please write them down somewhere safe.
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-[#1D3557] mb-1">Child&apos;s Name *</label>
                        <Input
                          placeholder="e.g. Aarav"
                          value={newChildForm.name}
                          onChange={(e) => setNewChildForm({ ...newChildForm, name: e.target.value })}
                          className="border-3 border-[#1D3557]"
                          data-testid="parent-child-name-input"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-[#1D3557] mb-1">Username *</label>
                        <Input
                          placeholder="e.g. aarav_g2"
                          value={newChildForm.username}
                          onChange={(e) => setNewChildForm({ ...newChildForm, username: e.target.value })}
                          className="border-3 border-[#1D3557]"
                          data-testid="parent-child-username-input"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-[#1D3557] mb-1">Password *</label>
                        <Input
                          type="text"
                          placeholder="Min 6 characters"
                          value={newChildForm.password}
                          onChange={(e) => setNewChildForm({ ...newChildForm, password: e.target.value })}
                          className="border-3 border-[#1D3557]"
                          data-testid="parent-child-password-input"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-[#1D3557] mb-1">Grade</label>
                        <select
                          value={newChildForm.grade}
                          onChange={(e) => setNewChildForm({ ...newChildForm, grade: parseInt(e.target.value) })}
                          className="w-full border-3 border-[#1D3557] rounded-md px-3 py-2"
                          data-testid="parent-child-grade-select"
                        >
                          <option value={0}>Starter</option>
                          <option value={1}>Grade 1</option>
                          <option value={2}>Grade 2</option>
                          <option value={3}>Grade 3</option>
                          <option value={4}>Grade 4</option>
                          <option value={5}>Grade 5</option>
                          <option value={6}>Grade 6</option>
                          <option value={7}>Grade 7</option>
                          <option value={8}>Grade 8</option>
                          <option value={9}>Grade 9</option>
                          <option value={10}>Grade 10</option>
                          <option value={11}>Grade 11</option>
                          <option value={12}>Grade 12</option>
                        </select>
                      </div>

                      {newChildCreds && (
                        <div className="p-3 rounded-xl border-2 border-emerald-400 bg-emerald-50" data-testid="parent-child-creds-card">
                          <p className="text-sm font-bold text-emerald-800 mb-2">Save these credentials for {newChildCreds.name}</p>
                          <div className="space-y-1 text-sm font-mono text-gray-800">
                            <div><span className="text-gray-500">Username:</span> {newChildCreds.username}</div>
                            <div><span className="text-gray-500">Password:</span> {newChildCreds.password}</div>
                          </div>
                          <button
                            onClick={() => {
                              navigator.clipboard.writeText(`Username: ${newChildCreds.username}\nPassword: ${newChildCreds.password}`);
                              toast.success('Copied to clipboard');
                            }}
                            className="mt-2 text-xs font-bold text-emerald-700 hover:underline"
                          >
                            Copy to clipboard
                          </button>
                        </div>
                      )}

                      <button
                        onClick={handleCreateChildNoEmail}
                        className="btn-primary w-full py-3 bg-emerald-500 hover:bg-emerald-600"
                        data-testid="parent-create-child-submit-btn"
                      >
                        Create Child Account
                      </button>
                    </TabsContent>
                  </Tabs>
                  )}
                </DialogContent>
              </Dialog>
              {/* First-time walkthrough nudge — only when no child is linked and welcome tour is done */}
              {!loading && (dashboard?.children?.length || 0) === 0 && !showLinkChild && user?.has_completed_onboarding && (
                <div
                  className="absolute right-0 top-full mt-3 z-40 flex flex-col items-end pointer-events-none"
                  data-testid="link-child-nudge"
                >
                  <div className="nudge-callout relative bg-[#1D3557] text-white rounded-2xl px-4 py-3 shadow-lg max-w-[240px] pointer-events-auto">
                    <div className="absolute -top-2 right-8 w-4 h-4 bg-[#1D3557] rotate-45" />
                    <p className="text-sm font-bold" style={{ fontFamily: 'Fredoka' }}>Step 1: Link your child</p>
                    <p className="text-xs text-white/80 mt-1 leading-snug">
                      Tap <span className="font-semibold text-[#FFD23F]">Link Child</span> to connect your child&apos;s account and start tracking their progress.
                    </p>
                    <MousePointerClick className="nudge-cursor absolute -top-6 right-1 w-8 h-8 text-[#EE6C4D] drop-shadow-md" />
                  </div>
                </div>
              )}
              </div>
            </div>
            
            {dashboard?.children?.length === 0 ? (
              <div className="card-playful p-8 text-center mb-6">
                <Users className="w-16 h-16 mx-auto text-[#98C1D9] mb-4" />
                <h3 className="text-xl font-bold text-[#1D3557] mb-2">No Children Linked</h3>
                <p className="text-[#3D5A80]">Link your child&apos;s account to monitor their progress!</p>
              </div>
            ) : (
              <div className="grid gap-4 mb-6">
                {dashboard?.children?.map((child, index) => {
                  const classroomInfo = childClassrooms[child.user_id];
                  return (
                    <div 
                      key={child.user_id}
                      className="card-playful p-5"
                      style={{ animationDelay: `${index * 0.05}s` }}
                    >
                      <div className="flex items-center gap-4">
                        <img 
                          src={child.picture || getDefaultAvatar('child', child.name)} 
                          alt={child.name}
                          className="w-14 h-14 rounded-full border-3 border-[#1D3557]"
                        />
                        <div className="flex-1">
                          <h3 className="font-bold text-[#1D3557] text-lg">{child.name}</h3>
                          <p className="text-xs text-[#3D5A80]">{gradeLabels[child.grade] || 'Unknown Grade'}</p>
                          <div className="flex items-center gap-3 text-sm text-[#3D5A80] mt-1 flex-wrap">
                            <span className="flex items-center gap-1" title="My XP (in-app play currency)">
                              <span className="text-[#EE6C4D] font-bold">⚡ {Number(child.coinquest_balance ?? child.total_balance ?? 0).toFixed(0)} XP</span>
                            </span>
                            {(child.my_wallet_balance ?? 0) > 0 && (
                              <span className="flex items-center gap-1" title="My Wallet (real earnings)">
                                <span className="text-sky-600 font-bold">₹{Number(child.my_wallet_balance).toFixed(0)}</span>
                              </span>
                            )}
                            <span>📚 {child.lessons_completed}/{child.total_lessons}</span>
                            {child.pending_chores > 0 && (
                              <span className="bg-[#EE6C4D] text-white px-2 py-0.5 rounded-full text-xs">
                                {child.pending_chores} chores waiting
                              </span>
                            )}
                          </div>
                          <Progress value={(child.lessons_completed / (child.total_lessons || 1)) * 100} className="h-2 mt-2" />
                        </div>
                        <button
                          onClick={() => fetchChildInsights(child)}
                          className="p-2 rounded-lg hover:bg-[#E0FBFC] transition-colors"
                          data-testid={`view-child-insights-${child.user_id}`}
                          title="View detailed insights"
                        >
                          <Eye className="w-5 h-5 text-[#3D5A80]" />
                        </button>
                      </div>
                      
                      {child.login_id && (
                        <div className="mt-4 pt-4 border-t border-[#1D3557]/20" data-testid={`child-login-details-${child.user_id}`}>
                          <p className="text-sm font-bold text-[#1D3557] mb-2">{child.name}&apos;s login details</p>
                          <div className="bg-[#E0FBFC] rounded-xl p-3 text-sm text-[#1D3557] space-y-1">
                            <div><span className="text-[#3D5A80]">Username / email:</span> <span className="font-mono font-semibold" data-testid={`child-login-id-${child.user_id}`}>{child.login_id}</span></div>
                            <div>
                              <span className="text-[#3D5A80]">Password:</span>{' '}
                              {child.login_password ? (
                                <span className="font-mono font-semibold" data-testid={`child-login-password-${child.user_id}`}>{child.login_password}</span>
                              ) : (
                                <span className="italic text-[#3D5A80]" data-testid={`child-login-password-${child.user_id}`}>Set by your child</span>
                              )}
                            </div>
                            {child.login_password && (
                              <p className="text-xs text-[#3D5A80]">Your child will be asked to choose a new password the first time they sign in.</p>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Child's Classroom Section */}
                      {classroomInfo?.has_classroom && (
                        <div className="mt-4 pt-4 border-t border-[#1D3557]/20">
                          <div className="flex items-center gap-2 mb-2">
                            <School className="w-4 h-4 text-[#06D6A0]" />
                            <span className="font-bold text-[#1D3557] text-base">{child.name}&apos;s Classroom</span>
                          </div>
                          <div className="bg-[#06D6A0]/10 rounded-xl p-3 border-2 border-[#06D6A0]">
                            <p className="font-bold text-[#1D3557]">{classroomInfo.classroom?.name}</p>
                            <p className="text-sm text-[#3D5A80]">Teacher: {classroomInfo.teacher?.name}</p>
                            {classroomInfo.school && (
                              <p className="text-sm text-[#3D5A80]">School: {classroomInfo.school.name}</p>
                            )}
                          </div>
                          
                          {/* Announcements */}
                          {classroomInfo.announcements?.length > 0 && (
                            <div className="mt-3">
                              <div className="flex items-center gap-1 mb-2">
                                <Megaphone className="w-4 h-4 text-[#FFD23F]" />
                                <span className="text-sm font-medium text-[#3D5A80]">Announcements</span>
                              </div>
                              <div className="space-y-2 max-h-32 overflow-y-auto">
                                {classroomInfo.announcements.slice(0, 2).map((ann) => (
                                  <div key={ann.announcement_id} className="bg-[#FFD23F]/20 rounded-lg p-2 border border-[#FFD23F]">
                                    <p className="font-bold text-[#1D3557] text-sm">{ann.title}</p>
                                    <p className="text-xs text-[#3D5A80]">{ann.message}</p>
                                    <p className="text-xs text-[#3D5A80]/60 mt-1">
                                      {new Date(ann.created_at).toLocaleDateString()}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            
            </>
            )}
            {/* ===== END OVERVIEW, START CHORES ===== */}

            {parentSection === 'chores' && (
            <>
            <ChildFilter />
            {/* Rewards & Penalties Section */}
            <div className="mb-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-bold text-[#1D3557]" style={{ fontFamily: 'Fredoka' }}>
                  Rewards & Penalties
                </h2>
                <Dialog open={showRewardPenalty} onOpenChange={setShowRewardPenalty}>
                  <DialogTrigger asChild>
                    <button className="btn-secondary px-5 py-2.5 flex items-center gap-2 whitespace-nowrap" data-testid="add-reward-penalty-btn">
                      <Plus className="w-4 h-4" />
                      Quick Add
                    </button>
                  </DialogTrigger>
                  <DialogContent className="bg-white border-3 border-[#1D3557] rounded-3xl max-h-[90dvh] overflow-y-auto">
                    <DialogHeader>
                      <DialogTitle className="text-xl font-bold text-[#1D3557]" style={{ fontFamily: 'Fredoka' }}>
                        {rpForm.category === 'reward' ? '🌟 Give Reward' : rpForm.category === 'penalty' ? '⚠️ Apply Penalty' : '📋 Create Chore'}
                      </DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4 mt-4">
                      <div className="flex gap-2">
                        <button
                          onClick={() => setRpForm({...rpForm, category: 'reward'})}
                          data-testid="quick-add-tab-reward"
                          className={`flex-1 py-2 rounded-xl font-bold transition-colors ${
                            rpForm.category === 'reward' 
                              ? 'bg-[#06D6A0] text-white' 
                              : 'bg-gray-100 text-[#3D5A80] hover:bg-gray-200'
                          }`}
                        >
                          🌟 Reward
                        </button>
                        <button
                          onClick={() => setRpForm({...rpForm, category: 'penalty'})}
                          data-testid="quick-add-tab-penalty"
                          className={`flex-1 py-2 rounded-xl font-bold transition-colors ${
                            rpForm.category === 'penalty' 
                              ? 'bg-[#EE6C4D] text-white' 
                              : 'bg-gray-100 text-[#3D5A80] hover:bg-gray-200'
                          }`}
                        >
                          ⚠️ Penalty
                        </button>
                        <button
                          onClick={() => { setRpForm({...rpForm, category: 'chore'}); setChoreForm({...choreForm, child_id: rpForm.child_id || choreForm.child_id, frequency: ['once','daily','weekly'].includes(choreForm.frequency) ? choreForm.frequency : 'once'}); }}
                          data-testid="quick-add-tab-chore"
                          className={`flex-1 py-2 rounded-xl font-bold transition-colors ${
                            rpForm.category === 'chore' 
                              ? 'bg-[#3D5A80] text-white' 
                              : 'bg-gray-100 text-[#3D5A80] hover:bg-gray-200'
                          }`}
                        >
                          📋 Chore
                        </button>
                      </div>

                      {rpForm.category !== 'chore' ? (
                        <>
                          <div>
                            <label className="block text-sm font-bold text-[#1D3557] mb-1">Select Child *</label>
                            <Select value={rpForm.child_id} onValueChange={(v) => setRpForm({...rpForm, child_id: v})}>
                              <SelectTrigger className="border-3 border-[#1D3557]">
                                <SelectValue placeholder="Choose child" />
                              </SelectTrigger>
                              <SelectContent>
                                {dashboard?.children?.map(c => (
                                  <SelectItem key={c.user_id} value={c.user_id}>{c.name}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div>
                            <label className="block text-sm font-bold text-[#1D3557] mb-1">
                              {rpForm.category === 'reward' ? 'Reason for Reward *' : 'Reason for Penalty *'}
                            </label>
                            <Input 
                              placeholder={rpForm.category === 'reward' ? 'e.g., Reading a chapter' : 'e.g., Slamming the door'}
                              value={rpForm.title} 
                              onChange={(e) => setRpForm({...rpForm, title: e.target.value})} 
                              className="border-3 border-[#1D3557]" 
                            />
                          </div>
                          <div>
                            <label className="block text-sm font-bold text-[#1D3557] mb-1">Description (optional)</label>
                            <Textarea 
                              placeholder="Add more details..." 
                              value={rpForm.description} 
                              onChange={(e) => setRpForm({...rpForm, description: e.target.value})} 
                              className="border-3 border-[#1D3557]" 
                            />
                          </div>
                          <div>
                            <label className="block text-sm font-bold text-[#1D3557] mb-1">Amount (₹) *</label>
                            <Input 
                              type="number" 
                              min="1"
                              placeholder="Amount" 
                              value={rpForm.amount} 
                              onChange={(e) => setRpForm({...rpForm, amount: parseFloat(e.target.value) || 0})} 
                              className="border-3 border-[#1D3557]" 
                            />
                          </div>
                          <p className={`text-sm ${rpForm.category === 'reward' ? 'text-[#06D6A0]' : 'text-[#EE6C4D]'}`}>
                            {rpForm.category === 'reward' 
                              ? `🌟 This will ADD ₹${rpForm.amount || 0} to their spending wallet` 
                              : `⚠️ This will DEDUCT ₹${rpForm.amount || 0} from their spending wallet (can go negative)`
                            }
                          </p>
                          <button 
                            onClick={handleCreateRewardPenalty} 
                            className={`w-full py-3 rounded-xl font-bold text-white transition-colors ${
                              rpForm.category === 'reward' 
                                ? 'bg-[#06D6A0] hover:bg-[#05C090]' 
                                : 'bg-[#EE6C4D] hover:bg-[#DD5B3C]'
                            }`}
                            data-testid="submit-reward-penalty"
                          >
                            {rpForm.category === 'reward' ? '🌟 Give Reward' : '⚠️ Apply Penalty'}
                          </button>
                        </>
                      ) : (
                        <>
                          <div>
                            <label className="block text-sm font-bold text-[#1D3557] mb-1">Select Child *</label>
                            <Select value={choreForm.child_id} onValueChange={(v) => setChoreForm({...choreForm, child_id: v})}>
                              <SelectTrigger className="border-3 border-[#1D3557]">
                                <SelectValue placeholder="Choose a child" />
                              </SelectTrigger>
                              <SelectContent>
                                {dashboard?.children?.map((c) => (
                                  <SelectItem key={c.user_id} value={c.user_id}>{c.name}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div>
                            <label className="block text-sm font-bold text-[#1D3557] mb-1">Chore Title *</label>
                            <Input placeholder="e.g., Clean your room" value={choreForm.title} onChange={(e) => setChoreForm({...choreForm, title: e.target.value})} className="border-3 border-[#1D3557]" data-testid="quick-add-chore-title" />
                          </div>
                          <div>
                            <label className="block text-sm font-bold text-[#1D3557] mb-1">Description (Optional)</label>
                            <Textarea placeholder="Add more details about the chore" value={choreForm.description} onChange={(e) => setChoreForm({...choreForm, description: e.target.value})} className="border-3 border-[#1D3557]" />
                          </div>
                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <label className="block text-sm font-bold text-[#1D3557] mb-1">Reward ({choreForm.reward_type === 'xp' ? 'XP' : '₹'}) *</label>
                              <Input type="number" placeholder="Amount" value={choreForm.reward_amount} onChange={(e) => setChoreForm({...choreForm, reward_amount: parseFloat(e.target.value)})} className="border-3 border-[#1D3557]" data-testid="quick-add-chore-reward-amount" />
                            </div>
                            <div>
                              <label className="block text-sm font-bold text-[#1D3557] mb-1">Frequency *</label>
                              <Select value={choreForm.frequency} onValueChange={(v) => setChoreForm({...choreForm, frequency: v})}>
                                <SelectTrigger className="border-3 border-[#1D3557]"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="once">One-time</SelectItem>
                                  <SelectItem value="daily">Daily</SelectItem>
                                  <SelectItem value="weekly">Weekly</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                          <div>
                            <label className="block text-sm font-bold text-[#1D3557] mb-1">Reward Type *</label>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => setChoreForm({...choreForm, reward_type: 'money'})}
                                className={`flex-1 py-2 rounded-xl font-bold border-3 transition-colors ${choreForm.reward_type === 'money' ? 'bg-[#06D6A0] text-white border-[#1D3557]' : 'bg-white text-[#1D3557] border-[#1D3557]/30'}`}
                                data-testid="quick-add-reward-type-money"
                              >
                                ₹ Real Money
                              </button>
                              <button
                                type="button"
                                onClick={() => setChoreForm({...choreForm, reward_type: 'xp'})}
                                className={`flex-1 py-2 rounded-xl font-bold border-3 transition-colors ${choreForm.reward_type === 'xp' ? 'bg-[#EE6C4D] text-white border-[#1D3557]' : 'bg-white text-[#1D3557] border-[#1D3557]/30'}`}
                                data-testid="quick-add-reward-type-xp"
                              >
                                ⚡ XP
                              </button>
                            </div>
                            <p className="text-[11px] text-[#3D5A80] mt-1">
                              {choreForm.reward_type === 'xp' ? 'Goes to My XP — spendable in Store, Garden & more.' : 'Goes to My Wallet as real money you owe your child.'}
                            </p>
                          </div>
                          <p className="text-xs text-[#3D5A80]">Your child will need to complete this chore and request approval. You&apos;ll need to validate it before the reward is credited.</p>
                          <button onClick={handleCreateChore} className="btn-primary w-full py-3" data-testid="quick-add-submit-chore">Create Chore</button>
                        </>
                      )}
                    </div>
                  </DialogContent>
                </Dialog>
              </div>
              
              {/* Tabs */}
              <div className="flex gap-2 mb-4 overflow-x-auto pb-1 -mx-1 px-1 scrollbar-none">
                <button
                  onClick={() => setActiveRPTab('chores')}
                  className={`px-3 py-2 rounded-xl font-bold transition-colors whitespace-nowrap shrink-0 text-sm ${
                    activeRPTab === 'chores' 
                      ? 'bg-[#3D5A80] text-white' 
                      : 'bg-gray-100 text-[#3D5A80] hover:bg-gray-200'
                  }`}
                >
                  📋 Active Chores ({filteredChores.filter(c => c.status !== 'approved' && c.status !== 'completed').length})
                </button>
                <button
                  onClick={() => setActiveRPTab('rewards')}
                  className={`px-3 py-2 rounded-xl font-bold transition-colors whitespace-nowrap shrink-0 text-sm ${
                    activeRPTab === 'rewards' 
                      ? 'bg-[#06D6A0] text-white' 
                      : 'bg-gray-100 text-[#3D5A80] hover:bg-gray-200'
                  }`}
                >
                  🌟 Rewards ({filteredRecentRewards.length})
                </button>
                <button
                  onClick={() => setActiveRPTab('penalties')}
                  className={`px-3 py-2 rounded-xl font-bold transition-colors whitespace-nowrap shrink-0 text-sm ${
                    activeRPTab === 'penalties' 
                      ? 'bg-[#EE6C4D] text-white' 
                      : 'bg-gray-100 text-[#3D5A80] hover:bg-gray-200'
                  }`}
                >
                  ⚠️ Penalties ({filteredRecentPenalties.length})
                </button>
                <button
                  onClick={() => setActiveRPTab('history')}
                  className={`px-3 py-2 rounded-xl font-bold transition-colors whitespace-nowrap shrink-0 text-sm ${
                    activeRPTab === 'history' 
                      ? 'bg-[#9B5DE5] text-white' 
                      : 'bg-gray-100 text-[#3D5A80] hover:bg-gray-200'
                  }`}
                >
                  <History className="w-4 h-4 inline mr-1" />
                  History ({filteredChores.filter(c => c.status === 'approved' || c.status === 'completed').length + filteredHistoryRP.length})
                </button>
              </div>
              
              {/* Chores Tab - Active Only */}
              {activeRPTab === 'chores' && (
                <div className="space-y-3">
                  {filteredChores.filter(c => c.status !== 'approved' && c.status !== 'completed').length === 0 ? (
                    <p className="text-center text-[#3D5A80] py-4">No active chores. Create one using the button above!</p>
                  ) : (
                    filteredChores.filter(c => c.status !== 'approved' && c.status !== 'completed').map((chore) => {
                      const pendingRequest = choreRequests.find(r => r.chore_id === chore.chore_id && r.status === 'pending');
                      
                      return (
                        <div key={chore.chore_id} className={`card-playful p-4 ${pendingRequest ? 'border-2 border-[#FFD23F] bg-[#FFD23F]/10' : ''}`}>
                          <div className="flex items-center justify-between">
                            <div className="flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h4 className="font-bold text-[#1D3557]">{chore.title}</h4>
                                <span className="text-xs px-2 py-0.5 rounded-full bg-[#98C1D9]/30 text-[#3D5A80] font-bold">{(chore.child_name || '').split(' ')[0]}</span>
                                {pendingRequest ? (
                                  <span className="bg-[#06D6A0] text-white text-xs px-2 py-1 rounded-full font-bold">
                                    ✓ {chore.child_name} marked complete
                                  </span>
                                ) : chore.status === 'pending_approval' ? (
                                  <span className="bg-[#FFD23F] text-[#1D3557] text-xs px-2 py-1 rounded-full font-bold">
                                    ⏳ Awaiting Approval
                                  </span>
                                ) : (
                                  <span className="bg-[#3D5A80]/20 text-[#1D3557] text-xs px-2 py-1 rounded-full font-bold">
                                    📋 Active
                                  </span>
                                )}
                              </div>
                              <p className="text-sm text-[#3D5A80]">{chore.child_name} • +₹{chore.reward_amount} • {chore.frequency}</p>
                              
                              {chore.shopping_item_details && chore.shopping_item_details.length > 0 && (
                                <div className="mt-2 bg-[#E0FBFC] rounded-lg p-2">
                                  <p className="text-xs font-bold text-[#3D5A80] mb-1">🛒 Shopping List:</p>
                                  <ul className="text-xs text-[#1D3557] space-y-0.5">
                                    {chore.shopping_item_details.map((item, idx) => (
                                      <li key={idx} className={item.purchased ? 'line-through text-[#06D6A0]' : ''}>
                                        • {item.item_name} × {item.quantity} {item.purchased && '✓'}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              {pendingRequest ? (
                                <>
                                  <button 
                                    onClick={() => handleValidateChore(pendingRequest.request_id, 'approve')}
                                    className="p-2 bg-[#06D6A0] hover:bg-[#05C090] rounded-lg text-white"
                                    title="Approve - Money will be credited"
                                  >
                                    <Check className="w-5 h-5" />
                                  </button>
                                  <button 
                                    onClick={() => handleValidateChore(pendingRequest.request_id, 'reject')}
                                    className="p-2 bg-[#EE6C4D] hover:bg-[#DD5B3C] rounded-lg text-white"
                                    title="Reject - Ask to try again"
                                  >
                                    <X className="w-5 h-5" />
                                  </button>
                                </>
                              ) : (
                                <button onClick={() => handleDeleteChore(chore.chore_id)} className="p-2 hover:bg-[#EE6C4D]/20 rounded-lg">
                                  <Trash2 className="w-4 h-4 text-[#EE6C4D]" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
              
              {/* Rewards Tab */}
              {activeRPTab === 'rewards' && (
                <div className="space-y-3">
                  {filteredRecentRewards.length === 0 ? (
                    <p className="text-center text-[#3D5A80] py-4">No recent rewards. Use &quot;Quick Reward/Penalty&quot; to give one!</p>
                  ) : (
                    filteredRecentRewards.map((record) => (
                      <div key={record.record_id} className="card-playful p-4 border-l-4 border-[#06D6A0]">
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-lg">🌟</span>
                              <h4 className="font-bold text-[#1D3557]">{record.title}</h4>
                              <span className="text-xs px-2 py-0.5 rounded-full bg-[#06D6A0]/20 text-[#1D3557] font-bold">{(record.child_name || dashboard?.children?.find(c => c.user_id === record.child_id)?.name || 'Child').split(' ')[0]}</span>
                            </div>
                            <p className="text-sm text-[#3D5A80]">
                              <span className="text-[#06D6A0] font-bold">+₹{Math.abs(record.amount)}</span>
                            </p>
                            {record.description && <p className="text-xs text-[#3D5A80] mt-1">{record.description}</p>}
                            <p className="text-xs text-[#98C1D9] mt-1">{new Date(record.created_at).toLocaleDateString()}</p>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
              
              {/* Penalties Tab */}
              {activeRPTab === 'penalties' && (
                <div className="space-y-3">
                  {filteredRecentPenalties.length === 0 ? (
                    <p className="text-center text-[#3D5A80] py-4">No recent penalties.</p>
                  ) : (
                    filteredRecentPenalties.map((record) => (
                      <div key={record.record_id} className="card-playful p-4 border-l-4 border-[#EE6C4D]">
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-lg">⚠️</span>
                              <h4 className="font-bold text-[#1D3557]">{record.title}</h4>
                              <span className="text-xs px-2 py-0.5 rounded-full bg-[#EE6C4D]/20 text-[#1D3557] font-bold">{(record.child_name || dashboard?.children?.find(c => c.user_id === record.child_id)?.name || 'Child').split(' ')[0]}</span>
                            </div>
                            <p className="text-sm text-[#3D5A80]">
                              <span className="text-[#EE6C4D] font-bold">-₹{Math.abs(record.amount)}</span>
                            </p>
                            {record.description && <p className="text-xs text-[#3D5A80] mt-1">{record.description}</p>}
                            <p className="text-xs text-[#98C1D9] mt-1">{new Date(record.created_at).toLocaleDateString()}</p>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
              
              {/* History Tab - Completed Chores */}
              {activeRPTab === 'history' && (
                <div className="space-y-3">
                  <h3 className="text-lg font-bold text-[#1D3557] mb-3">Completed Chores</h3>
                  {filteredChores.filter(c => c.status === 'approved' || c.status === 'completed').length === 0 ? (
                    <p className="text-center text-[#3D5A80] py-4">No completed chores yet.</p>
                  ) : (
                    filteredChores.filter(c => c.status === 'approved' || c.status === 'completed').map((chore) => (
                      <div key={chore.chore_id} className="card-playful p-4 opacity-80 bg-[#06D6A0]/10 border-l-4 border-[#06D6A0]">
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-lg">✅</span>
                              <h4 className="font-bold text-[#1D3557] line-through">{chore.title}</h4>
                              <span className="text-xs px-2 py-0.5 rounded-full bg-[#06D6A0]/20 text-[#1D3557] font-bold">{(chore.child_name || '').split(' ')[0]}</span>
                            </div>
                            <p className="text-sm text-[#3D5A80]">
                              {chore.child_name} • <span className="text-[#06D6A0] font-bold">+₹{chore.reward_amount}</span> earned
                            </p>
                            <p className="text-xs text-[#98C1D9] mt-1">Completed • {chore.frequency}</p>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                  
                  <h3 className="text-lg font-bold text-[#1D3557] mb-3 mt-6">Reward & Penalty History</h3>
                  {filteredHistoryRP.length === 0 ? (
                    <p className="text-center text-[#3D5A80] py-4">No rewards or penalties older than 3 days.</p>
                  ) : (
                    filteredHistoryRP.map((record) => (
                      <div 
                        key={record.record_id} 
                        className={`card-playful p-4 opacity-80 border-l-4 ${
                          record.category === 'reward' ? 'border-[#06D6A0] bg-[#06D6A0]/10' : 'border-[#EE6C4D] bg-[#EE6C4D]/10'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-lg">{record.category === 'reward' ? '🌟' : '⚠️'}</span>
                              <h4 className="font-bold text-[#1D3557]">{record.title}</h4>
                            </div>
                            <p className="text-sm text-[#3D5A80]">
                              {dashboard?.children?.find(c => c.user_id === record.child_id)?.name || 'Child'} • 
                              <span className={record.category === 'reward' ? 'text-[#06D6A0] font-bold' : 'text-[#EE6C4D] font-bold'}>
                                {record.category === 'reward' ? '+' : '-'}₹{Math.abs(record.amount)}
                              </span>
                            </p>
                            {record.description && <p className="text-xs text-[#3D5A80] mt-1">{record.description}</p>}
                            <p className="text-xs text-[#98C1D9] mt-1">{new Date(record.created_at).toLocaleDateString()}</p>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
            </>
            )}
            {/* ===== END CHORES, START MONEY & GOALS ===== */}

            {parentSection === 'savings' && (
            <>
            <ChildFilter />

            {/* Send Money — Gift or Allowance */}
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold text-[#1D3557]" style={{ fontFamily: 'Fredoka' }}>Money &amp; Goals</h2>
              <div className="flex items-center gap-2">
              <button onClick={() => setShowSavingsGoal(true)} className="btn-secondary px-5 py-2.5 flex items-center gap-2 whitespace-nowrap" data-testid="savings-goal-btn">
                <Wallet className="w-4 h-4" />
                Savings Goal
              </button>
              <Dialog open={showSendMoney} onOpenChange={setShowSendMoney}>
                <DialogTrigger asChild>
                  <button className="btn-secondary px-5 py-2.5 flex items-center gap-2 whitespace-nowrap" data-testid="send-money-btn">
                    <Gift className="w-4 h-4" />
                    Send Money
                  </button>
                </DialogTrigger>
                <DialogContent className="bg-white border-3 border-[#1D3557] rounded-3xl max-h-[90dvh] overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle className="text-xl font-bold text-[#1D3557]" style={{ fontFamily: 'Fredoka' }}>
                      {sendMoneyTab === 'gift' ? '🎁 Give Money' : '📅 Set Up Allowance'}
                    </DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4 mt-4">
                    <div className="flex gap-2">
                      <button
                        onClick={() => setSendMoneyTab('gift')}
                        data-testid="send-money-tab-gift"
                        className={`flex-1 py-2 rounded-xl font-bold transition-colors ${
                          sendMoneyTab === 'gift' ? 'bg-[#FFD23F] text-[#1D3557]' : 'bg-gray-100 text-[#3D5A80] hover:bg-gray-200'
                        }`}
                      >
                        🎁 Gift Money
                      </button>
                      <button
                        onClick={() => setSendMoneyTab('allowance')}
                        data-testid="send-money-tab-allowance"
                        className={`flex-1 py-2 rounded-xl font-bold transition-colors ${
                          sendMoneyTab === 'allowance' ? 'bg-[#9B5DE5] text-white' : 'bg-gray-100 text-[#3D5A80] hover:bg-gray-200'
                        }`}
                      >
                        📅 Allowance
                      </button>
                    </div>

                    {sendMoneyTab === 'gift' ? (
                      <>
                        <div>
                          <label className="block text-sm font-bold text-[#1D3557] mb-1">Select Child *</label>
                          <Select value={giveMoneyForm.child_id} onValueChange={(v) => setGiveMoneyForm({...giveMoneyForm, child_id: v})}>
                            <SelectTrigger className="border-3 border-[#1D3557]"><SelectValue placeholder="Choose a child" /></SelectTrigger>
                            <SelectContent>
                              {dashboard?.children?.map((c) => (
                                <SelectItem key={c.user_id} value={c.user_id}>{c.name}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <label className="block text-sm font-bold text-[#1D3557] mb-1">Amount (₹) *</label>
                          <Input type="number" placeholder="Enter amount in Rupees" value={giveMoneyForm.amount} onChange={(e) => setGiveMoneyForm({...giveMoneyForm, amount: parseFloat(e.target.value)})} className="border-3 border-[#1D3557]" data-testid="send-money-gift-amount" />
                        </div>
                        <div>
                          <label className="block text-sm font-bold text-[#1D3557] mb-1">Reason (Optional)</label>
                          <Input placeholder="e.g., Birthday gift, Good grades" value={giveMoneyForm.reason} onChange={(e) => setGiveMoneyForm({...giveMoneyForm, reason: e.target.value})} className="border-3 border-[#1D3557]" />
                        </div>
                        <button onClick={handleGiveMoney} className="btn-primary w-full py-3" data-testid="send-money-submit-gift">Give Money</button>
                      </>
                    ) : (
                      <>
                        <div>
                          <label className="block text-sm font-bold text-[#1D3557] mb-1">Select Child *</label>
                          <Select value={allowanceForm.child_id} onValueChange={(v) => setAllowanceForm({...allowanceForm, child_id: v})}>
                            <SelectTrigger className="border-3 border-[#1D3557]"><SelectValue placeholder="Choose a child" /></SelectTrigger>
                            <SelectContent>
                              {dashboard?.children?.map((c) => (
                                <SelectItem key={c.user_id} value={c.user_id}>{c.name}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <label className="block text-sm font-bold text-[#1D3557] mb-1">Allowance Amount (₹) *</label>
                          <Input type="number" placeholder="Enter amount per period" value={allowanceForm.amount} onChange={(e) => setAllowanceForm({...allowanceForm, amount: parseFloat(e.target.value)})} className="border-3 border-[#1D3557]" data-testid="send-money-allowance-amount" />
                        </div>
                        <div>
                          <label className="block text-sm font-bold text-[#1D3557] mb-1">Frequency *</label>
                          <Select value={allowanceForm.frequency} onValueChange={(v) => setAllowanceForm({...allowanceForm, frequency: v})}>
                            <SelectTrigger className="border-3 border-[#1D3557]"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="weekly">Weekly</SelectItem>
                              <SelectItem value="biweekly">Bi-weekly</SelectItem>
                              <SelectItem value="monthly">Monthly</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <button onClick={handleSetAllowance} className="btn-primary w-full py-3" data-testid="send-money-submit-allowance">Set Allowance</button>
                      </>
                    )}
                  </div>
                </DialogContent>
              </Dialog>
              </div>
            </div>

            {/* Allowances */}
            {filteredAllowances.length > 0 && (
              <>
                <h2 className="text-xl font-bold text-[#1D3557] mb-4" style={{ fontFamily: 'Fredoka' }}>Active Allowances</h2>
                <div className="space-y-3 mb-6">
                  {filteredAllowances.map((allowance) => {
                    const allowanceChildName = allowance.child_name || dashboard?.children?.find(c => c.user_id === allowance.child_id)?.name || 'Child';
                    return (
                    <div key={allowance.allowance_id} className="card-playful p-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="font-bold text-[#1D3557]">{allowanceChildName}</h4>
                            <span className="text-xs px-2 py-0.5 rounded-full bg-[#FFD23F]/30 text-[#1D3557] font-bold capitalize">{allowance.frequency}</span>
                          </div>
                          <p className="text-sm text-[#3D5A80]">₹{allowance.amount} {allowance.frequency}{allowance.next_date ? ` • Next: ${allowance.next_date}` : ''}</p>
                        </div>
                        <button onClick={() => handleCancelAllowance(allowance.allowance_id)} className="text-[#EE6C4D] text-sm hover:underline">
                          Cancel
                        </button>
                      </div>
                    </div>
                    );
                  })}
                </div>
              </>
            )}
            
            {/* Savings Goals */}
            {filteredGoals.length > 0 && (
              <>
                <h2 className="text-xl font-bold text-[#1D3557] mb-4" style={{ fontFamily: 'Fredoka' }}>Savings Goals</h2>
                <div className="space-y-3">
                  {filteredGoals.map((goal) => (
                    <div key={goal.goal_id} className="card-playful p-4">
                      <div className="flex items-center justify-between mb-2">
                        <div>
                          <h4 className="font-bold text-[#1D3557]">{goal.title}</h4>
                          <p className="text-sm text-[#3D5A80]">
                            {goal.child_name} • Created by {goal.created_by || 'Parent'}
                          </p>
                          {goal.deadline && (
                            <p className="text-xs text-[#3D5A80]">
                              📅 Target: {new Date(goal.deadline).toLocaleDateString()}
                            </p>
                          )}
                        </div>
                        <div className="text-right">
                          <span className={`font-bold ${goal.completed ? 'text-[#06D6A0]' : 'text-[#1D3557]'}`}>
                            ₹{goal.current_amount || 0}/₹{goal.target_amount}
                          </span>
                          {!goal.completed && goal.amount_to_go > 0 && (
                            <p className="text-xs text-[#3D5A80]">₹{goal.amount_to_go} to go</p>
                          )}
                        </div>
                      </div>
                      <Progress value={goal.progress_percent || (goal.current_amount / goal.target_amount) * 100} className="h-2" />
                      {goal.completed && <p className="text-xs text-[#06D6A0] mt-1">✓ Goal reached!</p>}
                    </div>
                  ))}
                </div>
              </>
            )}
            </>
            )}
            {/* ===== END SAVINGS, START JOBS ===== */}

            {parentSection === 'jobs' && (
            <>
            <ChildFilter />
            {/* Job Guide Button */}
            <div className="mt-4 mb-2 flex items-center gap-3">
              <button
                data-testid="toggle-job-guide"
                onClick={() => setShowJobGuide(true)}
                className="px-4 py-2 rounded-xl font-bold flex items-center gap-2 transition-all bg-[#1D3557] text-white hover:bg-[#152A45] shadow-md"
              >
                <BookOpen className="w-4 h-4" /> Parent&apos;s Guide to Jobs
              </button>
            </div>
            <JobGuideDialog
              open={showJobGuide}
              onClose={() => setShowJobGuide(false)}
              guideText={parentGuide}
              pageAudios={parentGuidePageAudios}
              theme="light"
              title="Parent's Guide to Jobs"
            />
            {/* My Jobs Section */}
            {filteredJobs.length > 0 ? (
              <>
                <div className="flex items-center gap-3 mb-4 mt-6">
                  <div className="w-10 h-10 bg-[#3D5A80] rounded-xl flex items-center justify-center">
                    <Briefcase className="w-5 h-5 text-white" />
                  </div>
                  <h2 className="text-xl font-bold text-[#1D3557]" style={{ fontFamily: 'Fredoka' }}>
                    Children&apos;s Jobs
                  </h2>
                </div>
                
                {/* Pending Jobs - Need Approval */}
                {filteredJobs.filter(j => j.status === 'pending').length > 0 && (
                  <div className="mb-4">
                    <h3 className="text-base font-semibold text-[#1D3557] mb-3 flex items-center gap-2">
                      <Clock className="w-4 h-4 text-[#FFD23F]" />
                      Pending Approval
                    </h3>
                    <div className="space-y-3">
                      {filteredJobs.filter(j => j.status === 'pending').map(job => (
                        <div key={job.job_id} className="card-playful p-4 border-l-4 border-[#FFD23F]" data-testid={`parent-job-${job.job_id}`}>
                          <div className="flex items-start gap-3">
                            <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${job.job_type === 'family' ? 'bg-[#E0FBFC]' : 'bg-[#FFD23F]/30'}`}>
                              {job.job_type === 'family' ? <Heart className="w-5 h-5 text-[#EE6C4D]" /> : <Briefcase className="w-5 h-5 text-[#1D3557]" />}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap mb-1">
                                <span className="font-bold text-[#1D3557]">{job.activity}</span>
                                <span className={`text-xs px-2 py-0.5 rounded-full font-bold ${job.job_type === 'family' ? 'bg-[#EE6C4D]/20 text-[#EE6C4D]' : 'bg-[#FFD23F]/40 text-[#1D3557]'}`}>
                                  {job.job_type === 'family' ? 'Family Job' : 'Payday Job'}
                                </span>
                              </div>
                              <p className="text-sm text-[#3D5A80]">
                                <span className="font-medium">{job.child_name}</span> · {FREQUENCIES_MAP[job.frequency] || job.frequency}
                              </p>
                            </div>
                            <div className="flex gap-2 flex-shrink-0">
                              {job.job_type === 'payday' ? (
                                <Button
                                  size="sm"
                                  className="bg-[#06D6A0] hover:bg-[#05C493] text-white"
                                  onClick={() => { setShowApproveJob(job); setApproveJobForm({ payment_amount: 10, payment_type: 'digital', reminder_day: 'sunday' }); }}
                                  data-testid={`approve-job-${job.job_id}`}
                                >
                                  <Check className="w-4 h-4 mr-1" /> Set Pay
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  className="bg-[#06D6A0] hover:bg-[#05C493] text-white"
                                  onClick={() => handleApproveJob(job)}
                                  data-testid={`approve-job-${job.job_id}`}
                                >
                                  <Check className="w-4 h-4 mr-1" /> Approve
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="outline"
                                className="border-[#EE6C4D] text-[#EE6C4D] hover:bg-[#EE6C4D]/10"
                                onClick={() => handleRejectJob(job.job_id)}
                                data-testid={`reject-job-${job.job_id}`}
                              >
                                <X className="w-4 h-4" />
                              </Button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                
                {/* Approved Jobs */}
                {filteredJobs.filter(j => j.status === 'approved').length > 0 && (
                  <div className="mb-4">
                    <h3 className="text-base font-semibold text-[#1D3557] mb-3 flex items-center gap-2">
                      <CheckCircle className="w-4 h-4 text-[#06D6A0]" />
                      Active Jobs
                    </h3>
                    <div className="space-y-3">
                      {filteredJobs.filter(j => j.status === 'approved').map(job => (
                        <div key={job.job_id} className="card-playful p-4 border-l-4 border-[#06D6A0]" data-testid={`parent-job-${job.job_id}`}>
                          <div className="flex items-start gap-3">
                            <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${job.job_type === 'family' ? 'bg-[#E0FBFC]' : 'bg-[#FFD23F]/30'}`}>
                              {job.job_type === 'family' ? <Heart className="w-5 h-5 text-[#EE6C4D]" /> : <Briefcase className="w-5 h-5 text-[#1D3557]" />}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap mb-1">
                                <span className="font-bold text-[#1D3557]">{job.activity}</span>
                                <span className={`text-xs px-2 py-0.5 rounded-full font-bold ${job.job_type === 'family' ? 'bg-[#EE6C4D]/20 text-[#EE6C4D]' : 'bg-[#FFD23F]/40 text-[#1D3557]'}`}>
                                  {job.job_type === 'family' ? 'Family Job' : 'Payday Job'}
                                </span>
                              </div>
                              <p className="text-sm text-[#3D5A80]">
                                <span className="font-medium">{job.child_name}</span> · {FREQUENCIES_MAP[job.frequency] || job.frequency}
                              </p>
                              {job.job_type === 'payday' && job.payment_amount > 0 && (
                                <div className="flex items-center gap-3 mt-2 text-sm">
                                  <span className="text-[#06D6A0] font-bold flex items-center gap-1">
                                    ₹{job.payment_amount}/week
                                  </span>
                                  <span className="text-[#3D5A80] flex items-center gap-1">
                                    {job.payment_type === 'digital' ? <CreditCard className="w-3 h-3" /> : <Banknote className="w-3 h-3" />}
                                    {job.payment_type === 'digital' ? 'Digital' : 'Cash'}
                                  </span>
                                  {job.reminder_day && (
                                    <span className="text-[#3D5A80] flex items-center gap-1">
                                      <Calendar className="w-3 h-3" /> {DAYS_MAP[job.reminder_day] || job.reminder_day}
                                    </span>
                                  )}
                                  {job.last_paid_at && (
                                    <span className="text-xs text-[#3D5A80]">
                                      Last paid: {new Date(job.last_paid_at).toLocaleDateString()}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                            {job.job_type === 'payday' && job.payment_amount > 0 && (
                              <Button
                                size="sm"
                                className="bg-[#06D6A0] hover:bg-[#05C493] text-white flex-shrink-0"
                                onClick={() => handlePayJob(job)}
                                data-testid={`pay-job-${job.job_id}`}
                              >
                                Pay ₹{job.payment_amount}
                              </Button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              
              {/* Approve Payday Job Dialog */}
              <Dialog open={!!showApproveJob} onOpenChange={(open) => { if (!open) setShowApproveJob(null); }}>
                <DialogContent className="bg-white border-3 border-[#1D3557] rounded-3xl max-h-[90dvh] overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle className="text-xl font-bold text-[#1D3557]" style={{ fontFamily: 'Fredoka' }}>
                      Set Payment for &quot;{showApproveJob?.activity}&quot;
                  </DialogTitle>
                </DialogHeader>
                <div className="space-y-4 mt-4">
                  <p className="text-sm text-[#3D5A80]">
                    {showApproveJob?.child_name} wants to do this job: <strong>{showApproveJob?.activity}</strong> ({FREQUENCIES_MAP[showApproveJob?.frequency] || showApproveJob?.frequency})
                  </p>
                  <div>
                    <label className="block text-sm font-bold text-[#1D3557] mb-1">Weekly Payment Amount (₹)</label>
                    <Input
                      type="number"
                      min="1"
                      value={approveJobForm.payment_amount}
                      onChange={(e) => setApproveJobForm(f => ({ ...f, payment_amount: parseInt(e.target.value) || 0 }))}
                      className="border-3 border-[#1D3557]"
                      data-testid="job-payment-amount"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-[#1D3557] mb-1">Payment Method</label>
                    <Select value={approveJobForm.payment_type} onValueChange={(v) => setApproveJobForm(f => ({ ...f, payment_type: v }))}>
                      <SelectTrigger className="border-3 border-[#1D3557]" data-testid="job-payment-type">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="digital">Digital (My XP)</SelectItem>
                        <SelectItem value="physical">Cash (Physical)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-[#1D3557] mb-1">Weekly Review Day</label>
                    <Select value={approveJobForm.reminder_day} onValueChange={(v) => setApproveJobForm(f => ({ ...f, reminder_day: v }))}>
                      <SelectTrigger className="border-3 border-[#1D3557]" data-testid="job-reminder-day">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(DAYS_MAP).map(([val, label]) => (
                          <SelectItem key={val} value={val}>{label === 'Mon' ? 'Monday' : label === 'Tue' ? 'Tuesday' : label === 'Wed' ? 'Wednesday' : label === 'Thu' ? 'Thursday' : label === 'Fri' ? 'Friday' : label === 'Sat' ? 'Saturday' : 'Sunday'}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-[#3D5A80] mt-1">You'll be reminded to discuss and pay on this day</p>
                  </div>
                  <div className="flex gap-3">
                    <Button variant="outline" className="flex-1" onClick={() => setShowApproveJob(null)}>Cancel</Button>
                    <Button
                      className="flex-1 bg-[#06D6A0] hover:bg-[#05C493] text-white"
                      onClick={() => handleApproveJob(showApproveJob)}
                      disabled={approveJobForm.payment_amount <= 0}
                      data-testid="confirm-approve-job"
                    >
                      Approve & Set Pay
                    </Button>
                  </div>
                </div>
              </DialogContent>
            </Dialog>
              </>
            ) : (
              <div className="card-playful p-8 text-center">
                <Briefcase className="w-12 h-12 mx-auto text-[#98C1D9] mb-3" />
                <h3 className="text-lg font-bold text-[#1D3557] mb-1">No Jobs Yet</h3>
                <p className="text-sm text-[#3D5A80]">When your children add jobs from their dashboard, they&apos;ll appear here for your approval.</p>
              </div>
            )}
            </>
            )}

          </>
        ) : (
          <>
            {/* Child Progress View */}
            <button 
              onClick={() => { setSelectedChild(null); setChildProgress(null); }}
              className="text-[#3D5A80] mb-4 flex items-center gap-2 hover:text-[#1D3557]"
            >
              <ChevronLeft className="w-4 h-4" /> Back
            </button>
            
            {childProgress && (
              <>
                <div className="card-playful p-6 mb-6 bg-gradient-to-r from-[#06D6A0] to-[#42E8B3] text-white">
                  <div className="flex items-center gap-4">
                    <img 
                      src={childProgress.child.picture || getDefaultAvatar('child', childProgress.child.name)} 
                      alt={childProgress.child.name}
                      className="w-16 h-16 rounded-full border-3 border-white"
                    />
                    <div>
                      <h2 className="text-2xl font-bold" style={{ fontFamily: 'Fredoka' }}>{childProgress.child.name}</h2>
                      <p className="opacity-90">🔥 {childProgress.streak} day streak</p>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3 mb-6">
                  {childProgress.wallet.map((acc) => (
                    <div key={acc.type} className="card-playful p-4 text-center">
                      <p className="text-lg font-bold text-[#1D3557]">₹{acc.balance.toFixed(0)}</p>
                      <p className="text-xs text-[#3D5A80] capitalize">{acc.type}</p>
                    </div>
                  ))}
                </div>
                <div className="card-playful p-4 mb-6">
                  <h3 className="font-bold text-[#1D3557] mb-3" style={{ fontFamily: 'Fredoka' }}>Learning Progress</h3>
                  {childProgress.topic_progress.map((topic) => (
                    <div key={topic.topic} className="mb-3">
                      <div className="flex justify-between text-sm mb-1">
                        <span className="text-[#3D5A80]">{topic.topic}</span>
                        <span className="font-bold text-[#1D3557]">{topic.completion}%</span>
                      </div>
                      <div className="w-full bg-gray-200 rounded-full h-2">
                        <div className="bg-[#06D6A0] h-2 rounded-full" style={{ width: `${topic.completion}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="card-playful p-4">
                  {childProgress.transactions.length === 0 ? (
                    <p className="text-[#3D5A80] text-center">No recent activity</p>
                  ) : (
                    <div className="space-y-2">
                      {childProgress.transactions.slice(0, 5).map((tx) => (
                        <div key={tx.transaction_id} className="flex items-center justify-between py-2 border-b border-[#1D3557]/10 last:border-0">
                          <span className="text-sm text-[#3D5A80]">{tx.description}</span>
                          <span className={`font-bold ${tx.to_account ? 'text-[#06D6A0]' : 'text-[#EE6C4D]'}`}>
                            {tx.to_account ? '+' : '-'}₹{tx.amount.toFixed(0)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </>
        )}
        
        <Dialog open={!!showChildInsights} onOpenChange={() => { setShowChildInsights(null); setChildInsights(null); }}>
          <DialogContent className="bg-white border-3 border-[#1D3557] rounded-3xl max-w-4xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-xl font-bold text-[#1D3557] flex items-center gap-3" style={{ fontFamily: 'Fredoka' }}>
                <img 
                  src={showChildInsights?.picture || getDefaultAvatar('child', showChildInsights?.name)} 
                  alt="" 
                  className="w-10 h-10 rounded-full border-2 border-[#1D3557]"
                />
                {showChildInsights?.name}&apos;s Insights
              </DialogTitle>
            </DialogHeader>
            
            {insightsLoading ? (
              <div className="flex items-center justify-center py-12">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#1D3557]"></div>
                <span className="ml-3 text-[#3D5A80]">Loading insights...</span>
              </div>
            ) : childInsights ? (
              <div className="space-y-6 mt-4">
                {/* Quick Stats Row */}
                <div className="grid grid-cols-4 gap-3">
                  <div className="bg-[#FFD23F]/20 rounded-xl p-3 text-center">
                    <p className="text-2xl font-bold text-[#1D3557]">₹{childInsights.wallet?.total_balance?.toFixed(0)}</p>
                    <p className="text-xs text-[#3D5A80]">Total Balance</p>
                    {(childInsights.wallet?.coinquest_balance !== undefined || childInsights.wallet?.my_wallet_balance !== undefined) && (
                      <p className="text-[10px] text-[#3D5A80] mt-1">
                        ⚡ {Number(childInsights.wallet?.coinquest_balance || 0).toFixed(0)} XP · ₹{Number(childInsights.wallet?.my_wallet_balance || 0).toFixed(0)}
                      </p>
                    )}
                  </div>
                  <div className="bg-[#06D6A0]/20 rounded-xl p-3 text-center">
                    <p className="text-2xl font-bold text-[#1D3557]">
                      {childInsights.learning?.lessons_completed || 0}
                      {childInsights.learning?.total_lessons ? <span className="text-base text-[#3D5A80]">/{childInsights.learning.total_lessons}</span> : null}
                    </p>
                    <p className="text-xs text-[#3D5A80]">Lessons</p>
                    {childInsights.learning?.total_topics ? (
                      <p className="text-[10px] text-[#3D5A80] mt-1">
                        {childInsights.learning.topics_completed || 0}/{childInsights.learning.total_topics} topics · {childInsights.learning.subtopics_completed || 0}/{childInsights.learning.total_subtopics || 0} subtopics
                      </p>
                    ) : null}
                  </div>
                  <div className="bg-[#EE6C4D]/20 rounded-xl p-3 text-center">
                    <p className="text-2xl font-bold text-[#1D3557]">{childInsights.learning?.current_streak ?? childInsights.child?.streak_count ?? 0}</p>
                    <p className="text-xs text-[#3D5A80]">Day Streak</p>
                    {childInsights.learning?.longest_streak ? (
                      <p className="text-[10px] text-[#3D5A80] mt-1">best: {childInsights.learning.longest_streak}</p>
                    ) : null}
                  </div>
                  <div className="bg-[#3D5A80]/20 rounded-xl p-3 text-center">
                    <p className="text-2xl font-bold text-[#1D3557]">{childInsights.achievements?.badges_earned || 0}</p>
                    <p className="text-xs text-[#3D5A80]">Badges</p>
                  </div>
                </div>

                {/* Grade & Investment Info */}
                <div className="bg-[#98C1D9]/20 rounded-xl p-3 flex items-center justify-between">
                  <span className="text-[#1D3557] font-medium">Level: {gradeLabels[childInsights.child?.grade] || 'Unknown'}</span>
                  <span className="text-[#3D5A80] text-sm">
                    {childInsights.investment_type === 'garden' && '🌱 Money Garden available'}
                    {childInsights.investment_type === 'stocks' && '📈 Stock Market available'}
                    {!childInsights.investment_type && '📚 Learning focus (no investments yet)'}
                  </span>
                </div>

                {/* Money Jars - Balance & Spent */}
                <div className="bg-gradient-to-r from-[#FFD23F]/10 to-[#FFEB99]/10 rounded-xl p-4 border-2 border-[#FFD23F]/30">
                  <h4 className="font-bold text-[#1D3557] mb-3 flex items-center gap-2">
                    <Wallet className="w-5 h-5" /> Money Jars (Balance / Spent)
                  </h4>
                  <div className="grid grid-cols-4 gap-3">
                    {childInsights.wallet?.accounts?.filter((acc) => !(
                      acc.account_type === 'investing' && !childInsights.investment_type
                    )).map((acc) => {
                      const isSavings = acc.account_type === 'savings';
                      const savedInGoals = childInsights.wallet?.savings_in_goals || 0;
                      
                      return (
                        <div key={acc.account_type} className="bg-white rounded-lg p-3 border border-[#1D3557]/10">
                          <p className="text-xs text-[#3D5A80] capitalize mb-1">{acc.account_type}</p>
                          <p className="text-lg font-bold text-[#1D3557]">₹{acc.balance?.toFixed(0)}</p>
                          <p className="text-xs text-[#3D5A80]">available</p>
                          {isSavings ? (
                            <p className="text-xs mt-1">
                              <span className="text-green-600 font-medium">₹{savedInGoals?.toFixed(0)}</span>
                              <span className="text-[#3D5A80]"> in goals</span>
                            </p>
                          ) : (
                            <p className="text-xs mt-1">
                              <span className="text-red-500 font-medium">₹{acc.spent?.toFixed(0) || 0}</span>
                              <span className="text-[#3D5A80]"> spent</span>
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  
                  {/* Savings Goals Detail */}
                  {childInsights.wallet?.savings_goals?.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-[#1D3557]/10">
                      <p className="text-sm font-medium text-[#1D3557] mb-2">Savings Goals:</p>
                      <div className="space-y-2">
                        {childInsights.wallet.savings_goals.map((goal, i) => (
                          <div key={i} className="flex items-center justify-between text-sm bg-white rounded-lg p-2">
                            <span className="text-[#3D5A80]">{goal.title}</span>
                            <span className={goal.completed ? 'text-green-600' : 'text-[#1D3557]'}>
                              ₹{goal.current} / ₹{goal.target} {goal.completed && '✓'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  
                  <div className="mt-3 pt-3 border-t border-[#1D3557]/10 grid grid-cols-2 gap-4 text-sm">
                    <div className="flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-green-500" />
                      <span className="text-[#3D5A80]">Total Earned: </span>
                      <span className="font-bold text-green-600">₹{childInsights.transactions?.total_earned?.toFixed(0)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <TrendingDown className="w-4 h-4 text-red-500" />
                      <span className="text-[#3D5A80]">Total Spent: </span>
                      <span className="font-bold text-red-600">₹{childInsights.transactions?.total_spent?.toFixed(0)}</span>
                    </div>
                  </div>
                  
                  {/* Recent Activity - sorted newest first (showing 7 items) */}
                  {childInsights.transactions?.recent?.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-[#1D3557]/10">
                      <div className="flex items-center justify-between mb-2">
                        <h5 className="font-bold text-[#1D3557] text-sm">Recent Activity:</h5>
                        <button
                          onClick={() => {
                            setShowAllTransactions(true);
                            setTransactionsPage(1);
                            setTransactionsDateFilter('all');
                          }}
                          className="text-xs text-[#3D5A80] hover:text-[#1D3557] flex items-center gap-1 underline"
                          data-testid="view-all-transactions-btn"
                        >
                          View All <ChevronRight className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="space-y-1 max-h-48 overflow-y-auto">
                        {[...childInsights.transactions.recent]
                          .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
                          .slice(0, 7)
                          .map((tx, i) => (
                          <div key={i} className="flex items-center justify-between text-xs bg-white rounded p-2">
                            <div className="flex flex-col">
                              <span className="text-[#3D5A80] truncate max-w-[180px]">{tx.description || tx.transaction_type}</span>
                              <span className="text-[#98C1D9] text-[10px]">
                                {tx.created_at ? new Date(tx.created_at).toLocaleDateString() : ''}
                              </span>
                            </div>
                            <span className={tx.amount >= 0 ? 'text-green-600 font-medium' : 'text-red-500 font-medium'}>
                              {tx.amount >= 0 ? '+' : ''}₹{Math.abs(tx.amount).toFixed(0)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Chores & Quests */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-[#06D6A0]/10 rounded-xl p-4 border-2 border-[#06D6A0]/30">
                    <h4 className="font-bold text-[#1D3557] mb-3 flex items-center gap-2">
                      <Target className="w-5 h-5" /> Chores (From You)
                    </h4>
                    <div className="space-y-2 text-sm">
                      <div className="flex justify-between">
                        <span className="text-[#3D5A80]">Assigned:</span>
                        <span className="font-bold text-[#1D3557]">{childInsights.chores?.total_assigned}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#3D5A80] flex items-center gap-1"><CheckCircle className="w-3 h-3 text-green-500" /> Completed:</span>
                        <span className="font-bold text-green-600">{childInsights.chores?.completed}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#3D5A80] flex items-center gap-1"><Clock className="w-3 h-3 text-yellow-500" /> Pending:</span>
                        <span className="font-bold text-yellow-600">{childInsights.chores?.pending}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#3D5A80] flex items-center gap-1"><XCircle className="w-3 h-3 text-red-500" /> Rejected:</span>
                        <span className="font-bold text-red-600">{childInsights.chores?.rejected}</span>
                      </div>
                    </div>
                  </div>
                  
                  <div className="bg-[#EE6C4D]/10 rounded-xl p-4 border-2 border-[#EE6C4D]/30">
                    <h4 className="font-bold text-[#1D3557] mb-3 flex items-center gap-2">
                      <Gift className="w-5 h-5" /> Gift Activity
                    </h4>
                    <div className="space-y-2 text-sm">
                      <div className="flex justify-between">
                        <span className="text-[#3D5A80]">Gifts Received:</span>
                        <span className="font-bold text-green-600">{childInsights.gifts?.received_count} (₹{childInsights.gifts?.received_total?.toFixed(0)})</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#3D5A80]">Gifts Sent:</span>
                        <span className="font-bold text-[#EE6C4D]">{childInsights.gifts?.sent_count} (₹{childInsights.gifts?.sent_total?.toFixed(0)})</span>
                      </div>
                      <div className="flex justify-between pt-2 border-t">
                        <span className="text-[#3D5A80]">Quests Completed:</span>
                        <span className="font-bold text-[#1D3557]">{childInsights.quests?.completed}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Investments - Based on Grade */}
                {childInsights.investment_type === 'garden' && childInsights.garden && (
                  <div className="bg-green-50 rounded-xl p-4 border-2 border-green-200">
                    <h4 className="font-bold text-[#1D3557] mb-3 flex items-center gap-2">
                      <Sprout className="w-5 h-5 text-green-600" /> Money Garden
                    </h4>
                    <div className="grid grid-cols-4 gap-3 text-sm">
                      <div className="bg-white rounded-lg p-2 text-center">
                        <p className="text-lg font-bold text-[#1D3557]">{childInsights.garden.plots_owned}</p>
                        <p className="text-xs text-[#3D5A80]">Plots</p>
                      </div>
                      <div className="bg-white rounded-lg p-2 text-center">
                        <p className="text-lg font-bold text-[#1D3557]">₹{childInsights.garden.total_invested?.toFixed(0)}</p>
                        <p className="text-xs text-[#3D5A80]">Invested</p>
                      </div>
                      <div className="bg-white rounded-lg p-2 text-center">
                        <p className="text-lg font-bold text-green-600">₹{childInsights.garden.total_earned?.toFixed(0)}</p>
                        <p className="text-xs text-[#3D5A80]">Earned</p>
                      </div>
                      <div className="bg-white rounded-lg p-2 text-center">
                        <p className={`text-lg font-bold ${childInsights.garden.profit_loss >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                          {childInsights.garden.profit_loss >= 0 ? '+' : ''}₹{childInsights.garden.profit_loss?.toFixed(0)}
                        </p>
                        <p className="text-xs text-[#3D5A80]">P/L</p>
                      </div>
                    </div>
                  </div>
                )}

                {childInsights.investment_type === 'stocks' && childInsights.stocks && (
                  <div className="bg-blue-50 rounded-xl p-4 border-2 border-blue-200">
                    <h4 className="font-bold text-[#1D3557] mb-3 flex items-center gap-2">
                      <LineChart className="w-5 h-5 text-blue-600" /> Stock Market
                    </h4>
                    <div className="grid grid-cols-4 gap-3 text-sm">
                      <div className="bg-white rounded-lg p-2 text-center">
                        <p className="text-lg font-bold text-[#1D3557]">{childInsights.stocks.holdings_count}</p>
                        <p className="text-xs text-[#3D5A80]">Holdings</p>
                      </div>
                      <div className="bg-white rounded-lg p-2 text-center">
                        <p className="text-lg font-bold text-[#1D3557]">₹{childInsights.stocks.portfolio_value?.toFixed(0)}</p>
                        <p className="text-xs text-[#3D5A80]">Portfolio</p>
                      </div>
                      <div className="bg-white rounded-lg p-2 text-center">
                        <p className={`text-lg font-bold ${childInsights.stocks.realized_gains >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                          {childInsights.stocks.realized_gains >= 0 ? '+' : ''}₹{childInsights.stocks.realized_gains?.toFixed(0)}
                        </p>
                        <p className="text-xs text-[#3D5A80]">Realized</p>
                      </div>
                      <div className="bg-white rounded-lg p-2 text-center">
                        <p className={`text-lg font-bold ${childInsights.stocks.unrealized_gains >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                          {childInsights.stocks.unrealized_gains >= 0 ? '+' : ''}₹{childInsights.stocks.unrealized_gains?.toFixed(0)}
                        </p>
                        <p className="text-xs text-[#3D5A80]">Unrealized</p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Learning Progress */}
                <div className="bg-[#3D5A80]/10 rounded-xl p-4 border-2 border-[#3D5A80]/30">
                  <h4 className="font-bold text-[#1D3557] mb-3 flex items-center gap-2">
                    <BookOpen className="w-5 h-5" /> Learning Progress
                  </h4>
                  <div className="space-y-3">
                    <div className="flex justify-between text-sm">
                      <span className="text-[#3D5A80]">Lessons Completed:</span>
                      <span className="font-bold">{childInsights.learning?.lessons_completed} / {childInsights.learning?.total_lessons}</span>
                    </div>
                    <Progress 
                      value={childInsights.learning?.completion_percentage} 
                      className="h-3"
                    />
                    <p className="text-center text-sm font-bold text-[#1D3557]">
                      {childInsights.learning?.completion_percentage}% Complete
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-center py-8 text-[#3D5A80]">
                No insights available
              </div>
            )}
          </DialogContent>
        </Dialog>
        
        {/* Full Transactions Dialog with Pagination & Date Filter */}
        <Dialog open={showAllTransactions} onOpenChange={setShowAllTransactions}>
          <DialogContent className="bg-white border-3 border-[#1D3557] rounded-3xl max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-xl font-bold text-[#1D3557] flex items-center gap-3" style={{ fontFamily: 'Fredoka' }}>
                <Wallet className="w-6 h-6 text-[#FFD23F]" />
                {showChildInsights?.name}&apos;s Transaction History
              </DialogTitle>
            </DialogHeader>
            
            {/* Date Filter */}
            <div className="flex items-center gap-3 mt-4 mb-4">
              <Filter className="w-4 h-4 text-[#3D5A80]" />
              <span className="text-sm font-medium text-[#1D3557]">Filter:</span>
              <div className="flex gap-2">
                {[
                  { value: 'all', label: 'All Time' },
                  { value: 'today', label: 'Today' },
                  { value: 'week', label: 'This Week' },
                  { value: 'month', label: 'This Month' }
                ].map((filter) => (
                  <button
                    key={filter.value}
                    onClick={() => {
                      setTransactionsDateFilter(filter.value);
                      setTransactionsPage(1);
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                      transactionsDateFilter === filter.value
                        ? 'bg-[#3D5A80] text-white'
                        : 'bg-gray-100 text-[#3D5A80] hover:bg-gray-200'
                    }`}
                    data-testid={`filter-${filter.value}`}
                  >
                    {filter.label}
                  </button>
                ))}
              </div>
            </div>
            
            {/* Transactions List */}
            {(() => {
              const allTransactions = childInsights?.transactions?.recent || [];
              
              // Sort transactions by date (newest first) - handle inconsistent date formats
              const sortedTransactions = [...allTransactions].sort((a, b) => {
                const dateA = new Date(a.created_at || 0);
                const dateB = new Date(b.created_at || 0);
                return dateB.getTime() - dateA.getTime(); // Descending (newest first)
              });
              
              // Apply date filter
              const filteredTransactions = sortedTransactions.filter((tx) => {
                if (transactionsDateFilter === 'all') return true;
                if (!tx.created_at) return false;
                
                const txDate = new Date(tx.created_at);
                const now = new Date();
                
                if (transactionsDateFilter === 'today') {
                  return txDate.toDateString() === now.toDateString();
                } else if (transactionsDateFilter === 'week') {
                  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
                  return txDate >= weekAgo;
                } else if (transactionsDateFilter === 'month') {
                  const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
                  return txDate >= monthAgo;
                }
                return true;
              });
              
              // Pagination
              const totalPages = Math.ceil(filteredTransactions.length / TRANSACTIONS_PER_PAGE);
              const startIdx = (transactionsPage - 1) * TRANSACTIONS_PER_PAGE;
              const paginatedTransactions = filteredTransactions.slice(startIdx, startIdx + TRANSACTIONS_PER_PAGE);
              
              return (
                <>
                  <div className="text-xs text-[#98C1D9] mb-2">
                    Showing {paginatedTransactions.length} of {filteredTransactions.length} transactions
                  </div>
                  
                  {paginatedTransactions.length === 0 ? (
                    <div className="text-center py-8 text-[#3D5A80]">
                      No transactions found for the selected filter.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {paginatedTransactions.map((tx, i) => (
                        <div 
                          key={i} 
                          className="flex items-center justify-between p-3 bg-[#E0FBFC] rounded-xl border border-[#1D3557]/10"
                          data-testid={`transaction-item-${i}`}
                        >
                          <div className="flex flex-col flex-1 mr-3">
                            <span className="text-sm font-medium text-[#1D3557]">
                              {tx.description || tx.transaction_type}
                            </span>
                            <span className="text-xs text-[#3D5A80]">
                              {tx.created_at ? new Date(tx.created_at).toLocaleString() : 'Unknown date'}
                            </span>
                            {tx.transaction_type && (
                              <span className="text-[10px] text-[#98C1D9] capitalize">
                                {tx.transaction_type.replace(/_/g, ' ')}
                              </span>
                            )}
                          </div>
                          <span className={`text-lg font-bold ${tx.amount >= 0 ? 'text-green-600' : 'text-red-500'}`}>
                            {tx.amount >= 0 ? '+' : ''}₹{Math.abs(tx.amount).toFixed(0)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  
                  {/* Pagination Controls */}
                  {totalPages > 1 && (
                    <div className="flex items-center justify-between mt-4 pt-4 border-t border-[#1D3557]/10">
                      <button
                        onClick={() => setTransactionsPage(p => Math.max(1, p - 1))}
                        disabled={transactionsPage === 1}
                        className={`flex items-center gap-1 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                          transactionsPage === 1
                            ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                            : 'bg-[#3D5A80] text-white hover:bg-[#1D3557]'
                        }`}
                        data-testid="pagination-prev"
                      >
                        <ArrowLeft className="w-4 h-4" /> Previous
                      </button>
                      
                      <span className="text-sm text-[#3D5A80]">
                        Page {transactionsPage} of {totalPages}
                      </span>
                      
                      <button
                        onClick={() => setTransactionsPage(p => Math.min(totalPages, p + 1))}
                        disabled={transactionsPage === totalPages}
                        className={`flex items-center gap-1 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                          transactionsPage === totalPages
                            ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                            : 'bg-[#3D5A80] text-white hover:bg-[#1D3557]'
                        }`}
                        data-testid="pagination-next"
                      >
                        Next <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </>
              );
            })()}
          </DialogContent>
        </Dialog>
        
        {/* Children's Purchases Dialog */}
        <Dialog open={showPurchases} onOpenChange={setShowPurchases}>
          <DialogContent className="bg-white border-3 border-[#1D3557] rounded-3xl max-w-2xl max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-xl font-bold text-[#1D3557]" style={{ fontFamily: 'Fredoka' }}>
                <History className="w-6 h-6 inline mr-2" />
                Children's Purchases
              </DialogTitle>
            </DialogHeader>
            
            <div className="py-4 space-y-6">
              {childrenPurchases.length === 0 ? (
                <div className="text-center py-8">
                  <Store className="w-16 h-16 mx-auto text-[#3D5A80]/50 mb-4" />
                  <p className="text-[#3D5A80]">No purchase history yet.</p>
                  <p className="text-sm text-[#98C1D9]">When your children buy items from the store, they'll appear here.</p>
                </div>
              ) : (
                childrenPurchases.map((childData) => (
                  <div key={childData.child_id} className="bg-[#E0FBFC] rounded-xl p-4 border-2 border-[#1D3557]">
                    <div className="flex items-center gap-3 mb-4">
                      <div className="w-10 h-10 bg-[#FFD23F] rounded-xl border-2 border-[#1D3557] flex items-center justify-center font-bold text-[#1D3557]">
                        {childData.child_name?.charAt(0) || '?'}
                      </div>
                      <div>
                        <h3 className="font-bold text-[#1D3557]">{childData.child_name}</h3>
                        <p className="text-xs text-[#3D5A80]">{childData.purchases?.length || 0} items purchased</p>
                      </div>
                    </div>
                    
                    {childData.purchases?.length === 0 ? (
                      <p className="text-sm text-[#3D5A80] text-center py-4">No purchases yet</p>
                    ) : (
                      <div className="space-y-2 max-h-48 overflow-y-auto">
                        {childData.purchases?.slice(0, 10).map((purchase, idx) => (
                          <div 
                            key={idx}
                            className={`flex items-center justify-between p-3 rounded-lg ${
                              purchase.from_shopping_chore ? 'bg-[#06D6A0]/20 border border-[#06D6A0]' : 'bg-white border border-[#1D3557]/20'
                            }`}
                          >
                            <div className="flex-1">
                              <div className="flex items-center gap-2">
                                <span className="font-medium text-[#1D3557]">{purchase.item_name}</span>
                                {purchase.from_shopping_chore && (
                                  <span className="text-[10px] bg-[#06D6A0] text-white px-2 py-0.5 rounded-full">
                                    From Chore
                                  </span>
                                )}
                              </div>
                              <span className="text-xs text-[#3D5A80]">
                                {purchase.purchased_at ? new Date(purchase.purchased_at).toLocaleDateString() : ''} 
                                {purchase.quantity > 1 && ` • Qty: ${purchase.quantity}`}
                              </span>
                            </div>
                            <span className="font-bold text-[#EE6C4D]">₹{purchase.price}</span>
                          </div>
                        ))}
                        {childData.purchases?.length > 10 && (
                          <p className="text-xs text-center text-[#3D5A80] pt-2">
                            +{childData.purchases.length - 10} more purchases
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </DialogContent>
        </Dialog>
        
        {/* Loan Response Dialog */}
        <Dialog open={showRespondLoan} onOpenChange={(open) => { 
          setShowRespondLoan(open); 
          if (!open) {
            setSelectedLoanRequest(null);
            setLoanResponseForm({ action: '', counter_amount: '', counter_interest: '', counter_return_date: '', message: '' });
          }
        }}>
          <DialogContent className="bg-white border-3 border-[#1D3557] rounded-3xl max-w-md">
            <DialogHeader>
              <DialogTitle className="text-xl font-bold text-[#1D3557] flex items-center gap-2" style={{ fontFamily: 'Fredoka' }}>
                <HandCoins className="w-6 h-6 text-amber-500" />
                {loanResponseForm.action === 'accept' && 'Accept Loan Request'}
                {loanResponseForm.action === 'reject' && 'Decline Loan Request'}
                {loanResponseForm.action === 'counter' && 'Make Counter Offer'}
              </DialogTitle>
            </DialogHeader>
            
            {selectedLoanRequest && (
              <div className="space-y-4 mt-4">
                {/* Loan Details Summary */}
                <div className="bg-gray-50 rounded-xl p-4 border border-gray-200">
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-10 h-10 bg-amber-100 rounded-full flex items-center justify-center">
                      <span className="text-amber-600 font-bold">{selectedLoanRequest.borrower_name?.charAt(0)}</span>
                    </div>
                    <div>
                      <p className="font-bold text-[#1D3557]">{selectedLoanRequest.borrower_name}</p>
                      <p className="text-xs text-[#3D5A80]">Grade {selectedLoanRequest.borrower_grade}</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center text-sm">
                    <div className="bg-white rounded-lg p-2">
                      <p className="text-xs text-gray-500">Amount</p>
                      <p className="font-bold text-[#1D3557]">₹{selectedLoanRequest.amount}</p>
                    </div>
                    <div className="bg-white rounded-lg p-2">
                      <p className="text-xs text-gray-500">Interest</p>
                      <p className="font-bold text-green-600">₹{selectedLoanRequest.interest_amount}</p>
                    </div>
                    <div className="bg-white rounded-lg p-2">
                      <p className="text-xs text-gray-500">Total Return</p>
                      <p className="font-bold text-amber-600">₹{selectedLoanRequest.amount + selectedLoanRequest.interest_amount}</p>
                    </div>
                  </div>
                  <p className="mt-3 text-sm text-[#3D5A80]">
                    <span className="font-medium">Purpose:</span> {selectedLoanRequest.purpose}
                  </p>
                  <p className="text-sm text-[#3D5A80]">
                    <span className="font-medium">Return By:</span> {formatDate(selectedLoanRequest.return_date)}
                  </p>
                </div>
                
                {/* Accept Action */}
                {loanResponseForm.action === 'accept' && (
                  <div className="bg-green-50 rounded-xl p-4 border border-green-200">
                    <div className="flex items-start gap-3">
                      <CheckCircle className="w-6 h-6 text-green-600 flex-shrink-0 mt-0.5" />
                      <div>
                        <p className="font-medium text-green-700">You're about to lend money to your child</p>
                        <p className="text-sm text-green-600 mt-1">
                          ₹{selectedLoanRequest.amount} will be transferred to {selectedLoanRequest.borrower_name}'s wallet.
                        </p>
                        <p className="text-sm text-green-600">
                          You'll receive ₹{selectedLoanRequest.amount + selectedLoanRequest.interest_amount} when they repay.
                        </p>
                      </div>
                    </div>
                  </div>
                )}
                
                {/* Reject Action */}
                {loanResponseForm.action === 'reject' && (
                  <div className="bg-red-50 rounded-xl p-4 border border-red-200">
                    <div className="flex items-start gap-3">
                      <XCircle className="w-6 h-6 text-red-600 flex-shrink-0 mt-0.5" />
                      <div>
                        <p className="font-medium text-red-700">Decline this loan request?</p>
                        <p className="text-sm text-red-600 mt-1">
                          {selectedLoanRequest.borrower_name} will be notified that their request was declined.
                        </p>
                      </div>
                    </div>
                    <div className="mt-3">
                      <label className="text-sm font-medium text-gray-700 mb-1 block">Reason (optional)</label>
                      <Textarea
                        placeholder="You can share why you're declining..."
                        value={loanResponseForm.message}
                        onChange={(e) => setLoanResponseForm({...loanResponseForm, message: e.target.value})}
                        className="text-sm"
                        rows={2}
                      />
                    </div>
                  </div>
                )}
                
                {/* Counter Offer Action */}
                {loanResponseForm.action === 'counter' && (
                  <div className="space-y-3">
                    <div className="bg-purple-50 rounded-xl p-3 border border-purple-200">
                      <p className="text-sm text-purple-700">
                        <AlertTriangle className="w-4 h-4 inline mr-1" />
                        Suggest different terms for this loan
                      </p>
                    </div>
                    
                    <div>
                      <label className="text-sm font-medium text-gray-700 mb-1 block">Amount you'll lend (₹)</label>
                      <Input
                        type="number"
                        value={loanResponseForm.counter_amount}
                        onChange={(e) => setLoanResponseForm({...loanResponseForm, counter_amount: e.target.value})}
                        placeholder={selectedLoanRequest.amount.toString()}
                        className="border-2 border-[#1D3557]/20"
                      />
                    </div>
                    
                    <div>
                      <label className="text-sm font-medium text-gray-700 mb-1 block">Interest you want (₹)</label>
                      <Input
                        type="number"
                        value={loanResponseForm.counter_interest}
                        onChange={(e) => setLoanResponseForm({...loanResponseForm, counter_interest: e.target.value})}
                        placeholder={selectedLoanRequest.interest_amount.toString()}
                        className="border-2 border-[#1D3557]/20"
                      />
                    </div>
                    
                    <div>
                      <label className="text-sm font-medium text-gray-700 mb-1 block">Return date</label>
                      <Input
                        type="date"
                        value={loanResponseForm.counter_return_date}
                        onChange={(e) => setLoanResponseForm({...loanResponseForm, counter_return_date: e.target.value})}
                        className="border-2 border-[#1D3557]/20"
                        min={new Date().toISOString().split('T')[0]}
                      />
                    </div>
                    
                    <div>
                      <label className="text-sm font-medium text-gray-700 mb-1 block">Message (optional)</label>
                      <Textarea
                        placeholder="Explain your counter offer..."
                        value={loanResponseForm.message}
                        onChange={(e) => setLoanResponseForm({...loanResponseForm, message: e.target.value})}
                        className="text-sm border-2 border-[#1D3557]/20"
                        rows={2}
                      />
                    </div>
                    
                    {loanResponseForm.counter_amount && loanResponseForm.counter_interest && (
                      <div className="bg-amber-50 rounded-lg p-3 text-center">
                        <p className="text-sm text-amber-700">
                          Total repayment: <span className="font-bold">₹{Number(loanResponseForm.counter_amount) + Number(loanResponseForm.counter_interest)}</span>
                        </p>
                      </div>
                    )}
                  </div>
                )}
                
                {/* Action Buttons */}
                <div className="flex gap-3 pt-2">
                  <button
                    onClick={() => {
                      setShowRespondLoan(false);
                      setSelectedLoanRequest(null);
                      setLoanResponseForm({ action: '', counter_amount: '', counter_interest: '', counter_return_date: '', message: '' });
                    }}
                    className="flex-1 px-4 py-2 border-2 border-[#1D3557] rounded-xl font-bold text-[#1D3557] hover:bg-[#E0FBFC] transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleRespondToLoan}
                    disabled={loanResponseForm.action === 'counter' && (!loanResponseForm.counter_amount || !loanResponseForm.counter_interest || !loanResponseForm.counter_return_date)}
                    className={`flex-1 px-4 py-2 rounded-xl font-bold text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                      loanResponseForm.action === 'accept' ? 'bg-green-500 hover:bg-green-600' :
                      loanResponseForm.action === 'reject' ? 'bg-red-500 hover:bg-red-600' :
                      'bg-purple-500 hover:bg-purple-600'
                    }`}
                    data-testid="loan-response-submit-btn"
                  >
                    {loanResponseForm.action === 'accept' && 'Send Money'}
                    {loanResponseForm.action === 'reject' && 'Decline Request'}
                    {loanResponseForm.action === 'counter' && 'Send Counter Offer'}
                  </button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>

        {/* Give Money Dialog */}
        <Dialog open={showGiveMoney} onOpenChange={setShowGiveMoney}>
          <DialogContent className="bg-white border-3 border-[#1D3557] rounded-3xl max-h-[90dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-xl font-bold text-[#1D3557]" style={{ fontFamily: 'Fredoka' }}>Give Money</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 mt-4">
              <div>
                <label className="block text-sm font-bold text-[#1D3557] mb-1">Select Child *</label>
                <Select value={giveMoneyForm.child_id} onValueChange={(v) => setGiveMoneyForm({...giveMoneyForm, child_id: v})}>
                  <SelectTrigger className="border-3 border-[#1D3557]"><SelectValue placeholder="Choose a child" /></SelectTrigger>
                  <SelectContent>
                    {dashboard?.children?.map((c) => (
                      <SelectItem key={c.user_id} value={c.user_id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="block text-sm font-bold text-[#1D3557] mb-1">Amount (₹) *</label>
                <Input type="number" placeholder="Enter amount in Rupees" value={giveMoneyForm.amount} onChange={(e) => setGiveMoneyForm({...giveMoneyForm, amount: parseFloat(e.target.value)})} className="border-3 border-[#1D3557]" />
              </div>
              <div>
                <label className="block text-sm font-bold text-[#1D3557] mb-1">Reason (Optional)</label>
                <Input placeholder="e.g., Birthday gift, Good grades" value={giveMoneyForm.reason} onChange={(e) => setGiveMoneyForm({...giveMoneyForm, reason: e.target.value})} className="border-3 border-[#1D3557]" />
              </div>
              <button onClick={handleGiveMoney} className="btn-primary w-full py-3">Give Money</button>
            </div>
          </DialogContent>
        </Dialog>

        {/* Create Chore Dialog */}
        <Dialog open={showCreateChore} onOpenChange={setShowCreateChore}>
          <DialogContent className="bg-white border-3 border-[#1D3557] rounded-3xl max-h-[90dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-xl font-bold text-[#1D3557]" style={{ fontFamily: 'Fredoka' }}>Create Chore</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 mt-4">
              <div>
                <label className="block text-sm font-bold text-[#1D3557] mb-1">Select Child *</label>
                <Select value={choreForm.child_id} onValueChange={(v) => setChoreForm({...choreForm, child_id: v})}>
                  <SelectTrigger className="border-3 border-[#1D3557]"><SelectValue placeholder="Choose a child" /></SelectTrigger>
                  <SelectContent>
                    {dashboard?.children?.map((c) => (
                      <SelectItem key={c.user_id} value={c.user_id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="block text-sm font-bold text-[#1D3557] mb-1">Chore Title *</label>
                <Input placeholder="e.g., Clean your room" value={choreForm.title} onChange={(e) => setChoreForm({...choreForm, title: e.target.value})} className="border-3 border-[#1D3557]" />
              </div>
              <div>
                <label className="block text-sm font-bold text-[#1D3557] mb-1">Description (Optional)</label>
                <Textarea placeholder="Add more details about the chore" value={choreForm.description} onChange={(e) => setChoreForm({...choreForm, description: e.target.value})} className="border-3 border-[#1D3557]" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-bold text-[#1D3557] mb-1">Reward ({choreForm.reward_type === 'xp' ? 'XP' : '₹'}) *</label>
                  <Input type="number" placeholder="Amount" value={choreForm.reward_amount} onChange={(e) => setChoreForm({...choreForm, reward_amount: parseFloat(e.target.value)})} className="border-3 border-[#1D3557]" data-testid="create-chore-reward-amount" />
                </div>
                <div>
                  <label className="block text-sm font-bold text-[#1D3557] mb-1">Frequency *</label>
                  <Select value={choreForm.frequency} onValueChange={(v) => setChoreForm({...choreForm, frequency: v})}>
                    <SelectTrigger className="border-3 border-[#1D3557]"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="once">One-time</SelectItem>
                      <SelectItem value="daily">Daily</SelectItem>
                      <SelectItem value="weekly">Weekly</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div>
                <label className="block text-sm font-bold text-[#1D3557] mb-1">Reward Type *</label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setChoreForm({...choreForm, reward_type: 'money'})}
                    className={`flex-1 py-2 rounded-xl font-bold border-3 transition-colors ${choreForm.reward_type === 'money' ? 'bg-[#06D6A0] text-white border-[#1D3557]' : 'bg-white text-[#1D3557] border-[#1D3557]/30'}`}
                    data-testid="create-chore-reward-type-money"
                  >
                    ₹ Real Money
                  </button>
                  <button
                    type="button"
                    onClick={() => setChoreForm({...choreForm, reward_type: 'xp'})}
                    className={`flex-1 py-2 rounded-xl font-bold border-3 transition-colors ${choreForm.reward_type === 'xp' ? 'bg-[#EE6C4D] text-white border-[#1D3557]' : 'bg-white text-[#1D3557] border-[#1D3557]/30'}`}
                    data-testid="create-chore-reward-type-xp"
                  >
                    ⚡ XP
                  </button>
                </div>
                <p className="text-[11px] text-[#3D5A80] mt-1">
                  {choreForm.reward_type === 'xp' ? 'Goes to My XP — spendable in Store, Garden & more.' : 'Goes to My Wallet as real money you owe your child.'}
                </p>
              </div>
              <p className="text-xs text-[#3D5A80]">Your child will need to complete this chore and request approval. You&apos;ll need to validate it before the reward is credited.</p>
              <button onClick={handleCreateChore} className="btn-primary w-full py-3">Create Chore</button>
            </div>
          </DialogContent>
        </Dialog>

        {/* Allowance Dialog */}
        <Dialog open={showAllowance} onOpenChange={setShowAllowance}>
          <DialogContent className="bg-white border-3 border-[#1D3557] rounded-3xl max-h-[90dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-xl font-bold text-[#1D3557]" style={{ fontFamily: 'Fredoka' }}>Set Up Allowance</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 mt-4">
              <div>
                <label className="block text-sm font-bold text-[#1D3557] mb-1">Select Child *</label>
                <Select value={allowanceForm.child_id} onValueChange={(v) => setAllowanceForm({...allowanceForm, child_id: v})}>
                  <SelectTrigger className="border-3 border-[#1D3557]"><SelectValue placeholder="Choose a child" /></SelectTrigger>
                  <SelectContent>
                    {dashboard?.children?.map((c) => (
                      <SelectItem key={c.user_id} value={c.user_id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="block text-sm font-bold text-[#1D3557] mb-1">Allowance Amount (₹) *</label>
                <Input type="number" placeholder="Enter amount per period" value={allowanceForm.amount} onChange={(e) => setAllowanceForm({...allowanceForm, amount: parseFloat(e.target.value)})} className="border-3 border-[#1D3557]" />
              </div>
              <div>
                <label className="block text-sm font-bold text-[#1D3557] mb-1">Frequency *</label>
                <Select value={allowanceForm.frequency} onValueChange={(v) => setAllowanceForm({...allowanceForm, frequency: v})}>
                  <SelectTrigger className="border-3 border-[#1D3557]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="weekly">Weekly</SelectItem>
                    <SelectItem value="biweekly">Bi-weekly</SelectItem>
                    <SelectItem value="monthly">Monthly</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <button onClick={handleSetAllowance} className="btn-primary w-full py-3">Set Allowance</button>
            </div>
          </DialogContent>
        </Dialog>

        {/* Savings Goal Dialog */}
        <Dialog open={showSavingsGoal} onOpenChange={setShowSavingsGoal}>
          <DialogContent className="bg-white border-3 border-[#1D3557] rounded-3xl max-h-[90dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-xl font-bold text-[#1D3557]" style={{ fontFamily: 'Fredoka' }}>Create Savings Goal</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 mt-4">
              <div>
                <label className="block text-sm font-bold text-[#1D3557] mb-1">Select Child *</label>
                <Select value={goalForm.child_id} onValueChange={(v) => setGoalForm({...goalForm, child_id: v})}>
                  <SelectTrigger className="border-3 border-[#1D3557]"><SelectValue placeholder="Choose a child" /></SelectTrigger>
                  <SelectContent>
                    {dashboard?.children?.map((c) => (
                      <SelectItem key={c.user_id} value={c.user_id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="block text-sm font-bold text-[#1D3557] mb-1">Goal Title *</label>
                <Input placeholder="e.g., New Bike, Video Game" value={goalForm.title} onChange={(e) => setGoalForm({...goalForm, title: e.target.value})} className="border-3 border-[#1D3557]" />
              </div>
              <div>
                <label className="block text-sm font-bold text-[#1D3557] mb-1">Target Amount (₹) *</label>
                <Input type="number" placeholder="How much to save" value={goalForm.target_amount} onChange={(e) => setGoalForm({...goalForm, target_amount: parseFloat(e.target.value)})} className="border-3 border-[#1D3557]" />
              </div>
              <button onClick={handleCreateGoal} className="btn-primary w-full py-3">Create Goal</button>
            </div>
          </DialogContent>
        </Dialog>

        {/* Money Story dialog (per child) */}
        <Dialog open={!!moneyStoryChild} onOpenChange={(o) => { if (!o) { setMoneyStoryChild(null); setMoneyStory(null); } }}>
          <DialogContent className="bg-white border-3 border-[#1D3557] rounded-3xl max-w-lg max-h-[90vh] overflow-y-auto" data-testid="money-story-dialog">
            <DialogHeader>
              <DialogTitle className="text-xl font-bold text-[#1D3557]" style={{ fontFamily: 'Fredoka' }}>
                📊 {moneyStoryChild?.name?.split(' ')[0]}'s Money Story
              </DialogTitle>
            </DialogHeader>
            {moneyStoryLoading ? (
              <div className="py-10 text-center text-[#3D5A80]">Loading…</div>
            ) : moneyStory ? (
              <div className="space-y-4 pt-1">
                <div className="rounded-2xl p-4 bg-gradient-to-br from-[#0EA5E9] to-[#38BDF8] text-white">
                  <p className="text-sm opacity-90">Real money right now</p>
                  <p className="text-4xl font-bold" style={{ fontFamily: 'Fredoka' }}>₹{Number(moneyStory.balance || 0).toFixed(0)}</p>
                  <div className="flex gap-4 mt-2 text-sm">
                    <span>In this month: <strong>₹{Number(moneyStory.month_in || 0).toFixed(0)}</strong></span>
                    <span>Out: <strong>₹{Number(moneyStory.month_out || 0).toFixed(0)}</strong></span>
                  </div>
                </div>

                <MoneyBreakdownChart breakdown={moneyStory.breakdown} />

                <div>
                  <h4 className="font-bold text-[#1D3557] mb-2">Recent entries</h4>
                  <div className="space-y-2">
                    {(moneyStory.entries || []).map((e) => {
                      const isInfo = e.direction === 'info';
                      const isIn = e.direction === 'in';
                      return (
                        <div key={e.transaction_id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-[#1D3557]/10 bg-[#F8F9FA]">
                          <div className="min-w-0">
                            <p className="font-semibold text-[#1D3557] text-sm truncate">{e.title}</p>
                            <p className="text-xs text-[#3D5A80]">{e.created_at ? new Date(e.created_at).toLocaleDateString() : ''}</p>
                          </div>
                          {isInfo ? (
                            <span className="text-sm font-bold text-[#3D5A80] shrink-0">₹{Number(e.amount).toFixed(0)}</span>
                          ) : (
                            <span className={`text-sm font-bold shrink-0 ${isIn ? 'text-[#06D6A0]' : 'text-[#EE6C4D]'}`}>
                              {isIn ? '+' : '−'}₹{Number(e.amount).toFixed(0)}
                            </span>
                          )}
                        </div>
                      );
                    })}
                    {(moneyStory.entries || []).length === 0 && (
                      <p className="text-sm text-[#3D5A80] text-center py-4">No entries yet.</p>
                    )}
                  </div>

                  {moneyStory.total_pages > 1 && (
                    <div className="flex items-center justify-center gap-3 mt-3">
                      <button
                        onClick={() => openMoneyStory(moneyStoryChild, Math.max(1, moneyStoryPage - 1))}
                        disabled={moneyStoryPage <= 1}
                        className="px-3 py-1.5 rounded-lg border-2 border-[#1D3557] bg-white font-bold text-[#1D3557] text-sm disabled:opacity-40"
                        data-testid="money-story-prev-page"
                      >
                        Back
                      </button>
                      <span className="text-sm font-bold text-[#1D3557]" data-testid="money-story-page-indicator">Page {moneyStory.page} of {moneyStory.total_pages}</span>
                      <button
                        onClick={() => openMoneyStory(moneyStoryChild, Math.min(moneyStory.total_pages, moneyStoryPage + 1))}
                        disabled={moneyStoryPage >= moneyStory.total_pages}
                        className="px-3 py-1.5 rounded-lg border-2 border-[#1D3557] bg-white font-bold text-[#1D3557] text-sm disabled:opacity-40"
                        data-testid="money-story-next-page"
                      >
                        Next
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </DialogContent>
        </Dialog>

      </main>
      <DashboardFooter />
    </div>
  );
}
