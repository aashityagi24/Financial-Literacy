import { useState, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import axios from 'axios';
import { hasGarden, hasStocks } from '@/config/features';
import { API, getAssetUrl } from '@/App';
import { toast } from 'sonner';
import { Users, Gift, Target, ChevronLeft, HandHeart, Search, Coins, Package } from 'lucide-react';
import { Progress } from '@/components/ui/progress';
import { getDefaultAvatar } from '@/utils/avatars';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export default function ClassmatesPage({ user }) {
  const navigate = useNavigate();
  const location = useLocation();
  const goBack = () => {
    if (location.key && location.key !== 'default') navigate(-1);
    else navigate('/dashboard');
  };
  const [classmates, setClassmates] = useState([]);
  const [classroom, setClassroom] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedClassmate, setSelectedClassmate] = useState(null);
  const [showGiftDialog, setShowGiftDialog] = useState(false);
  const [showRequestDialog, setShowRequestDialog] = useState(false);
  const [giftMode, setGiftMode] = useState('money'); // 'money' | 'item'
  const [giftForm, setGiftForm] = useState({ amount: '', message: '', item_name: '', item_description: '' });
  const [requestMode, setRequestMode] = useState('money'); // 'money' | 'item'
  const [requestForm, setRequestForm] = useState({ amount: '', reason: '', item_name: '' });
  const [submitting, setSubmitting] = useState(false);
  const [wallet, setWallet] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const [classmatesRes, walletRes] = await Promise.all([
        axios.get(`${API}/child/classmates`),
        axios.get(`${API}/wallet`)
      ]);
      setClassmates(classmatesRes.data.classmates || []);
      setClassroom(classmatesRes.data.classroom);
      setWallet(walletRes.data);
    } catch (error) {
      console.error('Failed to fetch data:', error);
    } finally {
      setLoading(false);
    }
  };

  const giftingBalance = wallet?.accounts?.find(a => a.account_type === 'gifting')?.balance || 0;

  const handleGiftMoney = async () => {
    if (giftMode === 'item') {
      if (!giftForm.item_name.trim()) {
        toast.error('Please tell us what you want to gift');
        return;
      }
      setSubmitting(true);
      try {
        await axios.post(`${API}/child/gift-money`, {
          to_user_id: selectedClassmate.user_id,
          gift_type: 'item',
          item_name: giftForm.item_name.trim(),
          item_description: giftForm.item_description.trim() || null,
          message: giftForm.message
        });
        toast.success(`Gift offer sent to ${selectedClassmate.name}! 🎁`);
        setShowGiftDialog(false);
        setGiftForm({ amount: '', message: '', item_name: '', item_description: '' });
        setGiftMode('money');
        setSelectedClassmate(null);
        fetchData();
      } catch (error) {
        toast.error(error.response?.data?.detail || 'Failed to send gift');
      } finally {
        setSubmitting(false);
      }
      return;
    }
    
    if (!giftForm.amount || parseFloat(giftForm.amount) <= 0) {
      toast.error('Please enter a valid amount');
      return;
    }

    if (parseFloat(giftForm.amount) > giftingBalance) {
      toast.error('Not enough balance in your Giving jar');
      return;
    }

    setSubmitting(true);
    try {
      await axios.post(`${API}/child/gift-money`, {
        to_user_id: selectedClassmate.user_id,
        gift_type: 'money',
        amount: parseFloat(giftForm.amount),
        message: giftForm.message
      });
      toast.success(`Gift sent to ${selectedClassmate.name}! 🎁`);
      setShowGiftDialog(false);
      setGiftForm({ amount: '', message: '', item_name: '', item_description: '' });
      setGiftMode('money');
      setSelectedClassmate(null);
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to send gift');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestGift = async () => {
    if (requestMode === 'item') {
      if (!requestForm.item_name.trim()) {
        toast.error('Please tell us what you want to ask for');
        return;
      }
      setSubmitting(true);
      try {
        await axios.post(`${API}/child/request-gift`, {
          to_user_id: selectedClassmate.user_id,
          request_type: 'item',
          item_name: requestForm.item_name.trim(),
          message: requestForm.reason
        });
        toast.success(`Request sent to ${selectedClassmate.name}! 💝`);
        setShowRequestDialog(false);
        setRequestForm({ amount: '', reason: '', item_name: '' });
        setRequestMode('money');
        setSelectedClassmate(null);
      } catch (error) {
        toast.error(error.response?.data?.detail || 'Failed to send request');
      } finally {
        setSubmitting(false);
      }
      return;
    }
    
    if (!requestForm.amount || parseFloat(requestForm.amount) <= 0) {
      toast.error('Please enter a valid amount');
      return;
    }

    setSubmitting(true);
    try {
      await axios.post(`${API}/child/request-gift`, {
        to_user_id: selectedClassmate.user_id,
        request_type: 'money',
        amount: parseFloat(requestForm.amount),
        message: requestForm.reason
      });
      toast.success(`Request sent to ${selectedClassmate.name}! 💝`);
      setShowRequestDialog(false);
      setRequestForm({ amount: '', reason: '', item_name: '' });
      setRequestMode('money');
      setSelectedClassmate(null);
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to send request');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-[#E0FBFC] to-[#98C1D9] flex items-center justify-center">
        <div className="text-center">
          <Users className="w-16 h-16 mx-auto text-[#3D5A80] animate-pulse mb-4" />
          <p className="text-[#1D3557] font-bold">Loading classmates...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#E0FBFC] to-[#98C1D9]">
      {/* Header */}
      <header className="bg-[#3D5A80] border-b-3 border-[#1D3557]">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center gap-4">
            <button onClick={goBack} className="p-2 rounded-xl border-2 border-white hover:bg-white/20" data-testid="classmates-back-btn">
              <ChevronLeft className="w-5 h-5 text-white" />
            </button>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-white rounded-xl border-3 border-[#1D3557] flex items-center justify-center">
                <Users className="w-6 h-6 text-[#3D5A80]" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-white" style={{ fontFamily: 'Fredoka' }}>My Classroom</h1>
                {classroom && <p className="text-sm text-white/80">{classroom.name}</p>}
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6">
        {!classroom ? (
          <div className="card-playful p-8 text-center">
            <Users className="w-16 h-16 mx-auto text-[#98C1D9] mb-4" />
            <h2 className="text-xl font-bold text-[#1D3557] mb-2">No Classroom Yet</h2>
            <p className="text-[#3D5A80] mb-4">Join a classroom to see your classmates!</p>
            <Link to="/profile" className="btn-primary px-6 py-3 inline-block">
              Go to Profile to Join →
            </Link>
          </div>
        ) : classmates.length === 0 ? (
          <div className="card-playful p-8 text-center">
            <Users className="w-16 h-16 mx-auto text-[#98C1D9] mb-4" />
            <h2 className="text-xl font-bold text-[#1D3557] mb-2">No Classmates Yet</h2>
            <p className="text-[#3D5A80]">Share your classroom invite code with friends!</p>
          </div>
        ) : (
          <>
            {/* Stats Bar */}
            <div className="card-playful p-4 mb-4">
              <div className="flex items-center justify-between">
                <div className="text-center">
                  <p className="text-2xl font-bold text-[#1D3557]">{classmates.length}</p>
                  <p className="text-sm text-[#3D5A80]">Classmates</p>
                </div>
                <div className="text-center">
                  <p className="text-2xl font-bold text-[#06D6A0]">₹{giftingBalance.toFixed(0)}</p>
                  <p className="text-sm text-[#3D5A80]">Your Giving Jar</p>
                </div>
              </div>
            </div>
            
            {/* Search Bar */}
            <div className="relative mb-4">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-[#3D5A80]" />
              <Input
                type="text"
                placeholder="Search classmates by name..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10 py-2 h-10 text-base bg-white border-2 border-[#1D3557]/20 rounded-xl"
                data-testid="classmates-page-search"
              />
            </div>

            {/* Classmates List */}
            <div className="space-y-3">
              {classmates
                .filter(c => c.name?.toLowerCase().includes(searchQuery.toLowerCase()))
                .map((classmate) => (
                <div 
                  key={classmate.user_id}
                  className="card-playful p-3"
                >
                  <div className="flex items-start gap-3">
                    <img 
                      src={classmate.picture || getDefaultAvatar('child', classmate.name)} 
                      alt={classmate.name}
                      className="w-12 h-12 rounded-full border-2 border-[#1D3557]"
                      onError={(e) => { e.target.src = getDefaultAvatar('child', classmate.name); }}
                    />
                    <div className="flex-1">
                      <h3 className="font-bold text-[#1D3557] text-base">{classmate.name}</h3>
                      
                      {/* Stats Grid - Compact. The Invested + P/L tiles are grade-aware
                          based on the VIEWER's grade (financial vocabulary comprehension):
                          • Viewer K (grade 0): neither tile (no garden, no stocks)
                          • Viewer Grade 1-5: Garden tile only (no P/L — they don't know profit/loss yet)
                          • Viewer Grade 6-9: Invested + P/L (stocks introduce real P/L) */}
                      {(() => {
                        const viewerGrade = user?.grade ?? 5;
                        const showInvested = viewerGrade >= 1;
                        const showPL = hasStocks(viewerGrade);
                        const visibleCount = 5 + (showInvested ? 1 : 0) + (showPL ? 1 : 0) + 1; // streak/lessons/quests/saved/spending + invested? + pl? + badges
                        return (
                      <div className={`grid grid-cols-4 sm:grid-cols-${Math.min(visibleCount, 8)} gap-1.5 mt-2`}>
                        <div className="bg-[#FFD23F]/20 rounded-lg px-2 py-1 text-center">
                          <p className="text-sm font-bold text-[#1D3557]">🔥 {classmate.streak_count || 0}</p>
                          <p className="text-[9px] text-[#3D5A80]">Streak</p>
                        </div>
                        <div className="bg-[#4CC9F0]/20 rounded-lg px-2 py-1 text-center">
                          <p className="text-sm font-bold text-[#1D3557]">📚 {classmate.lessons_completed || 0}</p>
                          <p className="text-[9px] text-[#3D5A80]">Lessons</p>
                        </div>
                        <div className="bg-[#EE6C4D]/20 rounded-lg px-2 py-1 text-center">
                          <p className="text-sm font-bold text-[#1D3557]">✅ {classmate.quests_completed || 0}</p>
                          <p className="text-[9px] text-[#3D5A80]">Quests</p>
                        </div>
                        <div className="bg-[#06D6A0]/20 rounded-lg px-2 py-1 text-center">
                          <p className="text-sm font-bold text-[#1D3557]">💰 ₹{classmate.total_saved || 0}</p>
                          <p className="text-[9px] text-[#3D5A80]">Saved</p>
                        </div>
                        <div className="bg-[#3D5A80]/20 rounded-lg px-2 py-1 text-center">
                          <p className="text-sm font-bold text-[#1D3557]">💵 ₹{classmate.spending_balance || 0}</p>
                          <p className="text-[9px] text-[#3D5A80]">Spending</p>
                        </div>
                        {showInvested && (
                          <div className="bg-[#9B5DE5]/20 rounded-lg px-2 py-1 text-center">
                            <p className="text-sm font-bold text-[#1D3557]">
                              {hasGarden(viewerGrade) ? '🌱' : '📈'} ₹{classmate.investment_value || 0}
                            </p>
                            <p className="text-[9px] text-[#3D5A80]">{hasGarden(viewerGrade) ? 'Garden' : 'Invested'}</p>
                          </div>
                        )}
                        {showPL && (
                          <div className={`${classmate.investment_profit >= 0 ? 'bg-[#06D6A0]/20' : 'bg-[#EE6C4D]/20'} rounded-lg px-2 py-1 text-center`}>
                            <p className={`text-sm font-bold ${classmate.investment_profit >= 0 ? 'text-[#06D6A0]' : 'text-[#EE6C4D]'}`}>
                              {classmate.investment_profit >= 0 ? '+' : '-'}₹{Math.abs(classmate.investment_profit || 0)}
                            </p>
                            <p className="text-[9px] text-[#3D5A80]">P/L</p>
                          </div>
                        )}
                        <div className="bg-[#F72585]/20 rounded-lg px-2 py-1 text-center">
                          <p className="text-sm font-bold text-[#1D3557]">🏆 {classmate.badges || 0}</p>
                          <p className="text-[9px] text-[#3D5A80]">Badges</p>
                        </div>
                      </div>
                        );
                      })()}
                      
                      {/* Savings Goals */}
                      {classmate.savings_goals?.length > 0 && (
                        <div className="mt-3 space-y-2">
                          <p className="text-sm text-[#3D5A80] font-medium flex items-center gap-1">
                            <Target className="w-4 h-4" /> Saving for:
                          </p>
                          {classmate.savings_goals.map((goal, idx) => (
                            <div key={idx} className="bg-[#F8F9FA] rounded-xl p-3 border border-[#E0E0E0]">
                              <div className="flex items-center gap-2 mb-2">
                                {goal.image_url ? (
                                  <img src={getAssetUrl(goal.image_url)} alt="" className="w-8 h-8 rounded-lg object-cover border border-[#1D3557]" />
                                ) : (
                                  <span className="text-lg">🎯</span>
                                )}
                                <span className="font-medium text-[#1D3557] text-sm">{goal.title}</span>
                              </div>
                              <Progress 
                                value={Math.min(((goal.current_amount || 0) / goal.target_amount) * 100, 100)} 
                                className="h-2 mb-2" 
                              />
                              <div className="flex items-center justify-between text-xs">
                                <span className="text-[#06D6A0] font-bold">₹{goal.current_amount?.toFixed(0) || 0} saved</span>
                                <span className="text-[#1D3557] font-bold flex items-center gap-1">
                                  <Target className="w-3 h-3" />₹{goal.target_amount?.toFixed(0)}
                                </span>
                              </div>
                              {goal.deadline && (
                                <p className="text-xs text-[#3D5A80] mt-1">
                                  By {new Date(goal.deadline).toLocaleDateString()}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Work this classmate is doing — titles only, no earnings shown.
                          Two buckets: Jobs (paid weekly) & Chores (one-off tasks). */}
                      {(classmate.jobs?.length > 0 || classmate.chores?.length > 0) && (
                        <div className="mt-3 grid grid-cols-2 gap-2" data-testid={`classmate-work-${classmate.user_id}`}>
                          <div className="bg-amber-50 rounded-xl p-2.5 border border-amber-200">
                            <p className="text-[11px] text-amber-700 font-bold uppercase tracking-wider mb-1.5">
                              💼 Jobs
                            </p>
                            {classmate.jobs?.length > 0 ? (
                              <ul className="space-y-0.5">
                                {classmate.jobs.slice(0, 3).map((j, i) => (
                                  <li key={i} className="text-xs text-[#1D3557] truncate">• {j.title}</li>
                                ))}
                                {classmate.jobs.length > 3 && (
                                  <li className="text-[10px] text-[#3D5A80] italic">+{classmate.jobs.length - 3} more</li>
                                )}
                              </ul>
                            ) : (
                              <p className="text-[11px] text-[#3D5A80] italic">No active jobs</p>
                            )}
                          </div>
                          <div className="bg-violet-50 rounded-xl p-2.5 border border-violet-200">
                            <p className="text-[11px] text-violet-700 font-bold uppercase tracking-wider mb-1.5">
                              🧹 Chores
                            </p>
                            {classmate.chores?.length > 0 ? (
                              <ul className="space-y-0.5">
                                {classmate.chores.slice(0, 3).map((c, i) => (
                                  <li key={i} className="text-xs text-[#1D3557] truncate">• {c.title}</li>
                                ))}
                                {classmate.chores.length > 3 && (
                                  <li className="text-[10px] text-[#3D5A80] italic">+{classmate.chores.length - 3} more</li>
                                )}
                              </ul>
                            ) : (
                              <p className="text-[11px] text-[#3D5A80] italic">No active chores</p>
                            )}
                          </div>
                        </div>
                      )}
                      
                      {/* Action Buttons */}
                      <div className="flex gap-2 mt-3">
                        <button
                          onClick={() => {
                            setSelectedClassmate(classmate);
                            setShowGiftDialog(true);
                          }}
                          className="flex items-center gap-2 px-4 py-2 bg-[#06D6A0] text-white text-sm font-bold rounded-xl hover:bg-[#05b88a]"
                        >
                          <Gift className="w-4 h-4" /> Give Gift
                        </button>
                        <button
                          onClick={() => {
                            setSelectedClassmate(classmate);
                            setShowRequestDialog(true);
                          }}
                          className="flex items-center gap-2 px-4 py-2 bg-[#FFD23F] text-[#1D3557] text-sm font-bold rounded-xl hover:bg-[#FFE066]"
                        >
                          <HandHeart className="w-4 h-4" /> Ask for Gift
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </main>

      {/* Gift Money Dialog */}
      <Dialog open={showGiftDialog} onOpenChange={(open) => { setShowGiftDialog(open); if (!open) setGiftMode('money'); }}>
        <DialogContent className="bg-white border-3 border-[#1D3557] rounded-3xl max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-[#1D3557]" style={{ fontFamily: 'Fredoka' }}>
              <Gift className="w-5 h-5 inline mr-2 text-[#06D6A0]" />
              Give a Gift to {selectedClassmate?.name}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            {/* Money / Item Toggle */}
            <div className="grid grid-cols-2 gap-2" data-testid="give-gift-mode-toggle">
              <button
                onClick={() => setGiftMode('money')}
                className={`p-3 rounded-xl border-2 flex items-center justify-center gap-2 font-bold transition-all ${
                  giftMode === 'money'
                    ? 'border-[#06D6A0] bg-[#06D6A0]/10 text-[#06D6A0]'
                    : 'border-gray-200 text-[#3D5A80] hover:border-gray-300'
                }`}
                data-testid="give-gift-mode-money"
              >
                <Coins className="w-5 h-5" />
                Money
              </button>
              <button
                onClick={() => setGiftMode('item')}
                className={`p-3 rounded-xl border-2 flex items-center justify-center gap-2 font-bold transition-all ${
                  giftMode === 'item'
                    ? 'border-[#EE6C4D] bg-[#EE6C4D]/10 text-[#EE6C4D]'
                    : 'border-gray-200 text-[#3D5A80] hover:border-gray-300'
                }`}
                data-testid="give-gift-mode-item"
              >
                <Package className="w-5 h-5" />
                Item (Toy, etc.)
              </button>
            </div>

            {giftMode === 'money' ? (
              <>
                <div className="bg-[#FFD23F]/20 rounded-xl p-3 border-2 border-[#FFD23F]">
                  <p className="text-sm text-[#1D3557]">
                    Your Giving Jar: <strong>₹{giftingBalance?.toFixed(0) || 0}</strong>
                  </p>
                </div>
                <div>
                  <label className="text-sm font-bold text-[#1D3557] mb-1 block">Amount (₹)</label>
                  <Input
                    type="number"
                    placeholder="How much?"
                    value={giftForm.amount}
                    onChange={(e) => setGiftForm({...giftForm, amount: e.target.value})}
                    className="border-3 border-[#1D3557] rounded-xl"
                    data-testid="give-gift-amount"
                  />
                </div>
              </>
            ) : (
              <>
                <div className="bg-[#EE6C4D]/10 rounded-xl p-3 border-2 border-[#EE6C4D]/40">
                  <p className="text-xs text-[#3D5A80]">
                    🎁 No money will be moved — you&apos;re offering a real-world item. We&apos;ll let your friend know.
                  </p>
                </div>
                <div>
                  <label className="text-sm font-bold text-[#1D3557] mb-1 block">What are you gifting?</label>
                  <Input
                    placeholder="e.g., Lego set, Crayons, Storybook"
                    value={giftForm.item_name}
                    onChange={(e) => setGiftForm({...giftForm, item_name: e.target.value})}
                    className="border-3 border-[#1D3557] rounded-xl"
                    data-testid="give-gift-item-name"
                  />
                </div>
                <div>
                  <label className="text-sm font-bold text-[#1D3557] mb-1 block">Tell them more (optional)</label>
                  <Input
                    placeholder="e.g., The red one with 200 pieces"
                    value={giftForm.item_description}
                    onChange={(e) => setGiftForm({...giftForm, item_description: e.target.value})}
                    className="border-3 border-[#1D3557] rounded-xl"
                  />
                </div>
              </>
            )}
            
            <div>
              <label className="text-sm font-bold text-[#1D3557] mb-1 block">Message (optional)</label>
              <Textarea
                placeholder="Write a nice message!"
                value={giftForm.message}
                onChange={(e) => setGiftForm({...giftForm, message: e.target.value})}
                className="border-3 border-[#1D3557] rounded-xl"
                rows={2}
              />
            </div>
            
            <div className="flex gap-3">
              <button
                onClick={() => setShowGiftDialog(false)}
                className="flex-1 py-3 font-bold rounded-xl border-3 border-[#1D3557] bg-white text-[#1D3557] hover:bg-[#E0FBFC]"
              >
                Cancel
              </button>
              <button
                onClick={handleGiftMoney}
                disabled={submitting || (giftMode === 'money' ? !giftForm.amount : !giftForm.item_name)}
                className="flex-1 btn-primary py-3 disabled:opacity-50"
                data-testid="give-gift-submit"
              >
                {submitting ? 'Sending...' : 'Send Gift 🎁'}
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Request Gift Dialog */}
      <Dialog open={showRequestDialog} onOpenChange={(open) => { setShowRequestDialog(open); if (!open) setRequestMode('money'); }}>
        <DialogContent className="bg-white border-3 border-[#1D3557] rounded-3xl max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-[#1D3557]" style={{ fontFamily: 'Fredoka' }}>
              <HandHeart className="w-5 h-5 inline mr-2 text-[#FFD23F]" />
              Ask {selectedClassmate?.name} for a Gift
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <p className="text-sm text-[#3D5A80]">
              They&apos;ll get a notification and can choose to help you out! 💝
            </p>

            {/* Money / Item Toggle */}
            <div className="grid grid-cols-2 gap-2" data-testid="ask-gift-mode-toggle">
              <button
                onClick={() => setRequestMode('money')}
                className={`p-3 rounded-xl border-2 flex items-center justify-center gap-2 font-bold transition-all ${
                  requestMode === 'money'
                    ? 'border-[#FFD23F] bg-[#FFD23F]/20 text-[#1D3557]'
                    : 'border-gray-200 text-[#3D5A80] hover:border-gray-300'
                }`}
                data-testid="ask-gift-mode-money"
              >
                <Coins className="w-5 h-5" />
                Money
              </button>
              <button
                onClick={() => setRequestMode('item')}
                className={`p-3 rounded-xl border-2 flex items-center justify-center gap-2 font-bold transition-all ${
                  requestMode === 'item'
                    ? 'border-[#EE6C4D] bg-[#EE6C4D]/10 text-[#EE6C4D]'
                    : 'border-gray-200 text-[#3D5A80] hover:border-gray-300'
                }`}
                data-testid="ask-gift-mode-item"
              >
                <Package className="w-5 h-5" />
                Item (Toy, etc.)
              </button>
            </div>
            
            {requestMode === 'money' ? (
              <div>
                <label className="text-sm font-bold text-[#1D3557] mb-1 block">Amount (₹)</label>
                <Input
                  type="number"
                  placeholder="How much do you need?"
                  value={requestForm.amount}
                  onChange={(e) => setRequestForm({...requestForm, amount: e.target.value})}
                  className="border-3 border-[#1D3557] rounded-xl"
                  data-testid="ask-gift-amount"
                />
              </div>
            ) : (
              <div>
                <label className="text-sm font-bold text-[#1D3557] mb-1 block">What do you want?</label>
                <Input
                  placeholder="e.g., Lego set, Crayons, Storybook"
                  value={requestForm.item_name}
                  onChange={(e) => setRequestForm({...requestForm, item_name: e.target.value})}
                  className="border-3 border-[#1D3557] rounded-xl"
                  data-testid="ask-gift-item-name"
                />
              </div>
            )}
            
            <div>
              <label className="text-sm font-bold text-[#1D3557] mb-1 block">Reason (optional)</label>
              <Textarea
                placeholder="Tell them why you need it!"
                value={requestForm.reason}
                onChange={(e) => setRequestForm({...requestForm, reason: e.target.value})}
                className="border-3 border-[#1D3557] rounded-xl"
                rows={2}
              />
            </div>
            
            <div className="flex gap-3">
              <button
                onClick={() => setShowRequestDialog(false)}
                className="flex-1 py-3 font-bold rounded-xl border-3 border-[#1D3557] bg-white text-[#1D3557] hover:bg-[#E0FBFC]"
              >
                Cancel
              </button>
              <button
                onClick={handleRequestGift}
                disabled={submitting || (requestMode === 'money' ? !requestForm.amount : !requestForm.item_name)}
                className="flex-1 btn-primary py-3 disabled:opacity-50"
                data-testid="ask-gift-submit"
              >
                {submitting ? 'Sending...' : 'Send Request 💝'}
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
