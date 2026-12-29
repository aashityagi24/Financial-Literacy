import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { API } from '@/App';
import { toast } from 'sonner';
import { 
  ArrowLeft, CreditCard, Users, Calendar as CalendarIcon, DollarSign, 
  ToggleLeft, ToggleRight, Save, RefreshCw, Search, Filter, X, Eye, Trash2, Download, Pencil, Tag
} from 'lucide-react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAdminBackgroundSync } from '@/hooks/useAdminBackgroundSync';

const DURATION_LABELS = {
  '1_day': '1 Day',
  '1_month': '1 Month',
  '6_months': '6 Months',
  '1_year': '1 Year',
};

const PLAN_LABELS = {
  'single_parent': 'Single Parent',
  'two_parents': 'Dual Parent',
  'admin_granted': 'Admin Granted',
  'money_masters': 'Money Masters',
};

const GRADE_LABELS = ['K', 'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6', 'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12'];

const EMPTY_BATCH_FORM = { name: '', grades: ['0'], start_date: null, end_date: null, price: '', description: '', discount_percent: '' };

const REFERRAL_DISCOUNT_OPTIONS = [10, 15, 20, 25, 30, 35, 50];
const EMPTY_REFERRAL_FORM = { code: '', discount_percent: '', applicable_batches: [], applicable_plans: [] };
const PLATFORM_PLAN_COMBOS = ['single_parent', 'two_parents'].flatMap(
  (plan_type) => Object.keys(DURATION_LABELS).map((duration) => ({ plan_type, duration }))
);

const isExpired = (endDate) => {
  if (!endDate) return false;
  return new Date(endDate) < new Date();
};

