import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { UserPlus } from 'lucide-react';
import { API } from '@/App';

const inr = (n) => `₹${n.toLocaleString('en-IN')}`;
const ordinal = (n) => `${n}${['th', 'st', 'nd', 'rd'][n] || 'th'}`;
const children = (n) => `${n} ${n === 1 ? 'child' : 'children'}`;

const loadRazorpay = () => new Promise((resolve) => {
  if (window.Razorpay) return resolve(true);
  const script = document.createElement('script');
  script.src = 'https://checkout.razorpay.com/v1/checkout.js';
  script.onload = () => resolve(true);
  script.onerror = () => resolve(false);
  document.body.appendChild(script);
});

export const useChildSeats = (enabled = true) => {
  const [seats, setSeats] = useState(null);
  const refresh = useCallback(() => {
    if (!enabled) return;
    axios.get(`${API}/subscriptions/child-seats`)
      .then((res) => setSeats(res.data))
      .catch(() => setSeats(null));
  }, [enabled]);
  useEffect(refresh, [refresh]);
  return [seats, refresh];
};

export const ChildSeatOffer = ({ seats, user, onPaid, onCheckoutOpen }) => {
  const [busy, setBusy] = useState(false);
  if (!seats?.has_plan) return null;

  const pay = async () => {
    setBusy(true);
    try {
      if (!(await loadRazorpay())) throw new Error('load');
      const { data } = await axios.post(`${API}/subscriptions/child-seats/order`);
      const checkout = new window.Razorpay({
        key: data.key_id,
        amount: data.amount,
        currency: data.currency,
        order_id: data.order_id,
        name: 'CoinQuest',
        description: `Add ${ordinal(seats.child_number)} child`,
        prefill: { name: user?.name || '', email: user?.email || '' },
        theme: { color: '#1D3557' },
        handler: async (response) => {
          try {
            await axios.post(`${API}/subscriptions/child-seats/verify`, response);
            toast.success('Payment received. You can now link your child.');
            onPaid();
          } catch (error) {
            toast.error(error.response?.data?.detail || 'Payment could not be verified. Please contact support.');
          }
        },
      });
      // Our dialog would block clicks on the payment window
      onCheckoutOpen?.();
      checkout.open();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Payment window could not open. Please try again.');
    }
    setBusy(false);
  };

  return (
    <div className="rounded-xl border-2 border-[#1D3557]/20 bg-[#E0FBFC] p-4 space-y-2 text-[#1D3557]" data-testid="child-seat-offer">
      <p className="text-sm" data-testid="child-seat-summary">
        Your plan covers <b>{children(seats.paid)}</b> and {seats.used} {seats.used === 1 ? 'is' : 'are'} linked.
      </p>
      {seats.can_link && <p className="text-sm">You can link {children(seats.paid - seats.used)} more at no extra cost.</p>}
      {seats.can_buy && (
        <>
          <p className="text-sm" data-testid="child-seat-price">
            Add a {ordinal(seats.child_number)} child for <b className="text-lg">{inr(seats.price)}</b>
          </p>
          <p className="text-xs text-[#3D5A80]">
            {inr(seats.full_price)} for the full plan, reduced for the {seats.days_left} {seats.days_left === 1 ? 'day' : 'days'} left.
            Ends with your current plan on {new Date(seats.end_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}.
          </p>
          <button type="button" onClick={pay} disabled={busy} className="btn-primary w-full py-2 flex items-center justify-center gap-2" data-testid="child-seat-pay-btn">
            <UserPlus className="w-4 h-4" /> {busy ? 'Opening payment…' : `Pay ${inr(seats.price)}`}
          </button>
        </>
      )}
      {!seats.can_link && seats.paid >= seats.max && <p className="text-sm">This is the maximum of {seats.max} children.</p>}
    </div>
  );
};
