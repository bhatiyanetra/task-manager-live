import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import API from '../api';
import { toast, Toaster } from 'react-hot-toast';

export default function Login() {
  const { login, user } = useAuth();
  const navigate = useNavigate();

  const [isLogin, setIsLogin] = useState(true);
  const [loading, setLoading] = useState(false);
  const [shake, setShake] = useState(false);
  const [form, setForm] = useState({ companyName: '', email: '', password: '' });

  const cardRef = useRef(null);
  const rafRef = useRef(null);

  // Cursor glow
  const handleMouseMove = (e) => {
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      if (!cardRef.current) return;
      const rect = cardRef.current.getBoundingClientRect();
      cardRef.current.style.setProperty('--mouse-x', `${e.clientX - rect.left}px`);
      cardRef.current.style.setProperty('--mouse-y', `${e.clientY - rect.top}px`);
      rafRef.current = null;
    });
  };

  const triggerError = () => {
    setShake(true);
    setTimeout(() => setShake(false), 400);
  };

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (isLogin) {
        const res = await API.post('/auth/login', { email: form.email, password: form.password });
        toast.success('Welcome back!');
        login(res.data.user, res.data.token);
      } else {
        if (!form.companyName.trim()) {
          toast.error('Company Name is required');
          triggerError();
          setLoading(false);
          return;
        }
        const res = await API.post('/auth/register-owner', {
          company_name: form.companyName.trim(),
          email: form.email,
          password: form.password,
          role: 'super_admin'
        });
        toast.success('Workspace created!');
        login(res.data.user, res.data.token);
      }
      // Redirect happens reactively in the effect below once `user` updates —
      // handles this fresh login AND a returning user who lands on /login directly.
    } catch (err) {
      triggerError();
      toast.error(err.response?.data?.error || 'Authentication failed.');
      setLoading(false);
    }
  };

  // Redirect away from /login whenever we have an authenticated user —
  // whether that's from just submitting the form above, or from a restored
  // session on a user who navigated to /login directly.
  useEffect(() => {
    if (!user) return;
    const isPrivileged = user.role === 'super_admin' || user.role === 'admin';
    navigate(isPrivileged ? '/admin' : '/staff', { replace: true });
  }, [user, navigate]);

  if (user) return null;

  return (
    <div className="min-h-screen w-full flex items-center justify-center p-6 relative overflow-hidden bg-[#0a0d14]" onMouseMove={handleMouseMove}>
      <Toaster toastOptions={{ style: { background: '#0f121b', color: '#fff', border: '1px solid rgba(255,255,255,0.05)' } }} />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-indigo-600/10 rounded-full blur-[120px] pointer-events-none" />
      <div className="w-full max-w-md relative z-10">
        <div className="text-center mb-10">
          <div className="w-16 h-16 bg-gradient-to-tr from-indigo-500 to-purple-500 rounded-2xl mx-auto flex items-center justify-center shadow-[0_0_30px_rgba(99,102,241,0.2)] mb-6">
            <svg className="w-8 h-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
          </div>
          <h1 className="text-3xl font-bold tracking-tight">TaskFlow</h1>
          <p className="text-sm font-medium text-gray-400 mt-2">{isLogin ? 'Sign in to your dashboard.' : 'Create a new company in seconds.'}</p>
        </div>
        <div ref={cardRef} className={`cursor-glow glass rounded-3xl p-8 shadow-2xl ${shake ? 'animate-shake' : ''}`}>
          <div className="relative z-10">
            <div className="flex bg-black/20 p-1 rounded-xl mb-8 border border-white/[0.05]">
              <button type="button" onClick={() => { setIsLogin(true); setForm({ companyName: '', email: '', password: '' }); }} className={`flex-1 py-2.5 text-sm font-bold rounded-lg transition-all ${isLogin ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/30' : 'text-gray-500 hover:text-gray-300'}`}>Sign In</button>
              <button type="button" onClick={() => { setIsLogin(false); setForm({ companyName: '', email: '', password: '' }); }} className={`flex-1 py-2.5 text-sm font-bold rounded-lg transition-all ${!isLogin ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/30' : 'text-gray-500 hover:text-gray-300'}`}>New Company</button>
            </div>
            <form onSubmit={submit} className="space-y-5">
              {!isLogin && (
                <div className="space-y-1.5 animate-slide-up">
                  <label className="text-xs font-bold uppercase tracking-wider text-gray-500 ml-1">Company Name</label>
                  <input required disabled={loading} autoFocus value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} className="w-full glass-input" />
                </div>
              )}
              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-gray-500 ml-1">Work Email</label>
                <input required disabled={loading} type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full glass-input" />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-gray-500 ml-1">Password</label>
                <input required disabled={loading} type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="w-full glass-input" />
              </div>
              <button type="submit" disabled={loading} className="w-full h-12 bg-gradient-to-r from-indigo-500 to-purple-500 hover:from-indigo-400 hover:to-purple-400 text-white rounded-xl font-bold tracking-wide shadow-[0_0_20px_rgba(99,102,241,0.3)] transition-all disabled:opacity-50 flex justify-center items-center">
                {loading ? <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path></svg> : (isLogin ? 'Sign In' : 'Create Workspace')}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}