const formatDate = (dateStr) => {
  if (!dateStr) return '-';
  return new Date(dateStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

const LEAD_STATUS_MAP = {
  form_closed: { label: 'Form Closed', cls: 'bg-gray-100 text-gray-600' },
  form_submitted: { label: 'Form Submitted', cls: 'bg-yellow-100 text-yellow-700' },
};

export default function AdminSubscriptionManagement({ user }) {
  const navigate = useNavigate();
  const [subscriptions, setSubscriptions] = useState([]);
  const [planConfig, setPlanConfig] = useState(null);
  const [editingConfig, setEditingConfig] = useState({});
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('subscriptions');
  const [searchTerm, setSearchTerm] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);
  const [checkoutLeads, setCheckoutLeads] = useState([]);
  const [selectedLeads, setSelectedLeads] = useState(new Set());
  const [statusFilter, setStatusFilter] = useState('all');
  const [durationFilter, setDurationFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState(null);
  const [dateTo, setDateTo] = useState(null);
  const [linkedUsersDialog, setLinkedUsersDialog] = useState({ open: false, sub: null });
  const [subStatusTab, setSubStatusTab] = useState('active'); // 'active' | 'inactive'
  const [batches, setBatches] = useState([]);
  const [batchDialog, setBatchDialog] = useState({ open: false, editingId: null });
  const [batchForm, setBatchForm] = useState(EMPTY_BATCH_FORM);
  const [savingBatch, setSavingBatch] = useState(false);
  const [referralCodes, setReferralCodes] = useState([]);
  const [referralDialog, setReferralDialog] = useState({ open: false, editingId: null });
  const [referralForm, setReferralForm] = useState(EMPTY_REFERRAL_FORM);
  const [savingReferral, setSavingReferral] = useState(false);
  const [sourceFilter, setSourceFilter] = useState('all'); // 'all' | any utm_source value

  useEffect(() => {
    if (user?.role !== 'admin') {
      navigate('/admin');
      return;
    }
    fetchData();
    fetchBatches();
    fetchReferralCodes();
  }, [user, navigate]);

  const fetchBatches = async () => {
    try {
      const res = await axios.get(`${API}/subscriptions/admin/money-masters/batches`);
      setBatches(res.data || []);
    } catch (err) {
      toast.error('Failed to load Money Masters batches');
    }
  };

  const openBatchDialog = (batch = null) => {
    if (batch) {
      setBatchForm({
        name: batch.name,
        grades: (batch.grades || []).map(String),
        start_date: new Date(batch.start_date),
        end_date: new Date(batch.end_date),
        price: String(batch.price),
        description: batch.description || '',
        discount_percent: batch.discount_percent ? String(batch.discount_percent) : '',
      });
      setBatchDialog({ open: true, editingId: batch.batch_id });
    } else {
      setBatchForm(EMPTY_BATCH_FORM);
      setBatchDialog({ open: true, editingId: null });
    }
  };

  const toggleBatchGrade = (grade) => {
    setBatchForm((prev) => ({
      ...prev,
      grades: prev.grades.includes(grade) ? prev.grades.filter((g) => g !== grade) : [...prev.grades, grade],
    }));
  };

  const saveBatch = async () => {
    if (!batchForm.name.trim()) { toast.error('Batch name is required'); return; }
    if (!batchForm.grades.length) { toast.error('Select at least one grade'); return; }
    if (!batchForm.start_date || !batchForm.end_date) { toast.error('Start and end dates are required'); return; }
    if (batchForm.end_date <= batchForm.start_date) { toast.error('End date must be after start date'); return; }
    if (!batchForm.price || parseInt(batchForm.price) <= 0) { toast.error('Enter a valid price'); return; }
    setSavingBatch(true);
    try {
      const payload = {
        name: batchForm.name.trim(),
        grades: batchForm.grades.map(Number),
        start_date: batchForm.start_date.toISOString(),
        end_date: batchForm.end_date.toISOString(),
        price: parseInt(batchForm.price),
        description: batchForm.description.trim(),
        discount_percent: parseInt(batchForm.discount_percent) || 0,
      };
      if (batchDialog.editingId) {
        await axios.put(`${API}/subscriptions/admin/money-masters/batches/${batchDialog.editingId}`, payload);
        toast.success('Batch updated');
      } else {
        await axios.post(`${API}/subscriptions/admin/money-masters/batches`, payload);
        toast.success('Batch created');
      }
      setBatchDialog({ open: false, editingId: null });
      fetchBatches();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to save batch');
    } finally {
      setSavingBatch(false);
    }
  };

  const toggleBatchActive = async (batch) => {
    try {
      await axios.put(`${API}/subscriptions/admin/money-masters/batches/${batch.batch_id}`, { is_active: !batch.is_active });
      toast.success(batch.is_active ? 'Batch closed for new purchases' : 'Batch reopened');
      fetchBatches();
    } catch {
      toast.error('Failed to update batch');
    }
  };

  const deleteBatch = async (batchId) => {
    if (!confirm('Delete this batch permanently? Existing purchases are unaffected.')) return;
    try {
      await axios.delete(`${API}/subscriptions/admin/money-masters/batches/${batchId}`);
      setBatches(prev => prev.filter(b => b.batch_id !== batchId));
      toast.success('Batch deleted');
    } catch {
      toast.error('Failed to delete batch');
    }
  };

  const fetchReferralCodes = async () => {
    try {
      const res = await axios.get(`${API}/subscriptions/admin/referral-codes`);
      setReferralCodes(res.data || []);
    } catch (err) {
      toast.error('Failed to load referral codes');
    }
  };

  const openReferralDialog = (code = null) => {
    if (code) {
      setReferralForm({
        code: code.code,
        discount_percent: String(code.discount_percent),
        applicable_batches: code.applicable_batches || [],
        applicable_plans: code.applicable_plans || [],
      });
      setReferralDialog({ open: true, editingId: code.referral_id });
    } else {
      setReferralForm(EMPTY_REFERRAL_FORM);
      setReferralDialog({ open: true, editingId: null });
    }
  };

  const toggleReferralBatch = (batchId) => {
    setReferralForm((prev) => ({
      ...prev,
      applicable_batches: prev.applicable_batches.includes(batchId)
        ? prev.applicable_batches.filter((id) => id !== batchId)
        : [...prev.applicable_batches, batchId],
    }));
  };

  const isReferralPlanSelected = (planType, duration) =>
    referralForm.applicable_plans.some((p) => p.plan_type === planType && p.duration === duration);

  const toggleReferralPlan = (planType, duration) => {
    setReferralForm((prev) => ({
      ...prev,
      applicable_plans: isReferralPlanSelected(planType, duration)
        ? prev.applicable_plans.filter((p) => !(p.plan_type === planType && p.duration === duration))
        : [...prev.applicable_plans, { plan_type: planType, duration }],
    }));
  };

  const saveReferralCode = async () => {
    if (!referralDialog.editingId && !referralForm.code.trim()) { toast.error('Referral code is required'); return; }
    if (!referralForm.discount_percent) { toast.error('Select a discount %'); return; }
    if (!referralForm.applicable_batches.length && !referralForm.applicable_plans.length) {
      toast.error('Select at least one batch or platform plan');
      return;
    }
    setSavingReferral(true);
    try {
      if (referralDialog.editingId) {
        await axios.put(`${API}/subscriptions/admin/referral-codes/${referralDialog.editingId}`, {
          discount_percent: parseInt(referralForm.discount_percent),
          applicable_batches: referralForm.applicable_batches,
          applicable_plans: referralForm.applicable_plans,
        });
        toast.success('Referral code updated');
      } else {
        await axios.post(`${API}/subscriptions/admin/referral-codes`, {
          code: referralForm.code.trim(),
          discount_percent: parseInt(referralForm.discount_percent),
          applicable_batches: referralForm.applicable_batches,
          applicable_plans: referralForm.applicable_plans,
        });
        toast.success('Referral code created');
      }
      setReferralDialog({ open: false, editingId: null });
      fetchReferralCodes();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to save referral code');
    } finally {
      setSavingReferral(false);
    }
  };

  const toggleReferralActive = async (code) => {
    try {
      await axios.put(`${API}/subscriptions/admin/referral-codes/${code.referral_id}`, { is_active: !code.is_active });
      toast.success(code.is_active ? 'Referral code deactivated' : 'Referral code activated');
      fetchReferralCodes();
    } catch {
      toast.error('Failed to update referral code');
    }
  };

  const deleteReferralCode = async (referralId) => {
    if (!confirm('Delete this referral code permanently?')) return;
    try {
      await axios.delete(`${API}/subscriptions/admin/referral-codes/${referralId}`);
      setReferralCodes((prev) => prev.filter((c) => c.referral_id !== referralId));
      toast.success('Referral code deleted');
    } catch {
      toast.error('Failed to delete referral code');
    }
  };

  const fetchData = async (silent = false) => {
    try {
      const [subsRes, configRes, leadsRes] = await Promise.all([
        axios.get(`${API}/subscriptions/admin/list`),
        axios.get(`${API}/subscriptions/admin/plan-config`),
        axios.get(`${API}/subscriptions/admin/checkout-leads`),
      ]);
      setSubscriptions(subsRes.data);
      setPlanConfig(configRes.data);
      setCheckoutLeads(leadsRes.data || []);
      // On a silent background refresh, do NOT clobber the in-progress
      // editing config (it would discard unsaved admin edits).
      if (!silent) {
        setEditingConfig(JSON.parse(JSON.stringify(configRes.data)));
      }
    } catch (err) {
      if (!silent) toast.error('Failed to load subscription data');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useAdminBackgroundSync(fetchData, { enabled: user?.role === 'admin' });

  const toggleSubscription = async (subId) => {
    try {
      const res = await axios.put(`${API}/subscriptions/admin/${subId}/toggle`);
      toast.success(res.data.message);
      fetchData();
    } catch (err) {
      toast.error('Failed to update subscription');
    }
  };

  const deleteSubscription = async (subId) => {
    if (!confirm('Permanently delete this subscription record? This cannot be undone.')) return;
    try {
      await axios.delete(`${API}/subscriptions/admin/${subId}`);
      setSubscriptions(prev => prev.filter(s => s.subscription_id !== subId));
      toast.success('Subscription deleted');
    } catch {
      toast.error('Failed to delete subscription');
    }
  };

  const deleteAllInactive = async () => {
    if (!confirm('Delete every inactive / expired / non-completed subscription record? Active paid subscriptions will be untouched.')) return;
    try {
      const res = await axios.delete(`${API}/subscriptions/admin/inactive/bulk`);
      toast.success(res.data.message);
      fetchData();
    } catch {
      toast.error('Failed to delete inactive subscriptions');
    }
  };

  const savePlanConfig = async (planType, duration) => {
    setSavingConfig(true);
    try {
      const config = editingConfig[planType][duration];
      await axios.post(`${API}/subscriptions/admin/plan-config`, {
        plan_type: planType,
        duration: duration,
        base_price: parseInt(config.base_price),
        child_prices: (config.child_prices || []).map(p => parseInt(p) || 0),
        extra_child_per_day: parseFloat(config.extra_child_per_day) || 0,
        discount_percent: parseInt(config.discount_percent) || 0,
        discount_end_date: config.discount_end_date || null,
        future_price: parseInt(config.future_price) || null,
      });
      toast.success(`${PLAN_LABELS[planType]} - ${DURATION_LABELS[duration]} pricing updated`);
      fetchData();
    } catch (err) {
      toast.error('Failed to update pricing');
    } finally {
      setSavingConfig(false);
    }
  };

  const deleteLead = async (id) => {
    if (!confirm('Permanently delete this lead?')) return;
    try {
      await axios.delete(`${API}/subscriptions/admin/checkout-leads/${id}`);
      setCheckoutLeads(prev => prev.filter(l => l.lead_id !== id));
      setSelectedLeads(prev => { const s = new Set(prev); s.delete(id); return s; });
      toast.success('Lead deleted');
    } catch { toast.error('Failed to delete'); }
  };

  const bulkDeleteLeads = async () => {
    if (!selectedLeads.size) return;
    if (!confirm(`Delete ${selectedLeads.size} leads permanently?`)) return;
    try {
      await axios.delete(`${API}/subscriptions/admin/checkout-leads-bulk`, { data: { lead_ids: [...selectedLeads] } });
      setCheckoutLeads(prev => prev.filter(l => !selectedLeads.has(l.lead_id)));
      setSelectedLeads(new Set());
      toast.success('Leads deleted');
    } catch { toast.error('Failed to delete'); }
  };

  const downloadCSV = (data, headers, filename) => {
    const csvRows = [headers.join(',')];
    data.forEach(row => {
      csvRows.push(headers.map(h => {
        const val = String(row[h] ?? '').replace(/"/g, '""');
        return `"${val}"`;
      }).join(','));
    });
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  };


  // Split subscriptions into Active vs Inactive buckets.
  //   • Active   = payment_status=completed AND is_active=true AND not expired
  //   • Inactive = everything else with a recorded subscription
  //                (expired, admin-deactivated, or failed/pending payment)
  const activeSubs = subscriptions.filter(s =>
    s.payment_status === 'completed' && s.is_active && !isExpired(s.end_date)
  );
  const inactiveSubs = subscriptions.filter(s =>
    !(s.payment_status === 'completed' && s.is_active && !isExpired(s.end_date))
  );

  const subsForStatus = subStatusTab === 'active' ? activeSubs : inactiveSubs;

  const filteredSubs = subsForStatus.filter(sub => {
    // Search filter
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      const matches = sub.subscriber_name?.toLowerCase().includes(term) ||
             sub.subscriber_email?.toLowerCase().includes(term) ||
             sub.subscription_id?.toLowerCase().includes(term);
      if (!matches) return false;
    }
    // Duration filter
    if (durationFilter !== 'all' && sub.duration !== durationFilter) return false;
    // Source filter
    if (sourceFilter !== 'all') {
      const lt = sub.source?.last_touch;
      if (!lt?.utm_source || lt.utm_source !== sourceFilter) return false;
    }
    // Date range filter
    if (dateFrom) {
      const subDate = new Date(sub.created_at || sub.start_date);
      if (subDate < dateFrom) return false;
    }
    if (dateTo) {
      const subDate = new Date(sub.created_at || sub.start_date);
      const endOfDay = new Date(dateTo);
      endOfDay.setHours(23, 59, 59, 999);
      if (subDate > endOfDay) return false;
    }
    return true;
  });

  // Paid-orders-by-source breakdown (applies date filter but not source/duration filter)
  const paidSubsInDateRange = subscriptions.filter(sub => {
    if (sub.payment_status !== 'completed') return false;
    if (dateFrom) {
      const d = new Date(sub.created_at || sub.start_date);
      if (d < dateFrom) return false;
    }
    if (dateTo) {
      const d = new Date(sub.created_at || sub.start_date);
      const eod = new Date(dateTo); eod.setHours(23, 59, 59, 999);
      if (d > eod) return false;
    }
    return true;
  });
  const sourceBreakdown = paidSubsInDateRange.reduce((acc, sub) => {
    const src = sub.source?.last_touch?.utm_source || '(direct)';
    acc[src] = (acc[src] || 0) + 1;
    return acc;
  }, {});
  const sourceBreakdownSorted = Object.entries(sourceBreakdown).sort((a, b) => b[1] - a[1]);
  // Distinct source values for the filter dropdown
  const distinctSources = [...new Set(subscriptions.map(s => s.source?.last_touch?.utm_source).filter(Boolean))];

  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    return new Date(dateStr).toLocaleDateString('en-IN', { 
      year: 'numeric', month: 'short', day: 'numeric' 
    });
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center">
        <div className="w-12 h-12 border-4 border-[#1D3557] border-t-[#FFD23F] rounded-full animate-spin" />
      </div>
    );
  }

  const stats = {
    total: subscriptions.length,
    active: subscriptions.filter(s => s.is_active && !isExpired(s.end_date)).length,
    expired: subscriptions.filter(s => isExpired(s.end_date)).length,
    revenue: subscriptions.filter(s => s.payment_status === 'completed').reduce((sum, s) => sum + (s.amount || 0), 0),
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      {/* Header */}
      <div className="bg-[#1D3557] text-white px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center gap-4">
          <button onClick={() => navigate('/admin')} className="hover:bg-white/10 p-2 rounded-lg">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-xl font-bold" style={{ fontFamily: 'Fredoka' }}>Subscription Management</h1>
            <p className="text-sm text-gray-300">Manage plans, pricing, and subscriber access</p>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto p-6">
        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <CreditCard className="w-6 h-6 text-[#3D5A80] mb-1" />
            <p className="text-2xl font-bold text-[#1D3557]">{stats.total}</p>
            <p className="text-sm text-gray-500">Total Subscriptions</p>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <Users className="w-6 h-6 text-[#06D6A0] mb-1" />
            <p className="text-2xl font-bold text-[#06D6A0]">{stats.active}</p>
            <p className="text-sm text-gray-500">Active</p>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <CalendarIcon className="w-6 h-6 text-[#EE6C4D] mb-1" />
            <p className="text-2xl font-bold text-[#EE6C4D]">{stats.expired}</p>
            <p className="text-sm text-gray-500">Expired</p>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <DollarSign className="w-6 h-6 text-[#FFD23F] mb-1" />
            <p className="text-2xl font-bold text-[#1D3557]">₹{stats.revenue.toLocaleString('en-IN')}</p>
            <p className="text-sm text-gray-500">Total Revenue</p>
          </div>
        </div>

        {/* Source breakdown — paid orders per utm_source, respects the date filter */}
        {sourceBreakdownSorted.length > 0 && (
          <div className="bg-white rounded-xl border border-gray-200 p-4 mb-6" data-testid="source-breakdown">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
              Paid orders by source{(dateFrom || dateTo) ? ' (date-filtered)' : ''}
            </p>
            <div className="flex flex-wrap gap-2">
              {sourceBreakdownSorted.map(([src, count]) => (
                <button
                  key={src}
                  data-testid={`source-breakdown-${src}`}
                  onClick={() => setSourceFilter(sourceFilter === src ? 'all' : src)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                    sourceFilter === src
                      ? 'bg-[#1D3557] text-white border-[#1D3557]'
                      : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                  }`}
                >
                  {src} · {count}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-2 mb-6">
          {[
            { id: 'subscriptions', label: 'Subscriptions', icon: CreditCard },
            { id: 'leads', label: `Checkout Leads${checkoutLeads.length ? ` (${checkoutLeads.length})` : ''}`, icon: Users },
            { id: 'pricing', label: 'Plan Pricing', icon: DollarSign },
            { id: 'batches', label: 'Money Masters Batches', icon: CalendarIcon },
            { id: 'referral', label: `Referral Codes${referralCodes.length ? ` (${referralCodes.length})` : ''}`, icon: Tag },
          ].map((tab) => (
            <button
              key={tab.id}
              data-testid={`admin-sub-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2 rounded-lg font-medium flex items-center gap-2 transition-colors ${
                activeTab === tab.id 
                  ? 'bg-[#1D3557] text-white' 
                  : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'
              }`}
            >
              <tab.icon className="w-4 h-4" />
              {tab.label}
            </button>
          ))}
        </div>

        {/* Subscriptions Tab */}
        {activeTab === 'subscriptions' && (
          <div className="bg-white rounded-xl border border-gray-200">
            {/* Active / Inactive sub-tabs */}
            <div className="px-4 pt-4">
              <div className="flex gap-1 border-b border-gray-200" data-testid="sub-status-tabs">
                {[
                  { id: 'active', label: 'Active', count: activeSubs.length, color: 'text-[#06D6A0]' },
                  { id: 'inactive', label: 'Inactive', count: inactiveSubs.length, color: 'text-[#EE6C4D]' },
                ].map((t) => {
                  const isOn = subStatusTab === t.id;
                  return (
                    <button
                      key={t.id}
                      onClick={() => setSubStatusTab(t.id)}
                      data-testid={`sub-status-tab-${t.id}`}
                      className={`px-4 py-2 -mb-px text-sm font-medium flex items-center gap-2 border-b-2 transition-colors ${
                        isOn
                          ? `border-[#1D3557] text-[#1D3557]`
                          : 'border-transparent text-gray-500 hover:text-gray-700'
                      }`}
                    >
                      <span className={isOn ? t.color : ''}>●</span>
                      {t.label}
                      <span className={`text-xs px-1.5 py-0.5 rounded ${isOn ? 'bg-[#1D3557] text-white' : 'bg-gray-100 text-gray-600'}`}>
                        {t.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="p-4 border-b border-gray-200 space-y-3">
              <div className="flex items-center gap-3">
                <Search className="w-4 h-4 text-gray-400" />
                <Input
                  data-testid="subscription-search"
                  placeholder="Search by name, email, or ID..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="border-0 focus-visible:ring-0 p-0"
                />
                <Button variant="outline" size="sm" onClick={fetchData}>
                  <RefreshCw className="w-4 h-4" />
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={deleteAllInactive}
                  data-testid="delete-all-inactive-subs-btn"
                  className="whitespace-nowrap"
                >
                  <Trash2 className="w-4 h-4 mr-1" /> Delete Inactive
                </Button>
              </div>
              <div className="flex items-center gap-3 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <Filter className="w-3.5 h-3.5 text-gray-400" />
                  <Select value={durationFilter} onValueChange={setDurationFilter}>
                    <SelectTrigger className="w-36 h-8 text-xs" data-testid="sub-duration-filter">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Durations</SelectItem>
                      <SelectItem value="1_day">1 Day</SelectItem>
                      <SelectItem value="1_month">1 Month</SelectItem>
                      <SelectItem value="6_months">6 Months</SelectItem>
                      <SelectItem value="annual">Annual</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {/* Source filter — dynamically populated from actual subscription data */}
                <div className="flex items-center gap-1.5">
                  <Select value={sourceFilter} onValueChange={setSourceFilter}>
                    <SelectTrigger className="w-36 h-8 text-xs" data-testid="sub-source-filter">
                      <SelectValue placeholder="All Sources" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Sources</SelectItem>
                      {distinctSources.map(src => (
                        <SelectItem key={src} value={src}>{src}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Popover>
                  <PopoverTrigger asChild>
                    <button className="h-8 px-3 text-xs border rounded-md flex items-center gap-1.5 hover:bg-gray-50" data-testid="sub-date-from">
                      <CalendarIcon className="w-3.5 h-3.5 text-gray-400" />
                      {dateFrom ? dateFrom.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'From'}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar mode="single" selected={dateFrom} onSelect={setDateFrom} />
                  </PopoverContent>
                </Popover>
                <span className="text-gray-400 text-xs">to</span>
                <Popover>
                  <PopoverTrigger asChild>
                    <button className="h-8 px-3 text-xs border rounded-md flex items-center gap-1.5 hover:bg-gray-50" data-testid="sub-date-to">
                      <CalendarIcon className="w-3.5 h-3.5 text-gray-400" />
                      {dateTo ? dateTo.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'To'}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar mode="single" selected={dateTo} onSelect={setDateTo} />
                  </PopoverContent>
                </Popover>
                {(durationFilter !== 'all' || dateFrom || dateTo || sourceFilter !== 'all') && (
                  <button
                    onClick={() => { setDurationFilter('all'); setDateFrom(null); setDateTo(null); setSourceFilter('all'); }}
                    className="h-8 px-2 text-xs text-red-500 hover:bg-red-50 rounded-md flex items-center gap-1"
                    data-testid="clear-sub-filters"
                  >
                    <X className="w-3.5 h-3.5" /> Clear
                  </button>
                )}
                <span className="text-xs text-gray-400 ml-auto" data-testid="sub-count-label">{filteredSubs.length} {subStatusTab} subscriptions</span>
              </div>
            </div>
            
            {filteredSubs.length === 0 ? (
              <div className="p-8 text-center text-gray-500">
                <CreditCard className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                <p className="font-medium">No subscriptions found</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 text-left">
                      <th className="px-4 py-3 font-medium text-gray-600">Subscriber</th>
                      <th className="px-4 py-3 font-medium text-gray-600">Plan</th>
                      <th className="px-4 py-3 font-medium text-gray-600">Duration</th>
                      <th className="px-4 py-3 font-medium text-gray-600">Children</th>
                      <th className="px-4 py-3 font-medium text-gray-600">Amount</th>
                      <th className="px-4 py-3 font-medium text-gray-600">Start</th>
                      <th className="px-4 py-3 font-medium text-gray-600">Expires</th>
                      <th className="px-4 py-3 font-medium text-gray-600">Source</th>
                      <th className="px-4 py-3 font-medium text-gray-600">Status</th>
                      <th className="px-4 py-3 font-medium text-gray-600 text-center">Users</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSubs.map((sub) => (
                      <tr key={sub.subscription_id} className="border-t border-gray-100 hover:bg-gray-50">
                        <td className="px-4 py-3">
                          <p className="font-medium text-[#1D3557]">{sub.subscriber_name}</p>
                          <p className="text-xs text-gray-500">{sub.subscriber_email}</p>
                          <div className="flex gap-1 mt-0.5 flex-wrap">
                            {sub.granted_by_admin && <span className="text-[10px] bg-blue-50 text-blue-600 px-1.5 py-0.5 rounded">Admin Granted</span>}
                            {sub.is_renewal && <span className="text-[10px] bg-amber-50 text-amber-700 px-1.5 py-0.5 rounded font-medium" data-testid={`renewal-badge-${sub.subscription_id}`}>Renewed</span>}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {sub.plan_type === 'money_masters' ? (
                            <div>
                              <span className="font-medium">{PLAN_LABELS.money_masters}</span>
                              <p className="text-[11px] text-purple-600">{sub.batch_name} &middot; {GRADE_LABELS[sub.grade] || `Grade ${sub.grade}`}</p>
                            </div>
                          ) : (
                            <div>
                              <span className="font-medium">{PLAN_LABELS[sub.plan_type] || sub.plan_type}</span>
                              <p className="text-[11px] text-blue-600">Financial Literacy</p>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">{sub.duration_label || DURATION_LABELS[sub.duration]}</td>
                        <td className="px-4 py-3 text-center">{sub.num_children}</td>
                        <td className="px-4 py-3 font-medium">{sub.amount ? `₹${sub.amount.toLocaleString('en-IN')}` : 'Free'}</td>
                        <td className="px-4 py-3">{formatDate(sub.start_date)}</td>
                        <td className="px-4 py-3">{formatDate(sub.end_date)}</td>
                        <td className="px-4 py-3" data-testid={`sub-source-${sub.subscription_id}`}>
                          {sub.source?.last_touch ? (
                            <div
                              title={sub.source.first_touch
                                ? `First touch: ${[sub.source.first_touch.utm_source, sub.source.first_touch.utm_campaign, sub.source.first_touch.utm_content].filter(Boolean).join(' / ')}`
                                : undefined}
                            >
                              <span className="text-xs font-medium text-[#1D3557] bg-[#E0FBFC] px-2 py-0.5 rounded">
                                {sub.source.last_touch.utm_source}
                              </span>
                              {sub.source.last_touch.utm_campaign && (
                                <p className="text-[10px] text-gray-500 mt-0.5">
                                  {[sub.source.last_touch.utm_campaign, sub.source.last_touch.utm_content].filter(Boolean).join(' / ')}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-gray-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {(() => {
                            const expired = isExpired(sub.end_date);
                            if (sub.payment_status !== 'completed') {
                              return <span className="text-[10px] bg-yellow-50 text-yellow-700 px-2 py-0.5 rounded font-medium">{sub.payment_status || 'Pending'}</span>;
                            }
                            if (expired) return <span className="text-[10px] bg-red-50 text-red-600 px-2 py-0.5 rounded font-medium">Expired</span>;
                            if (!sub.is_active) return <span className="text-[10px] bg-gray-100 text-gray-600 px-2 py-0.5 rounded font-medium">Deactivated</span>;
                            return <span className="text-[10px] bg-green-50 text-green-700 px-2 py-0.5 rounded font-medium">Active</span>;
                          })()}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              data-testid={`view-linked-users-${sub.subscription_id}`}
                              onClick={() => setLinkedUsersDialog({ open: true, sub })}
                              className="p-1.5 rounded-md hover:bg-[#1D3557]/10 text-[#3D5A80] transition-colors"
                              title="View linked users"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              data-testid={`toggle-sub-${sub.subscription_id}`}
                              onClick={() => toggleSubscription(sub.subscription_id)}
                              className="p-1.5 rounded-md hover:bg-amber-50 text-amber-600 transition-colors"
                              title={sub.is_active ? 'Deactivate' : 'Activate'}
                            >
                              {sub.is_active ? <ToggleRight className="w-4 h-4" /> : <ToggleLeft className="w-4 h-4" />}
                            </button>
                            <button
                              data-testid={`delete-sub-${sub.subscription_id}`}
                              onClick={() => deleteSubscription(sub.subscription_id)}
                              className="p-1.5 rounded-md hover:bg-red-50 text-red-500 transition-colors"
                              title="Delete permanently"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Leads Tab */}
        {activeTab === 'leads' && (
          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-[#1D3557]">Checkout Leads</h3>
                <p className="text-sm text-gray-500">Users who showed interest but didn't complete payment</p>
              </div>
              {checkoutLeads.length > 0 && (
                <div className="flex gap-2">
                  {selectedLeads.size > 0 && (
                    <Button size="sm" variant="destructive" onClick={bulkDeleteLeads} data-testid="bulk-delete-leads">
                      <Trash2 className="w-3 h-3 mr-1" />Delete {selectedLeads.size}
                    </Button>
                  )}
                  <Button size="sm" variant="outline" data-testid="download-leads-csv" onClick={() => downloadCSV(
                    checkoutLeads,
                    ['created_at','name','email','phone','plan_type','duration','num_children','lead_status'],
                    'checkout_leads.csv'
                  )}>
                    <Download className="w-3 h-3 mr-1" />CSV
                  </Button>
                </div>
              )}
            </div>
            {checkoutLeads.length === 0 ? (
              <div className="p-8 text-center text-gray-500">No unconverted leads yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm" data-testid="checkout-leads-table">
                  <thead className="bg-gray-50 border-b border-gray-200">
                    <tr>
                      <th className="py-3 px-2 w-8"><input type="checkbox" checked={selectedLeads.size === checkoutLeads.length && checkoutLeads.length > 0} onChange={() => setSelectedLeads(prev => prev.size === checkoutLeads.length ? new Set() : new Set(checkoutLeads.map(l => l.lead_id)))} /></th>
                      <th className="text-left px-4 py-3 font-medium text-gray-600">Name</th>
                      <th className="text-left px-4 py-3 font-medium text-gray-600">Email</th>
                      <th className="text-left px-4 py-3 font-medium text-gray-600">Phone</th>
                      <th className="text-left px-4 py-3 font-medium text-gray-600">Plan</th>
                      <th className="text-left px-4 py-3 font-medium text-gray-600">Duration</th>
                      <th className="text-left px-4 py-3 font-medium text-gray-600">Children</th>
                      <th className="text-left px-4 py-3 font-medium text-gray-600">Last Activity</th>
                      <th className="text-left px-4 py-3 font-medium text-gray-600">Status</th>
                      <th className="py-3 px-2 w-10"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {checkoutLeads.map((lead, idx) => (
                      <tr key={lead.lead_id || idx} className="border-b border-gray-100 hover:bg-gray-50">
                        <td className="py-3 px-2"><input type="checkbox" checked={selectedLeads.has(lead.lead_id)} onChange={() => setSelectedLeads(prev => { const s = new Set(prev); s.has(lead.lead_id) ? s.delete(lead.lead_id) : s.add(lead.lead_id); return s; })} /></td>
                        <td className="px-4 py-3 font-medium text-gray-800">{lead.name || '-'}</td>
                        <td className="px-4 py-3 text-blue-600">{lead.email}</td>
                        <td className="px-4 py-3">{lead.phone || '-'}</td>
                        <td className="px-4 py-3">{PLAN_LABELS[lead.plan_type] || lead.plan_type || '-'}</td>
                        <td className="px-4 py-3">{DURATION_LABELS[lead.duration] || lead.duration || '-'}</td>
                        <td className="px-4 py-3 text-center">{lead.num_children || '-'}</td>
                        <td className="px-4 py-3 text-gray-500">{formatDate(lead.updated_at || lead.created_at)}</td>
                        <td className="px-4 py-3">
                          {(() => {
                            const s = LEAD_STATUS_MAP[lead.lead_status] || LEAD_STATUS_MAP.form_closed;
                            return <span className={`px-2 py-1 rounded-full text-xs font-medium ${s.cls}`}>{s.label}</span>;
                          })()}
                        </td>
                        <td className="py-3 px-2">
                          <button onClick={() => deleteLead(lead.lead_id)} className="p-1 rounded hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors" title="Delete">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Pricing Tab */}
        {activeTab === 'pricing' && editingConfig && (
          <div className="space-y-6">
            {['single_parent', 'two_parents'].map((planType) => (
              <div key={planType} className="bg-white rounded-xl border border-gray-200 overflow-hidden">
                <div className="px-6 py-4 bg-gray-50 border-b border-gray-200">
                  <h3 className="text-lg font-bold text-[#1D3557]">{PLAN_LABELS[planType]} Plan</h3>
                  <p className="text-sm text-gray-500">
                    {planType === 'single_parent' ? '1 parent' : '2 parents'} + base 1 child included
                  </p>
                </div>
                <div className="p-6">
                  <div className="grid md:grid-cols-2 gap-4">
                    {Object.keys(DURATION_LABELS).map((duration) => {
                      const config = editingConfig[planType]?.[duration] || {};
                      const childPrices = config.child_prices || [0, 0, 0, 0];
                      return (
                        <div key={duration} className="border border-gray-200 rounded-lg p-4">
                          <h4 className="font-bold text-[#1D3557] mb-3">{DURATION_LABELS[duration]}</h4>
                          <div className="space-y-3">
                            <div>
                              <label className="text-xs font-medium text-gray-500">Base Price (₹) - includes 1 child</label>
                              <Input
                                data-testid={`config-base-${planType}-${duration}`}
                                type="number"
                                value={config.base_price || ''}
                                onChange={(e) => {
                                  const newConfig = { ...editingConfig };
                                  newConfig[planType][duration].base_price = parseInt(e.target.value) || 0;
                                  setEditingConfig({ ...newConfig });
                                }}
                              />
                            </div>
                            <div>
                              <label className="text-xs font-medium text-gray-500 block mb-1">Additional Child Prices (₹)</label>
                              <div className="grid grid-cols-2 gap-2">
                                {['2nd', '3rd', '4th', '5th'].map((label, idx) => (
                                  <div key={idx}>
                                    <label className="text-[10px] text-gray-400">{label} child</label>
                                    <Input
                                      data-testid={`config-child-${idx}-${planType}-${duration}`}
                                      type="number"
                                      value={childPrices[idx] || ''}
                                      onChange={(e) => {
                                        const newConfig = JSON.parse(JSON.stringify(editingConfig));
                                        if (!newConfig[planType][duration].child_prices) {
                                          newConfig[planType][duration].child_prices = [0, 0, 0, 0];
                                        }
                                        newConfig[planType][duration].child_prices[idx] = parseInt(e.target.value) || 0;
                                        setEditingConfig(newConfig);
                                      }}
                                      className="h-8 text-sm"
                                    />
                                  </div>
                                ))}
                              </div>
                            </div>
                            <div>
                              <label className="text-xs font-medium text-gray-500">Discount % (controls "Launch price" pill visibility)</label>
                              <Input
                                data-testid={`config-discount-${planType}-${duration}`}
                                type="number"
                                min="0"
                                max="90"
                                placeholder="0"
                                value={config.discount_percent || ''}
                                onChange={(e) => {
                                  const newConfig = { ...editingConfig };
                                  newConfig[planType][duration].discount_percent = parseInt(e.target.value) || 0;
                                  setEditingConfig({ ...newConfig });
                                }}
                                className="h-8 text-sm"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="text-xs font-medium text-gray-500">Launch price ends on (date)</label>
                              <Input
                                data-testid={`config-end-date-${planType}-${duration}`}
                                type="date"
                                value={config.discount_end_date || ''}
                                onChange={(e) => {
                                  const newConfig = JSON.parse(JSON.stringify(editingConfig));
                                  newConfig[planType][duration].discount_end_date = e.target.value || null;
                                  setEditingConfig(newConfig);
                                }}
                                className="h-8 text-sm"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="text-xs font-medium text-gray-500">Future price ₹ (shown in "Goes up to" hint)</label>
                              <Input
                                data-testid={`config-future-price-${planType}-${duration}`}
                                type="number"
                                min="0"
                                placeholder="e.g. 999"
                                value={config.future_price || ''}
                                onChange={(e) => {
                                  const newConfig = JSON.parse(JSON.stringify(editingConfig));
                                  newConfig[planType][duration].future_price = parseInt(e.target.value) || null;
                                  setEditingConfig(newConfig);
                                }}
                                className="h-8 text-sm"
                              />
                            </div>
                            <Button
                              data-testid={`save-config-${planType}-${duration}`}
                              onClick={() => savePlanConfig(planType, duration)}
                              disabled={savingConfig}
                              size="sm"
                              className="w-full bg-[#1D3557] hover:bg-[#2D4A6F]"
                            >
                              <Save className="w-3 h-3 mr-1" />
                              Save
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Money Masters Batches Tab */}
        {activeTab === 'batches' && (
          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-[#1D3557]">Money Masters & Entrepreneurship Batches</h3>
                <p className="text-sm text-gray-500">Grade-specific cohorts parents can buy standalone, includes that batch's live classes</p>
              </div>
              <Button
                data-testid="create-batch-btn"
                size="sm"
                onClick={() => openBatchDialog()}
                className="bg-[#1D3557] hover:bg-[#2D4A6F] text-white"
              >
                + New Batch
              </Button>
            </div>
            {batches.length === 0 ? (
              <div className="p-8 text-center text-gray-500">
                <CalendarIcon className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                <p className="font-medium">No batches yet — create one to start selling Money Masters</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm" data-testid="batches-table">
                  <thead>
                    <tr className="bg-gray-50 text-left">
                      <th className="px-4 py-3 font-medium text-gray-600">Batch</th>
                      <th className="px-4 py-3 font-medium text-gray-600">Grade</th>
                      <th className="px-4 py-3 font-medium text-gray-600">Start</th>
                      <th className="px-4 py-3 font-medium text-gray-600">End</th>
                      <th className="px-4 py-3 font-medium text-gray-600">Price</th>
                      <th className="px-4 py-3 font-medium text-gray-600 text-center">Enrolled</th>
                      <th className="px-4 py-3 font-medium text-gray-600">Status</th>
                      <th className="px-4 py-3 font-medium text-gray-600 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {batches.map((b) => (
                      <tr key={b.batch_id} className="border-t border-gray-100 hover:bg-gray-50" data-testid={`batch-row-${b.batch_id}`}>
                        <td className="px-4 py-3 font-medium text-[#1D3557]">{b.name}</td>
                        <td className="px-4 py-3">{(b.grades || []).map((g) => GRADE_LABELS[g] || `Grade ${g}`).join(', ')}</td>
                        <td className="px-4 py-3">{formatDate(b.start_date)}</td>
                        <td className="px-4 py-3">{formatDate(b.end_date)}</td>
                        <td className="px-4 py-3 font-medium">₹{b.price?.toLocaleString('en-IN')}</td>
                        <td className="px-4 py-3 text-center">{b.enrolled_count || 0}</td>
                        <td className="px-4 py-3">
                          <button
                            data-testid={`toggle-batch-${b.batch_id}`}
                            onClick={() => toggleBatchActive(b)}
                            className={`text-[10px] px-2 py-0.5 rounded font-medium ${
                              b.is_active && new Date(b.end_date) > new Date()
                                ? 'bg-green-50 text-green-700'
                                : 'bg-gray-100 text-gray-600'
                            }`}
                          >
                            {new Date(b.end_date) <= new Date() ? 'Ended' : b.is_active ? 'Open' : 'Closed'}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              data-testid={`edit-batch-${b.batch_id}`}
                              onClick={() => openBatchDialog(b)}
                              className="p-1.5 rounded-md hover:bg-[#1D3557]/10 text-[#3D5A80] transition-colors"
                              title="Edit batch"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              data-testid={`delete-batch-${b.batch_id}`}
                              onClick={() => deleteBatch(b.batch_id)}
                              className="p-1.5 rounded-md hover:bg-red-50 text-red-500 transition-colors"
                              title="Delete permanently"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Referral Codes Tab */}
        {activeTab === 'referral' && (
          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-[#1D3557]">Referral Codes</h3>
                <p className="text-sm text-gray-500">Create discount codes for platform plans and Money Masters batches. Checkout rejects codes that don&apos;t exist.</p>
              </div>
              <Button
                data-testid="create-referral-btn"
                size="sm"
                onClick={() => openReferralDialog()}
                className="bg-[#1D3557] hover:bg-[#2D4A6F] text-white"
              >
                + New Referral Code
              </Button>
            </div>
            {referralCodes.length === 0 ? (
              <div className="p-8 text-center text-gray-500">
                <Tag className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                <p className="font-medium">No referral codes yet — create one to offer discounts</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm" data-testid="referral-codes-table">
                  <thead>
                    <tr className="bg-gray-50 text-left">
                      <th className="px-4 py-3 font-medium text-gray-600">Code</th>
                      <th className="px-4 py-3 font-medium text-gray-600">Discount</th>
                      <th className="px-4 py-3 font-medium text-gray-600">Applies To</th>
                      <th className="px-4 py-3 font-medium text-gray-600 text-center">Uses</th>
                      <th className="px-4 py-3 font-medium text-gray-600">Status</th>
                      <th className="px-4 py-3 font-medium text-gray-600 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {referralCodes.map((c) => (
                      <tr key={c.referral_id} className="border-t border-gray-100 hover:bg-gray-50" data-testid={`referral-row-${c.referral_id}`}>
                        <td className="px-4 py-3 font-bold text-[#1D3557]">{c.code}</td>
                        <td className="px-4 py-3">{c.discount_percent}%</td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {(c.applicable_plans || []).map((p, idx) => (
                              <span key={`p-${idx}`} className="text-[10px] bg-[#E0FBFC] text-[#1D3557] px-2 py-0.5 rounded-full">
                                {PLAN_LABELS[p.plan_type]} · {DURATION_LABELS[p.duration]}
                              </span>
                            ))}
                            {(c.applicable_batches || []).map((bid) => (
                              <span key={bid} className="text-[10px] bg-[#F3E8FF] text-[#5B21B6] px-2 py-0.5 rounded-full">
                                {batches.find((b) => b.batch_id === bid)?.name || 'Batch'}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center">{c.usage_count || 0}</td>
                        <td className="px-4 py-3">
                          <button
                            data-testid={`toggle-referral-${c.referral_id}`}
                            onClick={() => toggleReferralActive(c)}
                            className={`text-[10px] px-2 py-0.5 rounded font-medium ${
                              c.is_active ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-600'
                            }`}
                          >
                            {c.is_active ? 'Active' : 'Inactive'}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              data-testid={`edit-referral-${c.referral_id}`}
                              onClick={() => openReferralDialog(c)}
                              className="p-1.5 rounded-md hover:bg-[#1D3557]/10 text-[#3D5A80] transition-colors"
                              title="Edit referral code"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              data-testid={`delete-referral-${c.referral_id}`}
                              onClick={() => deleteReferralCode(c.referral_id)}
                              className="p-1.5 rounded-md hover:bg-red-50 text-red-500 transition-colors"
                              title="Delete permanently"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Referral Code Create/Edit Dialog */}
      <Dialog open={referralDialog.open} onOpenChange={(open) => setReferralDialog({ open, editingId: open ? referralDialog.editingId : null })}>
        <DialogContent className="max-w-md" data-testid="referral-dialog">
          <DialogHeader>
            <DialogTitle className="text-[#1D3557]" style={{ fontFamily: 'Fredoka' }}>
              {referralDialog.editingId ? 'Edit Referral Code' : 'New Referral Code'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-bold text-[#1D3557] mb-1 block">Code</label>
              <Input
                data-testid="referral-code-input"
                placeholder="e.g. WELCOME25"
                value={referralForm.code}
                disabled={!!referralDialog.editingId}
                onChange={(e) => setReferralForm(prev => ({ ...prev, code: e.target.value.toUpperCase() }))}
              />
            </div>
            <div>
              <label className="text-sm font-bold text-[#1D3557] mb-1 block">Discount %</label>
              <Select
                value={referralForm.discount_percent ? String(referralForm.discount_percent) : ''}
                onValueChange={(v) => setReferralForm(prev => ({ ...prev, discount_percent: v }))}
              >
                <SelectTrigger data-testid="referral-discount-select"><SelectValue placeholder="Select discount %" /></SelectTrigger>
                <SelectContent>
                  {REFERRAL_DISCOUNT_OPTIONS.map((d) => (
                    <SelectItem key={d} value={String(d)}>{d}%</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-sm font-bold text-[#1D3557] mb-1 block">Platform Subscription Plans</label>
              <div className="flex flex-wrap gap-2" data-testid="referral-plan-chips">
                {PLATFORM_PLAN_COMBOS.map(({ plan_type, duration }) => (
                  <button
                    key={`${plan_type}-${duration}`}
                    type="button"
                    data-testid={`referral-plan-checkbox-${plan_type}-${duration}`}
                    onClick={() => toggleReferralPlan(plan_type, duration)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all ${
                      isReferralPlanSelected(plan_type, duration)
                        ? 'bg-[#1D3557] text-white border-[#1D3557]'
                        : 'bg-white text-[#1D3557] border-[#1D3557]/30 hover:border-[#1D3557]'
                    }`}
                  >
                    {PLAN_LABELS[plan_type]} · {DURATION_LABELS[duration]}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="text-sm font-bold text-[#1D3557] mb-1 block">Money Masters Batches</label>
              {batches.length === 0 ? (
                <p className="text-xs text-gray-400">No batches created yet</p>
              ) : (
                <div className="flex flex-wrap gap-2" data-testid="referral-batch-chips">
                  {batches.map((b) => (
                    <button
                      key={b.batch_id}
                      type="button"
                      data-testid={`referral-batch-checkbox-${b.batch_id}`}
                      onClick={() => toggleReferralBatch(b.batch_id)}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all ${
                        referralForm.applicable_batches.includes(b.batch_id)
                          ? 'bg-[#7C3AED] text-white border-[#7C3AED]'
                          : 'bg-white text-[#5B21B6] border-[#5B21B6]/30 hover:border-[#5B21B6]'
                      }`}
                    >
                      {b.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <p className="text-xs text-gray-500">A code can apply across multiple plans and batches at once.</p>
            <Button
              data-testid="save-referral-btn"
              onClick={saveReferralCode}
              disabled={savingReferral}
              className="w-full bg-[#1D3557] hover:bg-[#2D4A6F]"
            >
              <Save className="w-4 h-4 mr-1" />
              {savingReferral ? 'Saving...' : referralDialog.editingId ? 'Save Changes' : 'Create Referral Code'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Batch Create/Edit Dialog */}
      <Dialog open={batchDialog.open} onOpenChange={(open) => setBatchDialog({ open, editingId: open ? batchDialog.editingId : null })}>
        <DialogContent className="max-w-md" data-testid="batch-dialog">
          <DialogHeader>
            <DialogTitle className="text-[#1D3557]" style={{ fontFamily: 'Fredoka' }}>
              {batchDialog.editingId ? 'Edit Batch' : 'New Money Masters Batch'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-bold text-[#1D3557] mb-1 block">Batch Name</label>
              <Input
                data-testid="batch-name-input"
                placeholder="e.g. Money Masters — Grade 3 — Sep Batch"
                value={batchForm.name}
                onChange={(e) => setBatchForm(prev => ({ ...prev, name: e.target.value }))}
              />
            </div>
            <div>
              <label className="text-sm font-bold text-[#1D3557] mb-1 block">Grades</label>
              <div className="flex flex-wrap gap-2" data-testid="batch-grade-chips">
                {GRADE_LABELS.map((label, idx) => (
                  <button
                    key={idx}
                    type="button"
                    data-testid={`batch-grade-chip-${idx}`}
                    onClick={() => toggleBatchGrade(String(idx))}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all ${
                      batchForm.grades.includes(String(idx))
                        ? 'bg-[#1D3557] text-white border-[#1D3557]'
                        : 'bg-white text-[#1D3557] border-[#1D3557]/30 hover:border-[#1D3557]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-bold text-[#1D3557] mb-1 block">Start Date</label>
                <Popover>
                  <PopoverTrigger asChild>
                    <button data-testid="batch-start-date" className="w-full h-10 px-3 text-sm border rounded-md flex items-center gap-2 hover:bg-gray-50">
                      <CalendarIcon className="w-4 h-4 text-gray-400" />
                      {batchForm.start_date ? batchForm.start_date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Pick date'}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar mode="single" showOutsideDays={false} selected={batchForm.start_date} onSelect={(d) => setBatchForm(prev => ({ ...prev, start_date: d }))} />
                  </PopoverContent>
                </Popover>
              </div>
              <div>
                <label className="text-sm font-bold text-[#1D3557] mb-1 block">End Date</label>
                <Popover>
                  <PopoverTrigger asChild>
                    <button data-testid="batch-end-date" className="w-full h-10 px-3 text-sm border rounded-md flex items-center gap-2 hover:bg-gray-50">
                      <CalendarIcon className="w-4 h-4 text-gray-400" />
                      {batchForm.end_date ? batchForm.end_date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Pick date'}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      showOutsideDays={false}
                      selected={batchForm.end_date}
                      onSelect={(d) => setBatchForm(prev => ({ ...prev, end_date: d }))}
                      disabled={batchForm.start_date ? { before: batchForm.start_date } : undefined}
                      fromDate={batchForm.start_date || undefined}
                    />
                  </PopoverContent>
                </Popover>
              </div>
            </div>
            <div>
              <label className="text-sm font-bold text-[#1D3557] mb-1 block">Subscription Price (₹)</label>
              <Input
                data-testid="batch-price-input"
                type="number"
                placeholder="e.g. 999"
                value={batchForm.price}
                onChange={(e) => setBatchForm(prev => ({ ...prev, price: e.target.value }))}
              />
            </div>
            <div>
              <label className="text-sm font-bold text-[#1D3557] mb-1 block">Offer Discount % (optional)</label>
              <Input
                data-testid="batch-discount-input"
                type="number"
                min="0"
                max="90"
                placeholder="e.g. 25"
                value={batchForm.discount_percent}
                onChange={(e) => setBatchForm(prev => ({ ...prev, discount_percent: e.target.value }))}
              />
              <p className="text-xs text-gray-500 mt-1">Shows a strikethrough "original price" next to the price above on the public batch card, framed as a limited-time offer.</p>
            </div>
            <div>
              <label className="text-sm font-bold text-[#1D3557] mb-1 block">Description (optional)</label>
              <Textarea
                data-testid="batch-description-input"
                placeholder="e.g. 12 live classes, weekly worksheets, and a graduation certificate"
                rows={3}
                value={batchForm.description}
                onChange={(e) => setBatchForm(prev => ({ ...prev, description: e.target.value }))}
              />
              <p className="text-xs text-gray-500 mt-1">Shown to parents on the batch's public listing card — great place for number of classes, schedule days, or anything else worth calling out.</p>
            </div>
            <Button
              data-testid="save-batch-btn"
              onClick={saveBatch}
              disabled={savingBatch}
              className="w-full bg-[#1D3557] hover:bg-[#2D4A6F]"
            >
              <Save className="w-4 h-4 mr-1" />
              {savingBatch ? 'Saving...' : batchDialog.editingId ? 'Save Changes' : 'Create Batch'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Linked Users Dialog */}
      <Dialog open={linkedUsersDialog.open} onOpenChange={(open) => setLinkedUsersDialog({ open, sub: open ? linkedUsersDialog.sub : null })}>
        <DialogContent className="max-w-md" data-testid="linked-users-dialog">
          <DialogHeader>
            <DialogTitle className="text-[#1D3557]" style={{ fontFamily: 'Fredoka' }}>Linked Users</DialogTitle>
            {linkedUsersDialog.sub && (
              <p className="text-sm text-gray-500">
                {linkedUsersDialog.sub.subscriber_name} &middot; {linkedUsersDialog.sub.subscription_id}
              </p>
            )}
          </DialogHeader>
          {linkedUsersDialog.sub && (
            <div className="space-y-3 mt-2">
              {(linkedUsersDialog.sub.linked_users || []).length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-4">No linked accounts found</p>
              ) : (
                linkedUsersDialog.sub.linked_users.map((lu, idx) => (
                  <div key={idx} className="border border-gray-200 rounded-lg p-3">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-[#1D3557] text-white capitalize">{lu.role}</span>
                      <span className="font-medium text-sm text-[#1D3557]">{lu.name}</span>
                    </div>
                    <p className="text-xs text-gray-500 mt-0.5 ml-[52px]">{lu.email}</p>
                    {lu.children && lu.children.length > 0 && (
                      <div className="mt-2 ml-4 space-y-1.5">
                        {lu.children.map((child, ci) => (
                          <div key={ci} className="flex items-center gap-2 text-sm">
                            <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-[#06D6A0]/15 text-[#06D6A0] capitalize">child</span>
                            <span className="text-gray-700">{child.name}</span>
                            <span className="text-xs text-gray-400">{child.email}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
