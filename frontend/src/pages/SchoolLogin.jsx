import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { toast } from 'sonner';
import { School, Eye, EyeOff } from 'lucide-react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SiteHeader } from '@/components/SiteHeader';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

export default function SchoolLogin() {
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!username.trim() || !password.trim()) {
      toast.error('Please enter both username and password');
      return;
    }
    
    setIsLoading(true);
    
    try {
      const response = await axios.post(
        `${BACKEND_URL}/api/auth/school-login`,
        { username, password },
        { withCredentials: true }
      );

      const { session_token, school } = response.data;
      if (session_token) {
        localStorage.setItem('session_token', session_token);
        axios.defaults.headers.common['Authorization'] = `Bearer ${session_token}`;
      }

      toast.success('Login successful!');
      navigate('/school-dashboard', { state: { school } });
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Invalid credentials');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#1D3557] via-[#2A4A6B] to-[#3D5A80]">
      <SiteHeader />
      <div className="relative flex items-center justify-center p-4 min-h-[calc(100vh-64px)]">
      {/* Background Decorations */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-20 left-20 w-64 h-64 bg-[#FFD23F]/10 rounded-full blur-3xl"></div>
        <div className="absolute bottom-20 right-20 w-80 h-80 bg-[#06D6A0]/10 rounded-full blur-3xl"></div>
      </div>
      
      <div className="w-full max-w-md relative z-10">
        {/* Login Card */}
        <div className="bg-white rounded-2xl shadow-2xl p-8">
          {/* Header */}
          <div className="text-center mb-8">
            <div className="w-20 h-20 mx-auto mb-4 bg-gradient-to-br from-[#1D3557] to-[#3D5A80] rounded-2xl flex items-center justify-center shadow-lg">
              <School className="w-10 h-10 text-white" />
            </div>
            <h1 className="text-2xl font-bold text-[#1D3557]" style={{ fontFamily: 'Fredoka' }}>
              School Portal
            </h1>
            <p className="text-gray-500 mt-2">
              Access your school dashboard
            </p>
          </div>
          
          {/* Login Form */}
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Username
              </label>
              <Input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter your school username"
                className="h-12 border-2 border-gray-200 focus:border-[#1D3557] rounded-xl"
                data-testid="school-username-input"
              />
            </div>
            
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Password
              </label>
              <div className="relative">
                <Input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="h-12 border-2 border-gray-200 focus:border-[#1D3557] rounded-xl pr-12"
                  data-testid="school-password-input"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>
            
            <Button
              type="submit"
              disabled={isLoading}
              className="w-full h-12 bg-[#1D3557] hover:bg-[#2A4A6B] text-white font-semibold rounded-xl shadow-md transition-all"
              data-testid="school-login-submit-btn"
            >
              {isLoading ? (
                <div className="flex items-center gap-2">
                  <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                  <span>Signing in...</span>
                </div>
              ) : (
                'Sign In'
              )}
            </Button>
          </form>
          
          {/* Footer */}
          <div className="mt-6 pt-6 border-t border-gray-100 text-center">
            <p className="text-sm text-gray-500">
              Contact your administrator if you need access credentials
            </p>
          </div>
        </div>
        
        {/* CoinQuest Branding */}
        <div className="text-center mt-6">
          <p className="text-white/60 text-sm">
            Powered by <span className="font-semibold text-[#FFD23F]">CoinQuest</span>
          </p>
        </div>
      </div>
      </div>
    </div>
  );
}
