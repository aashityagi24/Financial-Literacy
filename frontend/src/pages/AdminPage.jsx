import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { API } from '@/App';
import { toast } from 'sonner';
import { uploadFile } from '@/utils/chunkedUpload';
import NotificationCenter from '@/components/NotificationCenter';
import { 
  Shield, ChevronLeft, ChevronRight, Users, BookOpen, BarChart3,
  Trash2, Edit2, Library, Store, TrendingUp, LogOut, User, Target, Plus, School, Video, BookMarked, Eye, EyeOff, CreditCard, Clock, Phone, Calendar as CalendarIcon, Filter, X, Download, Rocket, KeyRound
} from 'lucide-react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useAdminBackgroundSync } from '@/hooks/useAdminBackgroundSync';

// Rows drawn per page; the full list is always loaded, filtered and exported
const USERS_PER_PAGE = 100;

export default function AdminPage({ user }) {
  const navigate = useNavigate();
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [schools, setSchools] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [showCreateTestUser, setShowCreateTestUser] = useState(false);
  const [showCreateChildNoEmail, setShowCreateChildNoEmail] = useState(false);
  const [showCreateSchool, setShowCreateSchool] = useState(false);
  const [guidebook, setGuidebook] = useState({ child_guide: '', parent_guide: '', child_page_audios: [], parent_page_audios: [] });
  const [guidebookSaving, setGuidebookSaving] = useState(false);
  const [newUserForm, setNewUserForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'child',
    grade: 0
  });
  const [newTestUserForm, setNewTestUserForm] = useState({
    name: '',
    email: '',
    password: '',
    grade: 0
  });
  const [showNewTestUserPassword, setShowNewTestUserPassword] = useState(false);
  // No-email child creation form (admin → child via username + password)
  const [newChildNoEmailForm, setNewChildNoEmailForm] = useState({
    name: '',
    username: '',
    password: '',
    grade: 0,
  });
  const [showNewChildNoEmailPassword, setShowNewChildNoEmailPassword] = useState(false);
  const [lastCreatedChildCreds, setLastCreatedChildCreds] = useState(null);
  const [showNewUserPassword, setShowNewUserPassword] = useState(false);
  const [newSchoolForm, setNewSchoolForm] = useState({
    name: '',
    username: '',
    password: '',
    address: '',
    contact_email: ''
  });
  const [showNewSchoolPassword, setShowNewSchoolPassword] = useState(false);
  
  // Subscription management state
  const [subDialog, setSubDialog] = useState({ open: false, userId: null, userName: '', currentStatus: '' });
  const [resetPwDialog, setResetPwDialog] = useState({ open: false, userId: null, userName: '' });
  const [resetPwForm, setResetPwForm] = useState({ password: '', confirm: '', show: false });
  const [subDuration, setSubDuration] = useState('1_month');
  
  // Multi-select state
  const [selectedUsers, setSelectedUsers] = useState(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [enquiries, setEnquiries] = useState([]);
  const [selectedEnquiries, setSelectedEnquiries] = useState(new Set());
  const [trialEnquiries, setTrialEnquiries] = useState([]);
  const [selectedTrialEnquiries, setSelectedTrialEnquiries] = useState(new Set());
  const [trialStateFilter, setTrialStateFilter] = useState('all');
  const [trialCityFilter, setTrialCityFilter] = useState('all');
  const [callRequests, setCallRequests] = useState([]);
  const [selectedCallRequests, setSelectedCallRequests] = useState(new Set());
  const [userDateFrom, setUserDateFrom] = useState(null);
  const [userDateTo, setUserDateTo] = useState(null);
  
  // Filters for user management
  const [filters, setFilters] = useState({
    role: 'all',
    grade: 'all',
    school: 'all',
    subscription: 'all'
  });
  
  useEffect(() => {
    if (user?.role !== 'admin') {
      toast.error('Admin access required');
      navigate('/dashboard');
      return;
    }
    fetchData();
  }, [user, navigate]);
  
  useEffect(() => {
    if (activeTab === 'guidebook') {
      axios.get(`${API}/jobs/guidebook`).then(res => {
        setGuidebook({ child_guide: res.data.child_guide || '', parent_guide: res.data.parent_guide || '', child_page_audios: res.data.child_page_audios || [], parent_page_audios: res.data.parent_page_audios || [] });
      }).catch(() => {});
    }
    if (activeTab === 'enquiries') {
      axios.get(`${API}/admin/school-enquiries`).then(res => {
        setEnquiries(res.data);
      }).catch(() => {});
    }
    if (activeTab === 'trial_requests') {
      axios.get(`${API}/subscriptions/admin/trial-enquiries`).then(res => {
        setTrialEnquiries(res.data);
      }).catch(() => {});
    }
    if (activeTab === 'call_requests') {
      axios.get(`${API}/subscriptions/admin/call-requests`).then(res => {
        setCallRequests(res.data);
      }).catch(() => {});
    }
  }, [activeTab]);
  
  const fetchData = async (silent = false) => {
    try {
      const [statsRes, usersRes, schoolsRes] = await Promise.all([
        axios.get(`${API}/admin/stats`),
        axios.get(`${API}/admin/users`),
        axios.get(`${API}/admin/schools`)
      ]);
      setStats(statsRes.data);
      setUsers(usersRes.data);
      setSchools(schoolsRes.data);
    } catch (error) {
      if (!silent) toast.error('Failed to load admin data');
    } finally {
      if (!silent) setLoading(false);
    }
  };
  
  useAdminBackgroundSync(fetchData, { enabled: user?.role === 'admin' });
  
  const handleLogout = async () => {
    try {
      await axios.post(`${API}/auth/logout`);
      navigate('/');
    } catch (error) {
      console.error('Logout failed:', error);
      navigate('/');
    }
  };
  
  const handleRoleChange = async (userId, newRole) => {
    try {
      await axios.put(`${API}/admin/users/${userId}/role`, { role: newRole });
      toast.success('User role updated');
      fetchData();
    } catch (error) {
      toast.error('Failed to update role');
    }
  };
  
  const handleGradeChange = async (userId, newGrade) => {
    try {
      const gradeValue = newGrade === null ? null : parseInt(newGrade);
      await axios.put(`${API}/admin/users/${userId}/grade`, { grade: gradeValue });
      toast.success('User grade updated');
      fetchData();
    } catch (error) {
      toast.error('Failed to update grade');
    }
  };

  const handleSubscriptionChange = async (status, duration) => {
    try {
      await axios.put(`${API}/admin/users/${subDialog.userId}/subscription`, { status, duration });
      toast.success(status === 'active' ? `Subscription activated for ${subDialog.userName}` : `Subscription deactivated for ${subDialog.userName}`);
      setSubDialog({ open: false, userId: null, userName: '', currentStatus: '' });
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to update subscription');
    }
  };
  
  const [userPage, setUserPage] = useState(0);
  useEffect(() => { setUserPage(0); }, [filters, userDateFrom, userDateTo]);

  // Filter users based on selected filters
  const filteredUsers = users.filter(u => {
    if (filters.role !== 'all' && u.role !== filters.role) return false;
    if (filters.grade !== 'all') {
      if (filters.grade === 'none' && u.grade !== null && u.grade !== undefined) return false;
      if (filters.grade !== 'none' && String(u.grade) !== filters.grade) return false;
    }
    if (filters.school !== 'all') {
      if (filters.school === 'none' && u.school_id) return false;
      if (filters.school !== 'none' && u.school_id !== filters.school) return false;
    }
    if (filters.subscription !== 'all') {
      if (filters.subscription !== u.subscription_status) return false;
    }
    if (userDateFrom) {
      const d = new Date(u.created_at);
      if (d < userDateFrom) return false;
    }
    if (userDateTo) {
      const d = new Date(u.created_at);
      const end = new Date(userDateTo); end.setHours(23, 59, 59, 999);
      if (d > end) return false;
    }
    return true;
  });
  const lastUserPage = Math.max(0, Math.ceil(filteredUsers.length / USERS_PER_PAGE) - 1);
  const currentUserPage = Math.min(userPage, lastUserPage);
  const firstUserRow = currentUserPage * USERS_PER_PAGE;
  const pageUsers = filteredUsers.slice(firstUserRow, firstUserRow + USERS_PER_PAGE);
  
  const handleResetPassword = async () => {
    if (resetPwForm.password.length < 6) {
      toast.error('Password must be at least 6 characters');
      return;
    }
    if (resetPwForm.password !== resetPwForm.confirm) {
      toast.error('Passwords do not match');
      return;
    }
    try {
      await axios.put(`${API}/admin/users/${resetPwDialog.userId}/reset-password`, {
        new_password: resetPwForm.password
      });
      toast.success(`Password reset for ${resetPwDialog.userName}. They must log in again.`);
      setResetPwDialog({ open: false, userId: null, userName: '' });
      setResetPwForm({ password: '', confirm: '', show: false });
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to reset password');
    }
  };

  const handleDeleteUser = async (userId, userName) => {
    if (!confirm(`Are you sure you want to delete ${userName}? This will delete ALL their data permanently.`)) {
      return;
    }
    
    try {
      await axios.delete(`${API}/admin/users/${userId}`);
      toast.success(`User ${userName} deleted`);
      setSelectedUsers(prev => { const s = new Set(prev); s.delete(userId); return s; });
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to delete user');
    }
  };

  const handleBulkDelete = async () => {
    const count = selectedUsers.size;
    const selfSelected = selectedUsers.has(user?.user_id);
    if (selfSelected) {
      toast.error('Cannot delete your own account. Deselect yourself first.');
      return;
    }
    if (!confirm(`Are you sure you want to delete ${count} user${count > 1 ? 's' : ''}? This will permanently delete ALL their data.`)) {
      return;
    }
    
    setBulkDeleting(true);
    let deleted = 0;
    let failed = 0;
    for (const userId of selectedUsers) {
      try {
        await axios.delete(`${API}/admin/users/${userId}`);
        deleted++;
      } catch {
        failed++;
      }
    }
    setBulkDeleting(false);
    setSelectedUsers(new Set());
    toast.success(`Deleted ${deleted} user${deleted > 1 ? 's' : ''}${failed ? `, ${failed} failed` : ''}`);
    fetchData();
  };

  const toggleSelectUser = (userId) => {
    setSelectedUsers(prev => {
      const s = new Set(prev);
      if (s.has(userId)) s.delete(userId); else s.add(userId);
      return s;
    });
  };

  const toggleSelectAll = () => {
    if (selectedUsers.size === filteredUsers.length) {
      setSelectedUsers(new Set());
    } else {
      setSelectedUsers(new Set(filteredUsers.map(u => u.user_id)));
    }
  };

  const deleteEnquiry = async (id) => {
    if (!confirm('Permanently delete this enquiry?')) return;
    try {
      await axios.delete(`${API}/admin/school-enquiries/${id}`);
      setEnquiries(prev => prev.filter(e => e.enquiry_id !== id));
      setSelectedEnquiries(prev => { const s = new Set(prev); s.delete(id); return s; });
      toast.success('Enquiry deleted');
    } catch { toast.error('Failed to delete'); }
  };

  const bulkDeleteEnquiries = async () => {
    if (!selectedEnquiries.size) return;
    if (!confirm(`Delete ${selectedEnquiries.size} enquiries permanently?`)) return;
    try {
      await axios.delete(`${API}/admin/school-enquiries-bulk`, { data: { enquiry_ids: [...selectedEnquiries] } });
      setEnquiries(prev => prev.filter(e => !selectedEnquiries.has(e.enquiry_id)));
      setSelectedEnquiries(new Set());
      toast.success('Enquiries deleted');
    } catch { toast.error('Failed to delete'); }
  };

  const deleteTrialEnquiry = async (id) => {
    if (!confirm('Permanently delete this trial request?')) return;
    try {
      await axios.delete(`${API}/subscriptions/admin/trial-enquiries/${id}`);
      setTrialEnquiries(prev => prev.filter(e => e.enquiry_id !== id));
      setSelectedTrialEnquiries(prev => { const s = new Set(prev); s.delete(id); return s; });
      toast.success('Trial request deleted');
    } catch { toast.error('Failed to delete'); }
  };

  const bulkDeleteTrialEnquiries = async () => {
    if (!selectedTrialEnquiries.size) return;
    if (!confirm(`Delete ${selectedTrialEnquiries.size} trial requests permanently?`)) return;
    try {
      await axios.delete(`${API}/subscriptions/admin/trial-enquiries-bulk`, { data: { enquiry_ids: [...selectedTrialEnquiries] } });
      setTrialEnquiries(prev => prev.filter(e => !selectedTrialEnquiries.has(e.enquiry_id)));
      setSelectedTrialEnquiries(new Set());
      toast.success('Trial requests deleted');
    } catch { toast.error('Failed to delete'); }
  };

  const deleteCallRequest = async (id) => {
    if (!confirm('Permanently delete this call request?')) return;
    try {
      await axios.delete(`${API}/subscriptions/admin/call-requests/${id}`);
      setCallRequests(prev => prev.filter(e => e.request_id !== id));
      setSelectedCallRequests(prev => { const s = new Set(prev); s.delete(id); return s; });
      toast.success('Call request deleted');
    } catch { toast.error('Failed to delete'); }
  };

  const bulkDeleteCallRequests = async () => {
    if (!selectedCallRequests.size) return;
    if (!confirm(`Delete ${selectedCallRequests.size} call requests permanently?`)) return;
    try {
      await axios.delete(`${API}/subscriptions/admin/call-requests-bulk`, { data: { request_ids: [...selectedCallRequests] } });
      setCallRequests(prev => prev.filter(e => !selectedCallRequests.has(e.request_id)));
      setSelectedCallRequests(new Set());
      toast.success('Call requests deleted');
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

  
  const handleCreateUser = async () => {
    if (!newUserForm.name || !newUserForm.email) {
      toast.error('Name and email are required');
      return;
    }
    if (!newUserForm.password || newUserForm.password.length < 6) {
      toast.error('Password is required (minimum 6 characters)');
      return;
    }
    
    try {
      // Prepare data - only include grade for child role
      const userData = {
        name: newUserForm.name.trim(),
        email: newUserForm.email.trim().toLowerCase(),
        password: newUserForm.password,
        role: newUserForm.role,
        grade: newUserForm.role === 'child' ? newUserForm.grade : null
      };
      
      await axios.post(`${API}/admin/users`, userData);
      toast.success(`User ${newUserForm.name} created successfully!`);
      setShowCreateUser(false);
      setNewUserForm({ name: '', email: '', password: '', role: 'child', grade: 0 });
      fetchData();
    } catch (error) {
      console.error('Create user error:', error.response?.data);
      toast.error(error.response?.data?.detail || 'Failed to create user');
    }
  };
  
  const handleCreateTestUser = async () => {
    if (!newTestUserForm.name || !newTestUserForm.email) {
      toast.error('Name and email are required');
      return;
    }
    if (!newTestUserForm.password || newTestUserForm.password.length < 6) {
      toast.error('Password is required (minimum 6 characters)');
      return;
    }
    try {
      await axios.post(`${API}/admin/users/test-user`, {
        name: newTestUserForm.name.trim(),
        email: newTestUserForm.email.trim().toLowerCase(),
        password: newTestUserForm.password,
        grade: newTestUserForm.grade,
      });
      toast.success(`Test user ${newTestUserForm.name} created. All content unlocked.`);
      setShowCreateTestUser(false);
      setNewTestUserForm({ name: '', email: '', password: '', grade: 0 });
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to create test user');
    }
  };
  
  const handleCreateChildNoEmail = async () => {
    if (!newChildNoEmailForm.name) {
      toast.error('Name is required');
      return;
    }
    if (newChildNoEmailForm.password && newChildNoEmailForm.password.length < 6) {
      toast.error('Password must be at least 6 characters (or leave blank to auto-generate)');
      return;
    }
    try {
      const payload = {
        name: newChildNoEmailForm.name.trim(),
        role: 'child',
        grade: newChildNoEmailForm.grade,
      };
      payload.username = (newChildNoEmailForm.username || '').trim() || newChildNoEmailForm.name.trim().toLowerCase().replace(/\s+/g, '_').slice(0, 20);
      // Backend requires password — generate one client-side if admin left blank
      // so we can immediately show it back to the admin.
      payload.password = newChildNoEmailForm.password || Math.random().toString(36).slice(-10);
      const res = await axios.post(`${API}/admin/users`, payload);
      setLastCreatedChildCreds({
        name: newChildNoEmailForm.name.trim(),
        username: res.data.username || payload.username,
        password: payload.password,
      });
      toast.success(`Child ${newChildNoEmailForm.name} created — credentials shown below`);
      setNewChildNoEmailForm({ name: '', username: '', password: '', grade: 0 });
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to create child');
    }
  };
  
  const handleToggleTestMode = async (userId, currentlyTest, userName) => {
    const next = !currentlyTest;
    try {
      await axios.put(`${API}/admin/users/${userId}/test-mode`, { is_test_user: next });
      toast.success(next
        ? `${userName} is now a test user — all content unlocked`
        : `${userName} reverted to normal progressive unlock`);
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to update test mode');
    }
  };
  
  const handleCreateSchool = async () => {
    if (!newSchoolForm.name || !newSchoolForm.username || !newSchoolForm.password) {
      toast.error('Name, username and password are required');
      return;
    }
    
    try {
      await axios.post(`${API}/admin/schools`, newSchoolForm);
      toast.success(`School ${newSchoolForm.name} created`);
      setShowCreateSchool(false);
      setNewSchoolForm({ name: '', username: '', password: '', address: '', contact_email: '' });
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to create school');
    }
  };
  
  const handleDeleteSchool = async (schoolId, schoolName) => {
    if (!confirm(`Are you sure you want to delete ${schoolName}? This will unlink all associated users.`)) {
      return;
    }
    
    try {
      await axios.delete(`${API}/admin/schools/${schoolId}`);
      toast.success(`School ${schoolName} deleted`);
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to delete school');
    }
  };

  const CURRICULA = [
    { id: 'financial_literacy', name: 'Financial Literacy' },
    { id: 'money_entrepreneurship', name: 'Money Masters & Entrepreneurship' },
  ];

  const handleToggleSchoolCurriculum = async (school, curriculumId, enabled) => {
    const current = school.curricula || ['financial_literacy'];
    let next = enabled ? [...new Set([...current, curriculumId])] : current.filter(c => c !== curriculumId);
    if (next.length === 0) {
      toast.error('A school must have at least one curriculum');
      return;
    }
    // Optimistic update
    setSchools(prev => prev.map(s => s.school_id === school.school_id ? { ...s, curricula: next } : s));
    try {
      await axios.put(`${API}/admin/schools/${school.school_id}/curricula`, { curricula: next });
      toast.success('Curriculum access updated');
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to update curricula');
      fetchData();
    }
  };
  
  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center">
        <div className="animate-spin w-12 h-12 border-4 border-[#FFD23F] border-t-transparent rounded-full"></div>
      </div>
    );
  }
  
  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      {/* Header */}
      <header className="bg-white border-b shadow-sm">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <div className="w-10 h-10 bg-[#1D3557] rounded-xl flex items-center justify-center">
                  <Shield className="w-6 h-6 text-white" />
                </div>
                <h1 className="text-xl font-bold text-gray-800">Admin Dashboard</h1>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <NotificationCenter />
              <div className="flex items-center gap-2 px-3 py-2 bg-gray-100 rounded-xl">
                <User className="w-4 h-4 text-gray-600" />
                <span className="text-sm font-medium text-gray-700">{user?.email || 'Admin'}</span>
              </div>
              <button
                onClick={handleLogout}
                className="p-2 rounded-xl border border-gray-300 hover:bg-red-50 hover:border-red-300 transition-colors"
                data-testid="admin-logout-btn"
              >
                <LogOut className="w-5 h-5 text-gray-600 hover:text-red-500" />
              </button>
            </div>
          </div>
        </div>
      </header>
      
      <main className="container mx-auto px-4 py-6">
        {/* Management Cards Grid - 4 per row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
          {/* Content Management Card */}
          <Link 
            to="/admin/content" 
            className="block bg-gradient-to-r from-[#3D5A80] to-[#5A7BA0] rounded-xl p-4 hover:shadow-lg transition-shadow"
            data-testid="content-management-link"
          >
            <div className="flex flex-col items-center text-center gap-2">
              <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center">
                <Library className="w-5 h-5 text-white" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Content</h3>
                <p className="text-white/70 text-xs">Chapters & lessons</p>
              </div>
            </div>
          </Link>
          
          {/* Live Classes Card */}
          <Link 
            to="/admin/live-classes" 
            className="block bg-gradient-to-r from-[#EF476F] to-[#F87393] rounded-xl p-4 hover:shadow-lg transition-shadow"
            data-testid="live-classes-link"
          >
            <div className="flex flex-col items-center text-center gap-2">
              <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center">
                <CalendarIcon className="w-5 h-5 text-white" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Live Classes</h3>
                <p className="text-white/70 text-xs">Schedule & recordings</p>
              </div>
            </div>
          </Link>
          
          {/* Quest Management Card */}
          <Link 
            to="/admin/quests" 
            className="block bg-gradient-to-r from-[#FFD23F] to-[#FFEB99] rounded-xl p-4 hover:shadow-lg transition-shadow"
            data-testid="quest-management-link"
          >
            <div className="flex flex-col items-center text-center gap-2">
              <div className="w-10 h-10 bg-[#1D3557] rounded-xl flex items-center justify-center">
                <Target className="w-5 h-5 text-white" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#1D3557]">Quests</h3>
                <p className="text-[#1D3557]/70 text-xs">Q&A challenges</p>
              </div>
            </div>
          </Link>
          
          {/* Store Management Card */}
          <Link 
            to="/admin/store" 
            className="block bg-gradient-to-r from-[#EE6C4D] to-[#FF8A6C] rounded-xl p-4 hover:shadow-lg transition-shadow"
            data-testid="store-management-link"
          >
            <div className="flex flex-col items-center text-center gap-2">
              <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center">
                <Store className="w-5 h-5 text-white" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Store</h3>
                <p className="text-white/70 text-xs">Items & categories</p>
              </div>
            </div>
          </Link>
          
          {/* Garden Plants Management Card */}
          <Link 
            to="/admin/garden" 
            className="block bg-gradient-to-r from-[#228B22] to-[#32CD32] rounded-xl p-4 hover:shadow-lg transition-shadow"
            data-testid="garden-management-link"
          >
            <div className="flex flex-col items-center text-center gap-2">
              <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center">
                <span className="text-lg">🌱</span>
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Garden</h3>
                <p className="text-white/70 text-xs">G1-2 plants</p>
              </div>
            </div>
          </Link>
          
          {/* Stock Market Management Card */}
          <Link 
            to="/admin/stocks" 
            className="block bg-gradient-to-r from-[#1E40AF] to-[#3B82F6] rounded-xl p-4 hover:shadow-lg transition-shadow"
            data-testid="stock-management-link"
          >
            <div className="flex flex-col items-center text-center gap-2">
              <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center">
                <span className="text-lg">📈</span>
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Stocks</h3>
                <p className="text-white/70 text-xs">G3-5 market</p>
              </div>
            </div>
          </Link>
          
          {/* Badge Management Card */}
          <Link 
            to="/admin/badges" 
            className="block bg-gradient-to-r from-[#9B5DE5] to-[#B07FF0] rounded-xl p-4 hover:shadow-lg transition-shadow"
            data-testid="badge-management-link"
          >
            <div className="flex flex-col items-center text-center gap-2">
              <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center">
                <span className="text-lg">🏆</span>
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Badges</h3>
                <p className="text-white/70 text-xs">Achievements</p>
              </div>
            </div>
          </Link>
          
          {/* Investment Management Card */}
          <Link 
            to="/admin/investments" 
            className="block bg-gradient-to-r from-[#06D6A0] to-[#42E8B3] rounded-xl p-4 hover:shadow-lg transition-shadow"
            data-testid="investment-management-link"
          >
            <div className="flex flex-col items-center text-center gap-2">
              <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center">
                <TrendingUp className="w-5 h-5 text-white" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Investments</h3>
                <p className="text-white/70 text-xs">Plants & stocks</p>
              </div>
            </div>
          </Link>
          
          {/* Video Management Card */}
          <Link 
            to="/admin/video" 
            className="block bg-gradient-to-r from-[#EE6C4D] to-[#F4A261] rounded-xl p-4 hover:shadow-lg transition-shadow"
            data-testid="video-management-link"
          >
            <div className="flex flex-col items-center text-center gap-2">
              <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center">
                <Video className="w-5 h-5 text-white" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Video</h3>
                <p className="text-white/70 text-xs">Walkthrough</p>
              </div>
            </div>
          </Link>
          
          {/* Word Bank/Glossary Management Card */}
          <Link 
            to="/admin/glossary" 
            className="block bg-gradient-to-r from-[#4A90A4] to-[#6BB5C9] rounded-xl p-4 hover:shadow-lg transition-shadow"
            data-testid="glossary-management-link"
          >
            <div className="flex flex-col items-center text-center gap-2">
              <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center">
                <BookMarked className="w-5 h-5 text-white" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Word Bank</h3>
                <p className="text-white/70 text-xs">Glossary terms</p>
              </div>
            </div>
          </Link>
          
          {/* Teacher Repository Card */}
          <Link 
            to="/admin/repository" 
            className="block bg-gradient-to-r from-[#F59E0B] to-[#FBBF24] rounded-xl p-4 hover:shadow-lg transition-shadow"
            data-testid="repository-management-link"
          >
            <div className="flex flex-col items-center text-center gap-2">
              <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center">
                <span className="text-lg">📁</span>
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Repository</h3>
                <p className="text-white/70 text-xs">Teacher resources</p>
              </div>
            </div>
          </Link>
          
          {/* Jobs Guidebook Card */}
          <button 
            onClick={() => setActiveTab('guidebook')}
            className="block w-full bg-gradient-to-r from-[#3D5A80] to-[#5A7BA0] rounded-xl p-4 hover:shadow-lg transition-shadow"
            data-testid="guidebook-management-link"
          >
            <div className="flex flex-col items-center text-center gap-2">
              <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center">
                <span className="text-lg">📋</span>
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Jobs Guide</h3>
                <p className="text-white/70 text-xs">Child & Parent</p>
              </div>
            </div>
          </button>
          
          {/* Subscription Management Card */}
          <Link 
            to="/admin/subscriptions" 
            className="block bg-gradient-to-r from-[#06D6A0] to-[#34D399] rounded-xl p-4 hover:shadow-lg transition-shadow"
            data-testid="subscription-management-link"
          >
            <div className="flex flex-col items-center text-center gap-2">
              <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center">
                <span className="text-lg">💳</span>
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Subscriptions</h3>
                <p className="text-white/70 text-xs">Plans & Payments</p>
              </div>
            </div>
          </Link>
        </div>
        
        {/* Tabs */}
        <div className="flex gap-2 mb-6">
          {[
            { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
            { id: 'users', label: 'Users', icon: Users },
            { id: 'schools', label: 'Schools', icon: School },
            { id: 'enquiries', label: 'Enquiries', icon: Phone },
            { id: 'trial_requests', label: `Trial Requests${trialEnquiries.length ? ` (${trialEnquiries.length})` : ''}`, icon: Rocket },
            { id: 'call_requests', label: `Call Requests${callRequests.length ? ` (${callRequests.length})` : ''}`, icon: Phone },
            { id: 'guidebook', label: 'Jobs Guide', icon: BookOpen },
          ].map((tab) => (
            <button
              key={tab.id}
              data-testid={`admin-tab-${tab.id}`}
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
        
        {/* Dashboard Tab */}
        {activeTab === 'dashboard' && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {/* User Stats */}
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <Users className="w-8 h-8 text-[#3D5A80] mb-2" />
              <p className="text-3xl font-bold text-gray-800">{stats?.users?.total || 0}</p>
              <p className="text-sm text-gray-500">Total Users</p>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <span className="text-3xl block mb-2">🧒</span>
              <p className="text-3xl font-bold text-gray-800">{stats?.users?.children || 0}</p>
              <p className="text-sm text-gray-500">Children</p>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <span className="text-3xl block mb-2">👨‍👩‍👧</span>
              <p className="text-3xl font-bold text-gray-800">{stats?.users?.parents || 0}</p>
              <p className="text-sm text-gray-500">Parents</p>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <span className="text-3xl block mb-2">👩‍🏫</span>
              <p className="text-3xl font-bold text-gray-800">{stats?.users?.teachers || 0}</p>
              <p className="text-sm text-gray-500">Teachers</p>
            </div>
            
            {/* Content Stats */}
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <BookOpen className="w-8 h-8 text-[#06D6A0] mb-2" />
              <p className="text-3xl font-bold text-gray-800">{stats?.content?.topics || 0}</p>
              <p className="text-sm text-gray-500">Chapters</p>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <span className="text-3xl block mb-2">📂</span>
              <p className="text-3xl font-bold text-gray-800">{stats?.content?.subtopics || 0}</p>
              <p className="text-sm text-gray-500">Lessons</p>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <span className="text-3xl block mb-2">📄</span>
              <p className="text-3xl font-bold text-gray-800">{stats?.content?.total_content || 0}</p>
              <p className="text-sm text-gray-500">Content Items</p>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <span className="text-3xl block mb-2">✅</span>
              <p className="text-3xl font-bold text-gray-800">{stats?.engagement?.content_completed || 0}</p>
              <p className="text-sm text-gray-500">Completions</p>
            </div>
          </div>
        )}
        
        {/* Users Tab */}
        {activeTab === 'users' && (
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-gray-800">User Management</h2>
              <div className="flex items-center gap-3">
                {selectedUsers.size > 0 && (
                  <button
                    onClick={handleBulkDelete}
                    disabled={bulkDeleting}
                    className="flex items-center gap-2 px-4 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600 transition-colors disabled:opacity-50"
                    data-testid="bulk-delete-btn"
                  >
                    <Trash2 className="w-4 h-4" />
                    {bulkDeleting ? 'Deleting...' : `Delete ${selectedUsers.size} Selected`}
                  </button>
                )}
                <Dialog open={showCreateUser} onOpenChange={setShowCreateUser}>
                <DialogTrigger asChild>
                  <button className="flex items-center gap-2 px-4 py-2 bg-[#06D6A0] text-white rounded-lg hover:bg-[#05C090] transition-colors" data-testid="add-user-btn">
                    <Plus className="w-4 h-4" />
                    Add User
                  </button>
                </DialogTrigger>
                <DialogContent className="bg-white border-2 border-gray-200 rounded-xl">
                  <DialogHeader>
                    <DialogTitle className="text-lg font-bold text-gray-800">Create New User</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4 mt-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Name *</label>
                      <Input 
                        placeholder="Full name" 
                        value={newUserForm.name}
                        onChange={(e) => setNewUserForm({...newUserForm, name: e.target.value})}
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Email *</label>
                      <Input 
                        type="email"
                        placeholder="email@example.com" 
                        value={newUserForm.email}
                        onChange={(e) => setNewUserForm({...newUserForm, email: e.target.value})}
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Password *</label>
                      <div className="relative">
                        <Input 
                          type={showNewUserPassword ? "text" : "password"}
                          placeholder="Minimum 6 characters" 
                          value={newUserForm.password}
                          onChange={(e) => setNewUserForm({...newUserForm, password: e.target.value})}
                          className="pr-10"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewUserPassword(!showNewUserPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700"
                        >
                          {showNewUserPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      <p className="text-xs text-gray-500 mt-1">User will use this password to login</p>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Role</label>
                      <Select 
                        value={newUserForm.role} 
                        onValueChange={(v) => setNewUserForm({...newUserForm, role: v})}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="child">Child</SelectItem>
                          <SelectItem value="parent">Parent</SelectItem>
                          <SelectItem value="teacher">Teacher</SelectItem>
                          <SelectItem value="admin">Admin</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    {newUserForm.role === 'child' && (
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Grade</label>
                        <Select 
                          value={String(newUserForm.grade)} 
                          onValueChange={(v) => setNewUserForm({...newUserForm, grade: parseInt(v)})}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="0">Kindergarten</SelectItem>
                            <SelectItem value="1">1st Grade</SelectItem>
                            <SelectItem value="2">2nd Grade</SelectItem>
                            <SelectItem value="3">3rd Grade</SelectItem>
                            <SelectItem value="4">4th Grade</SelectItem>
                            <SelectItem value="5">5th Grade</SelectItem>
                            <SelectItem value="6">6th Grade</SelectItem>
                            <SelectItem value="7">7th Grade</SelectItem>
                            <SelectItem value="8">8th Grade</SelectItem>
                            <SelectItem value="9">9th Grade</SelectItem>
                            <SelectItem value="10">10th Grade</SelectItem>
                            <SelectItem value="11">11th Grade</SelectItem>
                            <SelectItem value="12">12th Grade</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                    <button
                      onClick={handleCreateUser}
                      className="w-full py-2 bg-[#06D6A0] text-white rounded-lg hover:bg-[#05C090] font-medium"
                    >
                      Create User
                    </button>
                  </div>
                </DialogContent>
              </Dialog>
              
              {/* Create Test User Dialog */}
              <Dialog open={showCreateTestUser} onOpenChange={setShowCreateTestUser}>
                <DialogTrigger asChild>
                  <button
                    className="flex items-center gap-2 px-4 py-2 border-2 border-purple-500 text-purple-700 rounded-lg hover:bg-purple-50 transition-colors"
                    data-testid="add-test-user-btn"
                    title="Create a test child whose content is fully unlocked"
                  >
                    <Plus className="w-4 h-4" />
                    Add Test User
                  </button>
                </DialogTrigger>
                <DialogContent className="bg-white border-2 border-gray-200 rounded-xl">
                  <DialogHeader>
                    <DialogTitle className="text-lg font-bold text-gray-800">Create Test User</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4 mt-4">
                    <div className="p-3 rounded-lg border border-purple-200 bg-purple-50 text-sm text-purple-800">
                      Test users skip progressive unlocking entirely — every topic, subtopic and activity is visible and clickable from day one. Ideal for content QA and demos.
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Name *</label>
                      <Input
                        placeholder="Full name"
                        value={newTestUserForm.name}
                        onChange={(e) => setNewTestUserForm({ ...newTestUserForm, name: e.target.value })}
                        data-testid="test-user-name-input"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Email *</label>
                      <Input
                        type="email"
                        placeholder="email@example.com"
                        value={newTestUserForm.email}
                        onChange={(e) => setNewTestUserForm({ ...newTestUserForm, email: e.target.value })}
                        data-testid="test-user-email-input"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Password *</label>
                      <div className="relative">
                        <Input
                          type={showNewTestUserPassword ? "text" : "password"}
                          placeholder="Minimum 6 characters"
                          value={newTestUserForm.password}
                          onChange={(e) => setNewTestUserForm({ ...newTestUserForm, password: e.target.value })}
                          className="pr-10"
                          data-testid="test-user-password-input"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewTestUserPassword(!showNewTestUserPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700"
                        >
                          {showNewTestUserPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Grade</label>
                      <Select
                        value={String(newTestUserForm.grade)}
                        onValueChange={(v) => setNewTestUserForm({ ...newTestUserForm, grade: parseInt(v) })}
                      >
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="0">Kindergarten</SelectItem>
                          <SelectItem value="1">1st Grade</SelectItem>
                          <SelectItem value="2">2nd Grade</SelectItem>
                          <SelectItem value="3">3rd Grade</SelectItem>
                          <SelectItem value="4">4th Grade</SelectItem>
                          <SelectItem value="5">5th Grade</SelectItem>
                          <SelectItem value="6">6th Grade</SelectItem>
                          <SelectItem value="7">7th Grade</SelectItem>
                          <SelectItem value="8">8th Grade</SelectItem>
                          <SelectItem value="9">9th Grade</SelectItem>
                          <SelectItem value="10">10th Grade</SelectItem>
                          <SelectItem value="11">11th Grade</SelectItem>
                          <SelectItem value="12">12th Grade</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <button
                      onClick={handleCreateTestUser}
                      className="w-full py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 font-medium"
                      data-testid="create-test-user-submit-btn"
                    >
                      Create Test User
                    </button>
                  </div>
                </DialogContent>
              </Dialog>
              
              {/* Create Child WITHOUT Email Dialog — for kids who don't have an email ID. */}
              <Dialog open={showCreateChildNoEmail} onOpenChange={(o) => { setShowCreateChildNoEmail(o); if (!o) setLastCreatedChildCreds(null); }}>
                <DialogTrigger asChild>
                  <button
                    className="flex items-center gap-2 px-4 py-2 border-2 border-emerald-500 text-emerald-700 rounded-lg hover:bg-emerald-50 transition-colors"
                    data-testid="add-child-no-email-btn"
                    title="Create a child account with just a username and password"
                  >
                    <Plus className="w-4 h-4" />
                    Add Child (No Email)
                  </button>
                </DialogTrigger>
                <DialogContent className="bg-white border-2 border-gray-200 rounded-xl">
                  <DialogHeader>
                    <DialogTitle className="text-lg font-bold text-gray-800">Add Child without Email</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4 mt-4">
                    <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50 text-sm text-emerald-800">
                      For kids who don't have an email yet — they'll sign in with a username and password instead. Leave fields blank to auto-generate.
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Name *</label>
                      <Input
                        placeholder="Full name"
                        value={newChildNoEmailForm.name}
                        onChange={(e) => setNewChildNoEmailForm({ ...newChildNoEmailForm, name: e.target.value })}
                        data-testid="child-no-email-name-input"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Username
                        <span className="text-xs text-gray-500 font-normal ml-1">(auto-generated when blank)</span>
                      </label>
                      <Input
                        placeholder="e.g. ria_g2"
                        value={newChildNoEmailForm.username}
                        onChange={(e) => setNewChildNoEmailForm({ ...newChildNoEmailForm, username: e.target.value })}
                        data-testid="child-no-email-username-input"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Password
                        <span className="text-xs text-gray-500 font-normal ml-1">(min 6 chars; auto-generated when blank)</span>
                      </label>
                      <div className="relative">
                        <Input
                          type={showNewChildNoEmailPassword ? 'text' : 'password'}
                          placeholder="Auto-generated when blank"
                          value={newChildNoEmailForm.password}
                          onChange={(e) => setNewChildNoEmailForm({ ...newChildNoEmailForm, password: e.target.value })}
                          className="pr-10"
                          data-testid="child-no-email-password-input"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewChildNoEmailPassword(!showNewChildNoEmailPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700"
                        >
                          {showNewChildNoEmailPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Grade</label>
                      <Select
                        value={String(newChildNoEmailForm.grade)}
                        onValueChange={(v) => setNewChildNoEmailForm({ ...newChildNoEmailForm, grade: parseInt(v) })}
                      >
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="0">Kindergarten</SelectItem>
                          <SelectItem value="1">1st Grade</SelectItem>
                          <SelectItem value="2">2nd Grade</SelectItem>
                          <SelectItem value="3">3rd Grade</SelectItem>
                          <SelectItem value="4">4th Grade</SelectItem>
                          <SelectItem value="5">5th Grade</SelectItem>
                          <SelectItem value="6">6th Grade</SelectItem>
                          <SelectItem value="7">7th Grade</SelectItem>
                          <SelectItem value="8">8th Grade</SelectItem>
                          <SelectItem value="9">9th Grade</SelectItem>
                          <SelectItem value="10">10th Grade</SelectItem>
                          <SelectItem value="11">11th Grade</SelectItem>
                          <SelectItem value="12">12th Grade</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    
                    {lastCreatedChildCreds && (
                      <div className="p-3 rounded-lg border-2 border-emerald-300 bg-emerald-50" data-testid="child-no-email-creds-card">
                        <p className="text-sm font-bold text-emerald-800 mb-2">Credentials for {lastCreatedChildCreds.name}</p>
                        <div className="space-y-1 text-sm font-mono text-gray-800">
                          <div><span className="text-gray-500">Username:</span> {lastCreatedChildCreds.username}</div>
                          <div><span className="text-gray-500">Password:</span> {lastCreatedChildCreds.password}</div>
                        </div>
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText(`Username: ${lastCreatedChildCreds.username}\nPassword: ${lastCreatedChildCreds.password}`);
                            toast.success('Copied');
                          }}
                          className="mt-2 text-xs font-medium text-emerald-700 hover:underline"
                        >
                          Copy to clipboard
                        </button>
                        <p className="text-xs text-emerald-700 mt-2">Note these down — the password won't be shown again.</p>
                      </div>
                    )}
                    
                    <button
                      onClick={handleCreateChildNoEmail}
                      className="w-full py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 font-medium"
                      data-testid="create-child-no-email-submit-btn"
                    >
                      Create Child
                    </button>
                  </div>
                </DialogContent>
              </Dialog>
              </div>
            </div>
            
            {/* Filters */}
            <div className="flex flex-wrap gap-3 mb-4 p-3 bg-gray-50 rounded-lg">
              <div className="flex items-center gap-2">
                <span className="text-sm text-gray-600 font-medium">Filters:</span>
              </div>
              <Select value={filters.role} onValueChange={(v) => setFilters({...filters, role: v})}>
                <SelectTrigger className="w-36 bg-white">
                  <SelectValue placeholder="User Type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Roles</SelectItem>
                  <SelectItem value="child">Child</SelectItem>
                  <SelectItem value="parent">Parent</SelectItem>
                  <SelectItem value="teacher">Teacher</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                  <SelectItem value="school">School</SelectItem>
                </SelectContent>
              </Select>
              <Select value={filters.grade} onValueChange={(v) => setFilters({...filters, grade: v})}>
                <SelectTrigger className="w-36 bg-white">
                  <SelectValue placeholder="Grade" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Grades</SelectItem>
                  <SelectItem value="none">No Grade</SelectItem>
                  <SelectItem value="0">K</SelectItem>
                  <SelectItem value="1">Grade 1</SelectItem>
                  <SelectItem value="2">Grade 2</SelectItem>
                  <SelectItem value="3">Grade 3</SelectItem>
                  <SelectItem value="4">Grade 4</SelectItem>
                  <SelectItem value="5">Grade 5</SelectItem>
                  <SelectItem value="6">Grade 6</SelectItem>
                  <SelectItem value="7">Grade 7</SelectItem>
                  <SelectItem value="8">Grade 8</SelectItem>
                  <SelectItem value="9">Grade 9</SelectItem>
                  <SelectItem value="10">Grade 10</SelectItem>
                  <SelectItem value="11">Grade 11</SelectItem>
                  <SelectItem value="12">Grade 12</SelectItem>
                </SelectContent>
              </Select>
              <Select value={filters.school} onValueChange={(v) => setFilters({...filters, school: v})}>
                <SelectTrigger className="w-44 bg-white">
                  <SelectValue placeholder="School" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Schools</SelectItem>
                  <SelectItem value="none">No School</SelectItem>
                  {schools.map(s => (
                    <SelectItem key={s.school_id} value={s.school_id}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={filters.subscription} onValueChange={(v) => setFilters({...filters, subscription: v})}>
                <SelectTrigger className="w-40 bg-white" data-testid="user-sub-filter">
                  <SelectValue placeholder="Subscription" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Subscriptions</SelectItem>
                  <SelectItem value="active">Active Sub</SelectItem>
                  <SelectItem value="expired">Expired Sub</SelectItem>
                  <SelectItem value="inactive">No Subscription</SelectItem>
                </SelectContent>
              </Select>
              {(filters.role !== 'all' || filters.grade !== 'all' || filters.school !== 'all' || filters.subscription !== 'all' || userDateFrom || userDateTo) && (
                <button 
                  onClick={() => { setFilters({ role: 'all', grade: 'all', school: 'all', subscription: 'all' }); setUserDateFrom(null); setUserDateTo(null); }}
                  className="px-3 py-1 text-sm text-red-500 hover:text-red-700 hover:bg-red-50 rounded flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" /> Clear
                </button>
              )}
              <Popover>
                <PopoverTrigger asChild>
                  <button className="h-8 px-3 text-xs border rounded-md flex items-center gap-1.5 hover:bg-gray-50" data-testid="user-date-from">
                    <CalendarIcon className="w-3.5 h-3.5 text-gray-400" />
                    {userDateFrom ? userDateFrom.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'From'}
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar mode="single" selected={userDateFrom} onSelect={setUserDateFrom} />
                </PopoverContent>
              </Popover>
              <span className="text-gray-400 text-xs">to</span>
              <Popover>
                <PopoverTrigger asChild>
                  <button className="h-8 px-3 text-xs border rounded-md flex items-center gap-1.5 hover:bg-gray-50" data-testid="user-date-to">
                    <CalendarIcon className="w-3.5 h-3.5 text-gray-400" />
                    {userDateTo ? userDateTo.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'To'}
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar mode="single" selected={userDateTo} onSelect={setUserDateTo} />
                </PopoverContent>
              </Popover>
              <span className="ml-auto text-sm text-gray-500">
                Showing {filteredUsers.length} of {users.length} users
              </span>
              <Button
                size="sm"
                variant="outline"
                data-testid="download-users-csv"
                onClick={() => downloadCSV(
                  filteredUsers.map(u => ({
                    Name: u.name || '',
                    Email: u.email || '',
                    Phone: u.phone || '',
                    Username: u.username || '',
                    Role: u.role || '',
                    Grade: u.grade !== null && u.grade !== undefined ? (u.grade === 0 ? 'K' : `Grade ${u.grade}`) : '',
                    School: u.school_name || '',
                    'Subscription Status': u.subscription_status || 'inactive',
                    'Subscription End': u.subscription_end_date ? new Date(u.subscription_end_date).toLocaleDateString('en-IN') : '',
                    'Sign Up Date': u.created_at ? new Date(u.created_at).toLocaleDateString('en-IN') : '',
                    'Last Login': u.last_login_at ? new Date(u.last_login_at).toLocaleDateString('en-IN') : '',
                  })),
                  ['Name', 'Email', 'Phone', 'Username', 'Role', 'Grade', 'School', 'Subscription Status', 'Subscription End', 'Sign Up Date', 'Last Login'],
                  `coinquest-users-${new Date().toISOString().slice(0, 10)}.csv`
                )}
              >
                <Download className="w-3 h-3 mr-1" /> CSV
              </Button>
            </div>
            
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-gray-200">
                    <th className="py-3 px-3 w-10">
                      <input
                        type="checkbox"
                        checked={filteredUsers.length > 0 && selectedUsers.size === filteredUsers.length}
                        onChange={toggleSelectAll}
                        className="w-4 h-4 rounded border-gray-300 text-[#1D3557] focus:ring-[#1D3557] cursor-pointer"
                        data-testid="select-all-checkbox"
                      />
                    </th>
                    <th className="text-left py-3 px-4 font-medium text-gray-600">User</th>
                    <th className="text-left py-3 px-4 font-medium text-gray-600">Email</th>
                    <th className="text-left py-3 px-4 font-medium text-gray-600">Phone</th>
                    <th className="text-left py-3 px-4 font-medium text-gray-600">Role</th>
                    <th className="text-left py-3 px-4 font-medium text-gray-600">Grade</th>
                    <th className="text-left py-3 px-4 font-medium text-gray-600">Subscription</th>
                    <th className="text-left py-3 px-4 font-medium text-gray-600">School</th>
                    <th className="text-left py-3 px-4 font-medium text-gray-600">Sign Up</th>
                    <th className="text-left py-3 px-4 font-medium text-gray-600">Last Login</th>
                    <th className="text-left py-3 px-4 font-medium text-gray-600">Mode</th>
                    <th className="text-left py-3 px-4 font-medium text-gray-600">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pageUsers.map((u) => (
                    <tr key={u.user_id} className={`border-b border-gray-100 hover:bg-gray-50 ${selectedUsers.has(u.user_id) ? 'bg-blue-50' : ''}`}>
                      <td className="py-3 px-3">
                        <input
                          type="checkbox"
                          checked={selectedUsers.has(u.user_id)}
                          onChange={() => toggleSelectUser(u.user_id)}
                          className="w-4 h-4 rounded border-gray-300 text-[#1D3557] focus:ring-[#1D3557] cursor-pointer"
                          data-testid={`select-user-${u.user_id}`}
                        />
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          {u.picture ? (
                            <img src={u.picture} alt="" className="w-8 h-8 rounded-full" />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-[#3D5A80] text-white flex items-center justify-center text-sm font-bold">
                              {u.name?.charAt(0) || '?'}
                            </div>
                          )}
                          <span className="font-medium text-gray-800">{u.name || 'Unknown'}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-gray-600">{u.email}</td>
                      <td className="py-3 px-4 text-gray-600 text-sm" data-testid={`user-phone-${u.user_id}`}>
                        {u.phone || <span className="text-gray-300">—</span>}
                      </td>
                      <td className="py-3 px-4">
                        <Select 
                          value={u.role || 'child'} 
                          onValueChange={(value) => handleRoleChange(u.user_id, value)}
                        >
                          <SelectTrigger className="w-32">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="child">Child</SelectItem>
                            <SelectItem value="parent">Parent</SelectItem>
                            <SelectItem value="teacher">Teacher</SelectItem>
                            <SelectItem value="admin">Admin</SelectItem>
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="py-3 px-4">
                        <Select 
                          value={u.grade !== null && u.grade !== undefined ? String(u.grade) : 'none'} 
                          onValueChange={(value) => handleGradeChange(u.user_id, value === 'none' ? null : value)}
                        >
                          <SelectTrigger className="w-28">
                            <SelectValue placeholder="-" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">-</SelectItem>
                            <SelectItem value="0">K</SelectItem>
                            <SelectItem value="1">Grade 1</SelectItem>
                            <SelectItem value="2">Grade 2</SelectItem>
                            <SelectItem value="3">Grade 3</SelectItem>
                            <SelectItem value="4">Grade 4</SelectItem>
                            <SelectItem value="5">Grade 5</SelectItem>
                            <SelectItem value="6">Grade 6</SelectItem>
                            <SelectItem value="7">Grade 7</SelectItem>
                            <SelectItem value="8">Grade 8</SelectItem>
                            <SelectItem value="9">Grade 9</SelectItem>
                            <SelectItem value="10">Grade 10</SelectItem>
                            <SelectItem value="11">Grade 11</SelectItem>
                            <SelectItem value="12">Grade 12</SelectItem>
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="py-3 px-4">
                        {(u.role === 'parent' || u.role === 'child') ? (
                          <div className="flex flex-col gap-1">
                            <button
                              onClick={() => {
                                setSubDialog({ open: true, userId: u.user_id, userName: u.name, currentStatus: u.subscription_status });
                                setSubDuration('1_month');
                              }}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                                u.subscription_status === 'active'
                                  ? 'bg-green-100 text-green-700 hover:bg-green-200'
                                  : u.subscription_status === 'expired'
                                  ? 'bg-orange-100 text-orange-700 hover:bg-orange-200'
                                  : 'bg-red-100 text-red-700 hover:bg-red-200'
                              }`}
                              data-testid={`sub-status-${u.user_id}`}
                            >
                              <CreditCard className="w-3 h-3" />
                              {u.subscription_status === 'active' ? 'Active' : u.subscription_status === 'expired' ? 'Expired' : 'Inactive'}
                            </button>
                            {(u.active_plans || []).length > 0 && (
                              <div className="flex flex-wrap gap-1" data-testid={`plan-badges-${u.user_id}`}>
                                {u.active_plans.map((p, i) => (
                                  <span
                                    key={i}
                                    className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                                      p.plan_type === 'money_masters' ? 'bg-purple-50 text-purple-700' : 'bg-blue-50 text-blue-700'
                                    }`}
                                  >
                                    {p.label}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-gray-400 text-xs">N/A</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        {u.school_name ? (
                          <span className="inline-flex items-center gap-1 px-2 py-1 bg-blue-50 text-blue-700 rounded text-sm">
                            <School className="w-3 h-3" />
                            {u.school_name}
                          </span>
                        ) : (
                          <span className="text-gray-400">-</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-gray-600 text-sm">
                        {u.created_at ? new Date(u.created_at).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric'
                        }) : '-'}
                      </td>
                      <td className="py-3 px-4 text-sm">
                        {u.last_login_at ? (
                          <div>
                            <span className={`${
                              // Highlight if logged in within last 24 hours
                              (new Date() - new Date(u.last_login_at)) < 24 * 60 * 60 * 1000
                                ? 'text-green-600 font-medium'
                                : (new Date() - new Date(u.last_login_at)) < 7 * 24 * 60 * 60 * 1000
                                  ? 'text-gray-600'
                                  : 'text-orange-500'
                            }`}>
                              {new Date(u.last_login_at).toLocaleDateString('en-IN', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric'
                              })}
                            </span>
                            <span className="block text-xs text-gray-400">
                              {new Date(u.last_login_at).toLocaleTimeString('en-IN', {
                                hour: '2-digit',
                                minute: '2-digit'
                              })}
                            </span>
                          </div>
                        ) : (
                          <span className="text-gray-400">Never</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <button
                          onClick={() => handleToggleTestMode(u.user_id, !!u.is_test_user, u.name)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                            u.is_test_user
                              ? 'bg-purple-100 text-purple-700 hover:bg-purple-200'
                              : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                          }`}
                          title={u.is_test_user ? 'Click to revert to normal progressive unlock' : 'Click to mark as a test user (content fully unlocked)'}
                          data-testid={`test-mode-toggle-${u.user_id}`}
                        >
                          {u.is_test_user ? 'Test User' : 'Normal'}
                        </button>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => {
                              setResetPwDialog({ open: true, userId: u.user_id, userName: u.name });
                              setResetPwForm({ password: '', confirm: '', show: false });
                            }}
                            className="p-2 text-blue-500 hover:bg-blue-50 rounded-lg transition-colors"
                            title="Reset password"
                            data-testid={`reset-password-btn-${u.user_id}`}
                          >
                            <KeyRound className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDeleteUser(u.user_id, u.name)}
                            className="p-2 text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                            title="Delete user"
                            disabled={u.user_id === user?.user_id}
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
            {lastUserPage > 0 && (
              <div className="flex items-center justify-end gap-3 pt-4">
                <span className="text-sm text-gray-500" data-testid="users-page-range">
                  {firstUserRow + 1}–{firstUserRow + pageUsers.length} of {filteredUsers.length}
                </span>
                <Button size="sm" variant="outline" disabled={currentUserPage === 0}
                  onClick={() => setUserPage(currentUserPage - 1)} data-testid="users-prev-page-btn">
                  Previous
                </Button>
                <Button size="sm" variant="outline" disabled={currentUserPage === lastUserPage}
                  onClick={() => setUserPage(currentUserPage + 1)} data-testid="users-next-page-btn">
                  Next
                </Button>
              </div>
            )}
          </div>
        )}
        
        {/* Schools Tab */}
        {activeTab === 'schools' && (
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-gray-800">School Management</h2>
              <Dialog open={showCreateSchool} onOpenChange={setShowCreateSchool}>
                <DialogTrigger asChild>
                  <button 
                    className="flex items-center gap-2 px-4 py-2 bg-[#1D3557] text-white rounded-lg hover:bg-[#2A4A6B] transition-colors"
                    data-testid="add-school-btn"
                  >
                    <Plus className="w-4 h-4" />
                    Add School
                  </button>
                </DialogTrigger>
                <DialogContent className="bg-white border-2 border-gray-200 rounded-xl">
                  <DialogHeader>
                    <DialogTitle className="text-lg font-bold text-gray-800">Create New School</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4 mt-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">School Name *</label>
                      <Input 
                        placeholder="e.g., Springfield Elementary" 
                        value={newSchoolForm.name}
                        onChange={(e) => setNewSchoolForm({...newSchoolForm, name: e.target.value})}
                        data-testid="school-name-input"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Username *</label>
                      <Input 
                        placeholder="Login username" 
                        value={newSchoolForm.username}
                        onChange={(e) => setNewSchoolForm({...newSchoolForm, username: e.target.value})}
                        data-testid="school-username-input"
                      />
                      <p className="text-xs text-gray-500 mt-1">This will be used to login to the school portal</p>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Password *</label>
                      <div className="relative">
                        <Input 
                          type={showNewSchoolPassword ? "text" : "password"}
                          placeholder="Set a secure password" 
                          value={newSchoolForm.password}
                          onChange={(e) => setNewSchoolForm({...newSchoolForm, password: e.target.value})}
                          data-testid="school-password-input"
                          className="pr-10"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewSchoolPassword(!showNewSchoolPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700"
                        >
                          {showNewSchoolPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Address</label>
                      <Input 
                        placeholder="School address (optional)" 
                        value={newSchoolForm.address}
                        onChange={(e) => setNewSchoolForm({...newSchoolForm, address: e.target.value})}
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Contact Email</label>
                      <Input 
                        type="email"
                        placeholder="admin@school.edu (optional)" 
                        value={newSchoolForm.contact_email}
                        onChange={(e) => setNewSchoolForm({...newSchoolForm, contact_email: e.target.value})}
                      />
                    </div>
                    <button
                      onClick={handleCreateSchool}
                      className="w-full py-2 bg-[#1D3557] text-white rounded-lg hover:bg-[#2A4A6B] font-medium"
                      data-testid="create-school-submit"
                    >
                      Create School
                    </button>
                  </div>
                </DialogContent>
              </Dialog>
            </div>
            
            {schools.length === 0 ? (
              <div className="text-center py-12">
                <School className="w-16 h-16 mx-auto text-gray-300 mb-4" />
                <h3 className="text-lg font-medium text-gray-600 mb-2">No Schools Yet</h3>
                <p className="text-gray-500 mb-4">Create your first school to start managing educational institutions</p>
              </div>
            ) : (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                {schools.map((school) => (
                  <div 
                    key={school.school_id} 
                    className="bg-gradient-to-br from-[#1D3557] to-[#3D5A80] rounded-xl p-5 text-white relative overflow-hidden"
                  >
                    <div className="absolute top-0 right-0 w-24 h-24 bg-white/5 rounded-full -mr-12 -mt-12"></div>
                    <div className="relative z-10">
                      <div className="flex items-start justify-between mb-3">
                        <div className="w-12 h-12 bg-white/20 rounded-xl flex items-center justify-center">
                          <School className="w-6 h-6" />
                        </div>
                        <button
                          onClick={() => handleDeleteSchool(school.school_id, school.name)}
                          className="p-2 hover:bg-white/20 rounded-lg transition-colors"
                          title="Delete school"
                          data-testid={`delete-school-${school.school_id}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <h3 className="text-lg font-bold mb-1">{school.name}</h3>
                      <p className="text-white/70 text-sm mb-3">@{school.username}</p>
                      <div className="flex gap-4 text-sm">
                        <div className="flex items-center gap-1">
                          <Users className="w-4 h-4 text-white/70" />
                          <span>{school.teacher_count || 0} Teachers</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <Users className="w-4 h-4 text-white/70" />
                          <span>{school.student_count || 0} Students</span>
                        </div>
                      </div>
                      {school.contact_email && (
                        <p className="text-white/60 text-xs mt-2 truncate">{school.contact_email}</p>
                      )}
                      <div className="mt-3 pt-3 border-t border-white/15">
                        <p className="text-white/70 text-xs font-medium mb-2">Curriculum access</p>
                        <div className="flex flex-col gap-1.5">
                          {CURRICULA.map(c => {
                            const enabled = (school.curricula || ['financial_literacy']).includes(c.id);
                            return (
                              <label key={c.id} className="flex items-center gap-2 cursor-pointer text-sm" data-testid={`school-curriculum-${school.school_id}-${c.id}`}>
                                <input
                                  type="checkbox"
                                  checked={enabled}
                                  onChange={(e) => handleToggleSchoolCurriculum(school, c.id, e.target.checked)}
                                  className="w-4 h-4 rounded accent-[#FFD23F]"
                                />
                                <span className="text-white/90">{c.name}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        
        {/* Enquiries Tab */}
        {activeTab === 'enquiries' && (
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                <Phone className="w-5 h-5 text-[#EE6C4D]" />
                School Subscription Enquiries
                {enquiries.length > 0 && (
                  <span className="text-xs bg-[#EE6C4D] text-white px-2 py-0.5 rounded-full">{enquiries.length}</span>
                )}
              </h2>
              {enquiries.length > 0 && (
                <div className="flex gap-2">
                  {selectedEnquiries.size > 0 && (
                    <Button size="sm" variant="destructive" onClick={bulkDeleteEnquiries} data-testid="bulk-delete-enquiries">
                      <Trash2 className="w-3 h-3 mr-1" />Delete {selectedEnquiries.size}
                    </Button>
                  )}
                  <Button size="sm" variant="outline" data-testid="download-enquiries-csv" onClick={() => downloadCSV(
                    enquiries,
                    ['created_at','school_name','person_name','designation','contact_number','email','city','grades','status'],
                    'school_enquiries.csv'
                  )}>
                    <Download className="w-3 h-3 mr-1" />CSV
                  </Button>
                </div>
              )}
            </div>
            {enquiries.length === 0 ? (
              <p className="text-gray-500 text-center py-8">No enquiries yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm" data-testid="enquiries-table">
                  <thead>
                    <tr className="border-b border-gray-200">
                      <th className="py-3 px-2 w-8"><input type="checkbox" checked={selectedEnquiries.size === enquiries.length && enquiries.length > 0} onChange={() => setSelectedEnquiries(prev => prev.size === enquiries.length ? new Set() : new Set(enquiries.map(e => e.enquiry_id)))} /></th>
                      <th className="text-left py-3 px-3 font-medium text-gray-600">Date</th>
                      <th className="text-left py-3 px-3 font-medium text-gray-600">School</th>
                      <th className="text-left py-3 px-3 font-medium text-gray-600">Contact Person</th>
                      <th className="text-left py-3 px-3 font-medium text-gray-600">Phone</th>
                      <th className="text-left py-3 px-3 font-medium text-gray-600">Email</th>
                      <th className="text-left py-3 px-3 font-medium text-gray-600">City</th>
                      <th className="text-left py-3 px-3 font-medium text-gray-600">Grades</th>
                      <th className="text-left py-3 px-3 font-medium text-gray-600">Status</th>
                      <th className="py-3 px-2 w-10"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {enquiries.map((enq) => (
                      <tr key={enq.enquiry_id} className="border-b border-gray-100 hover:bg-gray-50">
                        <td className="py-3 px-2"><input type="checkbox" checked={selectedEnquiries.has(enq.enquiry_id)} onChange={() => setSelectedEnquiries(prev => { const s = new Set(prev); s.has(enq.enquiry_id) ? s.delete(enq.enquiry_id) : s.add(enq.enquiry_id); return s; })} /></td>
                        <td className="py-3 px-3 text-gray-500 whitespace-nowrap">
                          {new Date(enq.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </td>
                        <td className="py-3 px-3 font-medium text-gray-800">{enq.school_name}</td>
                        <td className="py-3 px-3">
                          <div>{enq.person_name}</div>
                          {enq.designation && <div className="text-xs text-gray-400">{enq.designation}</div>}
                        </td>
                        <td className="py-3 px-3">{enq.contact_number}</td>
                        <td className="py-3 px-3 text-blue-600">{enq.email}</td>
                        <td className="py-3 px-3 text-gray-500">{enq.city || '-'}</td>
                        <td className="py-3 px-3">
                          {enq.grades?.length > 0 ? enq.grades.map(g => (
                            <span key={g} className="inline-block bg-blue-100 text-blue-700 text-xs px-2 py-0.5 rounded-full mr-1 mb-1">
                              {g.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase())}
                            </span>
                          )) : <span className="text-gray-400">-</span>}
                        </td>
                        <td className="py-3 px-3">
                          <Select
                            value={enq.status}
                            onValueChange={async (val) => {
                              try {
                                await axios.put(`${API}/admin/school-enquiries/${enq.enquiry_id}/status`, { status: val });
                                setEnquiries(prev => prev.map(e => e.enquiry_id === enq.enquiry_id ? { ...e, status: val } : e));
                                toast.success('Status updated');
                              } catch { toast.error('Failed to update'); }
                            }}
                          >
                            <SelectTrigger className="w-28 h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="new"><span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-yellow-400 inline-block" />New</span></SelectItem>
                              <SelectItem value="contacted"><span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-400 inline-block" />Contacted</span></SelectItem>
                              <SelectItem value="converted"><span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-400 inline-block" />Converted</span></SelectItem>
                              <SelectItem value="closed"><span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-gray-400 inline-block" />Closed</span></SelectItem>
                            </SelectContent>
                          </Select>
                        </td>
                        <td className="py-3 px-2">
                          <button onClick={() => deleteEnquiry(enq.enquiry_id)} className="p-1 rounded hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors" title="Delete">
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

        {/* Trial Requests Tab (Entrepreneurship Workshop) */}
        {activeTab === 'trial_requests' && (() => {
          const trialStates = [...new Set(trialEnquiries.map(e => e.state).filter(Boolean))].sort();
          const trialCities = [...new Set(trialEnquiries.filter(e => trialStateFilter === 'all' || e.state === trialStateFilter).map(e => e.city).filter(Boolean))].sort();
          const filteredTrialEnquiries = trialEnquiries.filter(e =>
            (trialStateFilter === 'all' || e.state === trialStateFilter) &&
            (trialCityFilter === 'all' || e.city === trialCityFilter)
          );
          return (
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                <Rocket className="w-5 h-5 text-[#5B21B6]" />
                Entrepreneurship Workshop — Free Trial Requests
                {trialEnquiries.length > 0 && (
                  <span className="text-xs bg-[#5B21B6] text-white px-2 py-0.5 rounded-full">{filteredTrialEnquiries.length}/{trialEnquiries.length}</span>
                )}
              </h2>
              {trialEnquiries.length > 0 && (
                <div className="flex gap-2 items-center">
                  <Select value={trialStateFilter} onValueChange={(v) => { setTrialStateFilter(v); setTrialCityFilter('all'); }}>
                    <SelectTrigger className="w-36 h-8 text-xs" data-testid="trial-filter-state"><SelectValue placeholder="State" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All States</SelectItem>
                      {trialStates.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Select value={trialCityFilter} onValueChange={setTrialCityFilter}>
                    <SelectTrigger className="w-32 h-8 text-xs" data-testid="trial-filter-city"><SelectValue placeholder="City" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Cities</SelectItem>
                      {trialCities.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  {selectedTrialEnquiries.size > 0 && (
                    <Button size="sm" variant="destructive" onClick={bulkDeleteTrialEnquiries} data-testid="bulk-delete-trial-requests">
                      <Trash2 className="w-3 h-3 mr-1" />Delete {selectedTrialEnquiries.size}
                    </Button>
                  )}
                  <Button size="sm" variant="outline" data-testid="download-trial-requests-csv" onClick={() => downloadCSV(
                    filteredTrialEnquiries,
                    ['created_at','parent_name','phone','email','child_name','child_grade','state','city','batch_name','status'],
                    'entrepreneurship_trial_requests.csv'
                  )}>
                    <Download className="w-3 h-3 mr-1" />CSV
                  </Button>
                </div>
              )}
            </div>
            {filteredTrialEnquiries.length === 0 ? (
              <p className="text-gray-500 text-center py-8">{trialEnquiries.length === 0 ? 'No trial requests yet.' : 'No trial requests match this filter.'}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm" data-testid="trial-requests-table">
                  <thead>
                    <tr className="border-b border-gray-200">
                      <th className="py-3 px-2 w-8"><input type="checkbox" checked={selectedTrialEnquiries.size === filteredTrialEnquiries.length && filteredTrialEnquiries.length > 0} onChange={() => setSelectedTrialEnquiries(prev => prev.size === filteredTrialEnquiries.length ? new Set() : new Set(filteredTrialEnquiries.map(e => e.enquiry_id)))} /></th>
                      <th className="text-left py-3 px-3 font-medium text-gray-600">Date</th>
                      <th className="text-left py-3 px-3 font-medium text-gray-600">Parent</th>
                      <th className="text-left py-3 px-3 font-medium text-gray-600">Phone</th>
                      <th className="text-left py-3 px-3 font-medium text-gray-600">Email</th>
                      <th className="text-left py-3 px-3 font-medium text-gray-600">Child</th>
                      <th className="text-left py-3 px-3 font-medium text-gray-600">Grade</th>
                      <th className="text-left py-3 px-3 font-medium text-gray-600">State</th>
                      <th className="text-left py-3 px-3 font-medium text-gray-600">City</th>
                      <th className="text-left py-3 px-3 font-medium text-gray-600">Batch</th>
                      <th className="text-left py-3 px-3 font-medium text-gray-600">Status</th>
                      <th className="py-3 px-2 w-10"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTrialEnquiries.map((enq) => (
                      <tr key={enq.enquiry_id} className="border-b border-gray-100 hover:bg-gray-50" data-testid={`trial-request-row-${enq.enquiry_id}`}>
                        <td className="py-3 px-2"><input type="checkbox" checked={selectedTrialEnquiries.has(enq.enquiry_id)} onChange={() => setSelectedTrialEnquiries(prev => { const s = new Set(prev); s.has(enq.enquiry_id) ? s.delete(enq.enquiry_id) : s.add(enq.enquiry_id); return s; })} /></td>
                        <td className="py-3 px-3 text-gray-500 whitespace-nowrap">
                          {new Date(enq.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </td>
                        <td className="py-3 px-3 font-medium text-gray-800">{enq.parent_name}</td>
                        <td className="py-3 px-3">{enq.phone}</td>
                        <td className="py-3 px-3 text-blue-600">{enq.email}</td>
                        <td className="py-3 px-3">{enq.child_name || '-'}</td>
                        <td className="py-3 px-3">{enq.child_grade === 0 ? 'K' : `Grade ${enq.child_grade}`}</td>
                        <td className="py-3 px-3">{enq.state || <span className="text-gray-400">-</span>}</td>
                        <td className="py-3 px-3">{enq.city || <span className="text-gray-400">-</span>}</td>
                        <td className="py-3 px-3">{enq.batch_name || <span className="text-gray-400">-</span>}</td>
                        <td className="py-3 px-3">
                          <Select
                            value={enq.status}
                            onValueChange={async (val) => {
                              try {
                                await axios.put(`${API}/subscriptions/admin/trial-enquiries/${enq.enquiry_id}/status`, { status: val });
                                setTrialEnquiries(prev => prev.map(e => e.enquiry_id === enq.enquiry_id ? { ...e, status: val } : e));
                                toast.success('Status updated');
                              } catch { toast.error('Failed to update'); }
                            }}
                          >
                            <SelectTrigger className="w-28 h-8 text-xs" data-testid={`trial-request-status-${enq.enquiry_id}`}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="new"><span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-yellow-400 inline-block" />New</span></SelectItem>
                              <SelectItem value="contacted"><span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-400 inline-block" />Contacted</span></SelectItem>
                              <SelectItem value="converted"><span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-400 inline-block" />Converted</span></SelectItem>
                              <SelectItem value="closed"><span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-gray-400 inline-block" />Closed</span></SelectItem>
                            </SelectContent>
                          </Select>
                        </td>
                        <td className="py-3 px-2">
                          <button data-testid={`delete-trial-request-${enq.enquiry_id}`} onClick={() => deleteTrialEnquiry(enq.enquiry_id)} className="p-1 rounded hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors" title="Delete">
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
          );
        })()}

        {/* Call Requests Tab (Homepage "Book a Call") */}
        {activeTab === 'call_requests' && (
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                <Phone className="w-5 h-5 text-[#EE6C4D]" />
                Homepage Call Requests
                {callRequests.length > 0 && (
                  <span className="text-xs bg-[#EE6C4D] text-white px-2 py-0.5 rounded-full">{callRequests.length}</span>
                )}
              </h2>
              {callRequests.length > 0 && (
                <div className="flex gap-2">
                  {selectedCallRequests.size > 0 && (
                    <Button size="sm" variant="destructive" onClick={bulkDeleteCallRequests} data-testid="bulk-delete-call-requests">
                      <Trash2 className="w-3 h-3 mr-1" />Delete {selectedCallRequests.size}
                    </Button>
                  )}
                  <Button size="sm" variant="outline" data-testid="download-call-requests-csv" onClick={() => downloadCSV(
                    callRequests,
                    ['created_at','name','phone','email','program','audience','child_grade','status'],
                    'call_requests.csv'
                  )}>
                    <Download className="w-3 h-3 mr-1" />CSV
                  </Button>
                </div>
              )}
            </div>
            {callRequests.length === 0 ? (
              <p className="text-gray-500 text-center py-8">No call requests yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm" data-testid="call-requests-table">
                  <thead>
                    <tr className="border-b border-gray-200">
                      <th className="py-3 px-2 w-8"><input type="checkbox" checked={selectedCallRequests.size === callRequests.length && callRequests.length > 0} onChange={() => setSelectedCallRequests(prev => prev.size === callRequests.length ? new Set() : new Set(callRequests.map(e => e.request_id)))} /></th>
                      <th className="text-left py-3 px-3 font-medium text-gray-600">Date</th>
                      <th className="text-left py-3 px-3 font-medium text-gray-600">Name</th>
                      <th className="text-left py-3 px-3 font-medium text-gray-600">Phone</th>
                      <th className="text-left py-3 px-3 font-medium text-gray-600">Email</th>
                      <th className="text-left py-3 px-3 font-medium text-gray-600">Program</th>
                      <th className="text-left py-3 px-3 font-medium text-gray-600">Parent/School</th>
                      <th className="text-left py-3 px-3 font-medium text-gray-600">Grade</th>
                      <th className="text-left py-3 px-3 font-medium text-gray-600">Status</th>
                      <th className="py-3 px-2 w-10"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {callRequests.map((req) => (
                      <tr key={req.request_id} className="border-b border-gray-100 hover:bg-gray-50" data-testid={`call-request-row-${req.request_id}`}>
                        <td className="py-3 px-2"><input type="checkbox" checked={selectedCallRequests.has(req.request_id)} onChange={() => setSelectedCallRequests(prev => { const s = new Set(prev); s.has(req.request_id) ? s.delete(req.request_id) : s.add(req.request_id); return s; })} /></td>
                        <td className="py-3 px-3 text-gray-500 whitespace-nowrap">
                          {new Date(req.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </td>
                        <td className="py-3 px-3 font-medium text-gray-800">{req.name}</td>
                        <td className="py-3 px-3">{req.phone}</td>
                        <td className="py-3 px-3 text-blue-600">{req.email}</td>
                        <td className="py-3 px-3">{req.program === 'workshop' ? 'Entrepreneurship Workshop' : 'Financial Literacy Platform'}</td>
                        <td className="py-3 px-3 capitalize">{req.audience}</td>
                        <td className="py-3 px-3">{req.child_grade === 0 ? 'K' : `Grade ${req.child_grade}`}</td>
                        <td className="py-3 px-3">
                          <Select
                            value={req.status}
                            onValueChange={async (val) => {
                              try {
                                await axios.put(`${API}/subscriptions/admin/call-requests/${req.request_id}/status`, { status: val });
                                setCallRequests(prev => prev.map(e => e.request_id === req.request_id ? { ...e, status: val } : e));
                                toast.success('Status updated');
                              } catch { toast.error('Failed to update'); }
                            }}
                          >
                            <SelectTrigger className="w-28 h-8 text-xs" data-testid={`call-request-status-${req.request_id}`}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="new"><span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-yellow-400 inline-block" />New</span></SelectItem>
                              <SelectItem value="contacted"><span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-400 inline-block" />Contacted</span></SelectItem>
                              <SelectItem value="converted"><span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-400 inline-block" />Converted</span></SelectItem>
                              <SelectItem value="closed"><span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-gray-400 inline-block" />Closed</span></SelectItem>
                            </SelectContent>
                          </Select>
                        </td>
                        <td className="py-3 px-2">
                          <button data-testid={`delete-call-request-${req.request_id}`} onClick={() => deleteCallRequest(req.request_id)} className="p-1 rounded hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors" title="Delete">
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

        {/* Guidebook Tab */}
        {activeTab === 'guidebook' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-gray-800">Jobs Guidebook Management</h2>
              <Button
                disabled={guidebookSaving}
                onClick={async () => {
                  setGuidebookSaving(true);
                  try {
                    await axios.put(`${API}/admin/jobs/guidebook`, guidebook);
                    toast.success('Guidebook updated!');
                  } catch (err) {
                    toast.error('Failed to save');
                  } finally {
                    setGuidebookSaving(false);
                  }
                }}
                className="bg-[#06D6A0] hover:bg-[#05C493] text-white"
                data-testid="save-guidebook-btn"
              >
                {guidebookSaving ? 'Saving...' : 'Save Guidebook'}
              </Button>
            </div>
            <p className="text-sm text-gray-500">Edit the guidebook content shown to children and parents on the "My Jobs" page. Supports Markdown-style formatting (### for headings, **bold**).</p>
            
            <div className="bg-white rounded-xl border-2 border-gray-200 p-5">
              <h3 className="font-bold text-[#1D3557] mb-2">Child's Guide</h3>
              <p className="text-xs text-gray-400 mb-2">This is shown to children when they click "Guide" on My Jobs.</p>
              <textarea
                className="w-full h-48 border-2 border-gray-300 rounded-lg p-3 text-sm font-mono resize-y focus:border-[#3D5A80] focus:outline-none"
                value={guidebook.child_guide}
                onChange={(e) => setGuidebook(g => ({ ...g, child_guide: e.target.value }))}
                placeholder="### My Jobs Guide..."
                data-testid="child-guide-textarea"
              />
              <div className="mt-3 p-3 bg-gray-50 rounded-lg">
                <label className="text-xs font-bold text-[#1D3557] block mb-1">Page Audio for Children (max 3 pages)</label>
                <p className="text-xs text-gray-400 mb-2">Upload audio per page. Auto-plays when child opens that page.</p>
                <div className="space-y-2">
                  {[0, 1, 2].map((idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="text-xs font-medium text-gray-500 w-14 shrink-0">Page {idx + 1}</span>
                      {(guidebook.child_page_audios || [])[idx] ? (
                        <div className="flex items-center gap-2 flex-1">
                          <span className="text-xs text-[#06D6A0] font-medium">Uploaded</span>
                          <button type="button" onClick={() => {
                            const audios = [...(guidebook.child_page_audios || [])];
                            audios[idx] = '';
                            setGuidebook(g => ({ ...g, child_page_audios: audios }));
                          }} className="text-xs text-red-500 hover:underline">Remove</button>
                        </div>
                      ) : (
                        <input type="file" accept="audio/*" className="text-xs flex-1"
                          data-testid={`child-page-audio-${idx}`}
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            try {
                              toast.info(`Uploading page ${idx + 1} audio...`);
                              const res = await uploadFile(file, 'audio');
                              const url = res.url || res;
                              const audios = [...(guidebook.child_page_audios || [])];
                              while (audios.length <= idx) audios.push('');
                              audios[idx] = url;
                              setGuidebook(g => ({ ...g, child_page_audios: audios }));
                              toast.success(`Page ${idx + 1} audio uploaded! Remember to Save.`);
                            } catch (err) { toast.error('Failed to upload audio'); }
                          }}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
            
            <div className="bg-white rounded-xl border-2 border-gray-200 p-5">
              <h3 className="font-bold text-[#1D3557] mb-2">Parent's Guide</h3>
              <p className="text-xs text-gray-400 mb-2">This is shown to parents to help them manage their child's jobs.</p>
              <textarea
                className="w-full h-48 border-2 border-gray-300 rounded-lg p-3 text-sm font-mono resize-y focus:border-[#3D5A80] focus:outline-none"
                value={guidebook.parent_guide}
                onChange={(e) => setGuidebook(g => ({ ...g, parent_guide: e.target.value }))}
                placeholder="### Parent's Guide to My Jobs..."
                data-testid="parent-guide-textarea"
              />
              <div className="mt-3 p-3 bg-gray-50 rounded-lg">
                <label className="text-xs font-bold text-[#1D3557] block mb-1">Page Audio for Parents (max 3 pages)</label>
                <p className="text-xs text-gray-400 mb-2">Upload audio per page. Auto-plays when parent opens that page.</p>
                <div className="space-y-2">
                  {[0, 1, 2].map((idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="text-xs font-medium text-gray-500 w-14 shrink-0">Page {idx + 1}</span>
                      {(guidebook.parent_page_audios || [])[idx] ? (
                        <div className="flex items-center gap-2 flex-1">
                          <span className="text-xs text-[#06D6A0] font-medium">Uploaded</span>
                          <button type="button" onClick={() => {
                            const audios = [...(guidebook.parent_page_audios || [])];
                            audios[idx] = '';
                            setGuidebook(g => ({ ...g, parent_page_audios: audios }));
                          }} className="text-xs text-red-500 hover:underline">Remove</button>
                        </div>
                      ) : (
                        <input type="file" accept="audio/*" className="text-xs flex-1"
                          data-testid={`parent-page-audio-${idx}`}
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            try {
                              toast.info(`Uploading page ${idx + 1} audio...`);
                              const res = await uploadFile(file, 'audio');
                              const url = res.url || res;
                              const audios = [...(guidebook.parent_page_audios || [])];
                              while (audios.length <= idx) audios.push('');
                              audios[idx] = url;
                              setGuidebook(g => ({ ...g, parent_page_audios: audios }));
                              toast.success(`Page ${idx + 1} audio uploaded! Remember to Save.`);
                            } catch (err) { toast.error('Failed to upload audio'); }
                          }}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Reset Password Dialog */}
      <Dialog open={resetPwDialog.open} onOpenChange={(open) => !open && setResetPwDialog({ ...resetPwDialog, open: false })}>
        <DialogContent className="max-w-md max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-blue-500" />
              Reset Password
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-2">
            <p className="text-sm text-gray-600">
              Setting a new password for <span className="font-semibold text-gray-900">{resetPwDialog.userName}</span>.
              Their current session will be ended and they must log in again.
            </p>
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">New Password</label>
              <div className="relative">
                <Input
                  type={resetPwForm.show ? 'text' : 'password'}
                  placeholder="Minimum 6 characters"
                  value={resetPwForm.password}
                  onChange={e => setResetPwForm(p => ({ ...p, password: e.target.value }))}
                  className="text-base pr-10"
                  data-testid="reset-pw-new-input"
                />
                <button
                  type="button"
                  onClick={() => setResetPwForm(p => ({ ...p, show: !p.show }))}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  {resetPwForm.show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">Confirm Password</label>
              <Input
                type={resetPwForm.show ? 'text' : 'password'}
                placeholder="Re-enter new password"
                value={resetPwForm.confirm}
                onChange={e => setResetPwForm(p => ({ ...p, confirm: e.target.value }))}
                className="text-base"
                data-testid="reset-pw-confirm-input"
                onKeyDown={e => e.key === 'Enter' && handleResetPassword()}
              />
            </div>
            {resetPwForm.password && resetPwForm.confirm && resetPwForm.password !== resetPwForm.confirm && (
              <p className="text-xs text-red-500">Passwords do not match</p>
            )}
            <div className="flex gap-2 pt-1">
              <Button
                onClick={handleResetPassword}
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white"
                disabled={!resetPwForm.password || !resetPwForm.confirm}
                data-testid="reset-pw-submit-btn"
              >
                Reset Password
              </Button>
              <Button
                variant="outline"
                onClick={() => setResetPwDialog({ open: false, userId: null, userName: '' })}
              >
                Cancel
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Subscription Management Dialog */}
      <Dialog open={subDialog.open} onOpenChange={(open) => !open && setSubDialog({ ...subDialog, open: false })}>
        <DialogContent className="bg-white border-2 border-gray-200 rounded-xl max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-gray-800 flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-[#06D6A0]" />
              Manage Subscription
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-2">
            <p className="text-sm text-gray-600">
              User: <span className="font-semibold">{subDialog.userName}</span>
            </p>
            <p className="text-sm text-gray-600">
              Current Status: {' '}
              <span className={`font-semibold ${subDialog.currentStatus === 'active' ? 'text-green-600' : subDialog.currentStatus === 'expired' ? 'text-orange-600' : 'text-red-600'}`}>
                {subDialog.currentStatus === 'active' ? 'Active' : subDialog.currentStatus === 'expired' ? 'Expired' : 'Inactive'}
              </span>
            </p>

            {subDialog.currentStatus !== 'active' ? (
              <>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    <Clock className="w-3.5 h-3.5 inline mr-1" />
                    Subscription Duration
                  </label>
                  <Select value={subDuration} onValueChange={setSubDuration}>
                    <SelectTrigger data-testid="sub-duration-select">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1_day">1 Day</SelectItem>
                      <SelectItem value="1_week">1 Week</SelectItem>
                      <SelectItem value="1_month">1 Month</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <button
                  onClick={() => handleSubscriptionChange('active', subDuration)}
                  className="w-full py-2 bg-[#06D6A0] text-white rounded-lg hover:bg-[#05C090] font-medium"
                  data-testid="activate-sub-btn"
                >
                  Activate Subscription
                </button>
              </>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    <Clock className="w-3.5 h-3.5 inline mr-1" />
                    Extend / Change Duration
                  </label>
                  <Select value={subDuration} onValueChange={setSubDuration}>
                    <SelectTrigger data-testid="sub-duration-select">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1_day">1 Day</SelectItem>
                      <SelectItem value="1_week">1 Week</SelectItem>
                      <SelectItem value="1_month">1 Month</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <button
                  onClick={() => handleSubscriptionChange('active', subDuration)}
                  className="w-full py-2 bg-[#3D5A80] text-white rounded-lg hover:bg-[#2A4A6B] font-medium"
                  data-testid="extend-sub-btn"
                >
                  Renew Subscription
                </button>
                <button
                  onClick={() => handleSubscriptionChange('inactive')}
                  className="w-full py-2 bg-red-50 text-red-600 border border-red-200 rounded-lg hover:bg-red-100 font-medium"
                  data-testid="deactivate-sub-btn"
                >
                  Deactivate Subscription
                </button>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
