import { useState, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import API from '../api';
import { toast, Toaster } from 'react-hot-toast';

export default function Login() {
  const { login } = useAuth();
  const [isLogin, setIsLogin] = useState(true);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({ companyName: '', email: '', password: '' });

  // High-Performance Cursor Tracking logic
  const handleMouseMove = (e) => {
    const { currentTarget, clientX, clientY } = e;
    const { left, top } = currentTarget.getBoundingClientRect();
    currentTarget.style.setProperty('--mouse-x', `${clientX - left}px`);
    currentTarget.style.setProperty('--mouse-y', `${clientY - top}px`);
  };

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (isLogin) {
        const res = await API.post('/auth/login', { email: form.email, password: form.password });
        toast.success(`Welcome back, ${res.data.user.username}`);
        login(res.data.user, res.data.token);
      } else {
        if (!form.companyName.trim()) {
          toast.error('Company Name is required');
          setLoading(false);
          return;
        }
        
        // Auto-generating username from Company Name
        const payload = {
          company_name: form.companyName.trim(),
          username: `${form.companyName.trim()} Admin`,
          email: form.email,
          password: form.password,
          role: 'super_admin'
        };
        
        const res = await API.post('/auth/register', payload);
        toast.success('Workspace created successfully!');
        login(res.data.user, res.data.token);
      }
    } catch (err) {
      toast.error(err.response?.data?.error || 'Authentication failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#0a0d14] flex items-center justify-center p-4 relative overflow-hidden">
      <Toaster />
      
      {/* Background Ambient Glow */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-indigo-600/10 rounded-full blur-[120px] pointer-events-none" />

      <div className="w-full max-w-md relative z-10 animate-fade-in">
        
        {/* Header */}
        <div className="text-center mb-10">
          <div className="w-16 h-16 bg-gradient-to-tr from-indigo-500 to-purple-600 rounded-2xl mx-auto flex items-center justify-center shadow-[0_0_30px_rgba(99,102,241,0.4)] mb-6">
            <svg className="w-8 h-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
          </div>
          <h1 className="text-3xl font-bold text-white tracking-tight mb-2">
            {isLogin ? 'Welcome Back' : 'Launch Workspace'}
          </h1>
          <p className="text-gray-400 font-medium">
            {isLogin ? 'Sign in to your dashboard.' : 'Create a new company in seconds.'}
          </p>
        </div>

        {/* 
          Premium Glassmorphism Card with Cursor Tracking 
          The background radial gradient follows the user's mouse mathematically 
        */}
        <div 
          onMouseMove={handleMouseMove}
          className="relative backdrop-blur-xl bg-[#0f121b]/80 border border-white/[0.05] rounded-3xl p-8 shadow-2xl overflow-hidden group"
        >
          {/* Dynamic Glow Effect */}
          <div 
            className="pointer-events-none absolute -inset-px rounded-3xl opacity-0 transition duration-300 group-hover:opacity-100"
            style={{
              background: 'radial-gradient(600px circle at var(--mouse-x) var(--mouse-y), rgba(99,102,241,0.15), transparent 40%)'
            }}
          />

          <div className="relative z-10">
            {/* View Toggle */}
            <div className="flex bg-white/[0.02] p-1 rounded-xl mb-8 border border-white/[0.05]">
              <button
                type="button"
                onClick={() => { setIsLogin(true); setForm({ companyName: '', email: '', password: '' }); }}
                className={`flex-1 py-2.5 text-sm font-bold rounded-lg transition-all ${isLogin ? 'bg-indigo-500/20 text-indigo-400 shadow-sm' : 'text-gray-500 hover:text-gray-300'}`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => { setIsLogin(false); setForm({ companyName: '', email: '', password: '' }); }}
                className={`flex-1 py-2.5 text-sm font-bold rounded-lg transition-all ${!isLogin ? 'bg-indigo-500/20 text-indigo-400 shadow-sm' : 'text-gray-500 hover:text-gray-300'}`}
              >
                New Company
              </button>
            </div>

            <form onSubmit={submit} className="space-y-5">
              {!isLogin && (
                <div className="space-y-1.5 animate-slide-up">
                  <label className="text-xs font-bold text-gray-400 uppercase tracking-wider ml-1">Company Name</label>
                  <input
                    required autoFocus placeholder="Acme Corp" value={form.companyName}
                    onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                    className="w-full px-5 py-3.5 bg-black/40 border border-white/[0.1] text-white rounded-xl focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none transition-all placeholder-gray-600 font-medium"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-400 uppercase tracking-wider ml-1">Work Email</label>
                <input
                  required type="email" placeholder="you@company.com" value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full px-5 py-3.5 bg-black/40 border border-white/[0.1] text-white rounded-xl focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none transition-all placeholder-gray-600 font-medium"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-400 uppercase tracking-wider ml-1">Password</label>
                <input
                  required type="password" placeholder="••••••••" value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full px-5 py-3.5 bg-black/40 border border-white/[0.1] text-white rounded-xl focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none transition-all placeholder-gray-600 font-medium"
                />
              </div>

              <button
                type="submit" disabled={loading}
                className="w-full mt-4 bg-gradient-to-r from-indigo-500 to-purple-500 hover:from-indigo-400 hover:to-purple-400 text-white px-8 py-4 rounded-xl font-bold tracking-wide shadow-[0_0_20px_rgba(99,102,241,0.3)] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? 'Processing...' : isLogin ? 'Sign In to Dashboard' : 'Create Company Workspace'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}