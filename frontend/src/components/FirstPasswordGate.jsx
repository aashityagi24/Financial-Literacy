import { useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { API } from '@/App';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function FirstPasswordGate({ user, onDone, onLogout }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (password.length < 6) return setError('Use at least 6 letters, numbers or symbols');
    if (password !== confirm) return setError("The two passwords don't match");
    setError('');
    setSaving(true);
    try {
      await axios.put(`${API}/auth/first-password`, { new_password: password });
      toast.success('Your new password is saved!');
      onDone();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'Could not save your password. Please try again.');
      setSaving(false);
    }
  };

  const type = visible ? 'text' : 'password';

  return (
    <div className="min-h-screen bg-[#E0FBFC] flex items-center justify-center p-4" data-testid="first-password-gate">
      <form onSubmit={handleSubmit} className="w-full max-w-md bg-white rounded-3xl border-[3px] border-[#1D3557] p-6 sm:p-8 space-y-5">
        <div>
          <div className="w-12 h-12 rounded-2xl bg-[#FFD23F] border-2 border-[#1D3557] flex items-center justify-center mb-4">
            <KeyRound className="w-6 h-6 text-[#1D3557]" />
          </div>
          <h1 className="text-2xl font-bold text-[#1D3557]" style={{ fontFamily: 'Fredoka' }}>Choose your own password</h1>
          <p className="text-[#3D5A80] mt-1">
            Hi {user.name}! Pick a new password to replace the one your school gave you. You&apos;ll use it every time you sign in.
          </p>
        </div>
        <div>
          <label htmlFor="first-password-new" className="block text-sm font-medium text-[#1D3557] mb-1">New password</label>
          <Input id="first-password-new" type={type} value={password} onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password" autoFocus data-testid="first-password-new-input" />
          <p className="text-xs text-[#3D5A80] mt-1">At least 6 characters</p>
        </div>
        <div>
          <label htmlFor="first-password-confirm" className="block text-sm font-medium text-[#1D3557] mb-1">Type it again</label>
          <Input id="first-password-confirm" type={type} value={confirm} onChange={(e) => setConfirm(e.target.value)}
            autoComplete="new-password" data-testid="first-password-confirm-input" />
        </div>
        <button type="button" onClick={() => setVisible(!visible)} className="flex items-center gap-2 text-sm text-[#3D5A80] hover:underline"
          data-testid="first-password-toggle-visibility">
          {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          {visible ? 'Hide passwords' : 'Show passwords'}
        </button>
        {error && <p role="alert" className="text-sm text-red-600" data-testid="first-password-error">{error}</p>}
        <Button type="submit" disabled={saving} className="w-full bg-[#1D3557] hover:bg-[#2D4A70] text-white" data-testid="first-password-submit-btn">
          {saving ? 'Saving...' : 'Save and continue'}
        </Button>
        <button type="button" onClick={onLogout} className="w-full text-sm text-[#3D5A80] hover:underline" data-testid="first-password-logout-btn">
          Log out
        </button>
      </form>
    </div>
  );
}
