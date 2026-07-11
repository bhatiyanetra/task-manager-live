import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

export default function Login() {
  const [rememberMe, setRememberMe] = useState(false);
  const [isRegisteringCompany, setIsRegisteringCompany] = useState(false);
  const [companyName, setCompanyName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  
  // Advanced Mouse Tracking
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const { login, user } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    const handleMouseMove = (e) => {
      // Smooth out the coordinate updates
      requestAnimationFrame(() => {
        setMousePos({ x: e.clientX, y: e.clientY });
      });
    };
    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setIsLoggingIn(true);
    
    try {
      if (isRegisteringCompany) {
        const res = await fetch('https://task-manager-live-myx3.onrender.com/api/auth/register-owner', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ companyName, username, email, password })
        });
        
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to register company.');
        
        await login(email, password, rememberMe);
      } else {
        await login(email, password, rememberMe);
      }
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Action failed. Check your credentials.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  if (user) {
    if (user.role === 'admin' || user.role === 'owner') navigate('/admin');
    else navigate('/staff');
    return null;
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#030712] overflow-hidden relative selection:bg-indigo-500/30">
      
      {/* 1. INTERACTIVE MOUSE GLOW (The Wow Factor) */}
      <div 
        className="pointer-events-none fixed inset-0 z-0 transition-opacity duration-300"
        style={{
          background: `
            radial-gradient(600px circle at ${mousePos.x}px ${mousePos.y}px, rgba(99, 102, 241, 0.15), transparent 40%),
            radial-gradient(400px circle at ${mousePos.x}px ${mousePos.y}px, rgba(168, 85, 247, 0.15), transparent 40%)
          `
        }}
      />

      {/* 2. AMBIENT BACKGROUND BLOBS */}
      <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] rounded-full bg-indigo-600/20 blur-[120px] pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] rounded-full bg-purple-600/20 blur-[120px] pointer-events-none" />

      {/* 3. PREMIUM GLASSMORPHISM CARD */}
      <div className="relative z-10 w-full max-w-[440px] mx-4 p-8 sm:p-10 backdrop-blur-2xl bg-white/[0.02] border border-white/[0.05] shadow-[0_0_80px_rgba(0,0,0,0.8)] rounded-3xl">
        
        {/* Brand Header */}
        <div className="text-center mb-10">
          <div className="mx-auto w-14 h-14 bg-gradient-to-tr from-indigo-500 to-purple-500 rounded-2xl flex items-center justify-center mb-6 shadow-[0_0_30px_rgba(99,102,241,0.4)]">
            <svg className="w-7 h-7 text-white drop-shadow-md" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
          </div>
          <h1 className="text-3xl font-bold text-white tracking-tight mb-2">
            {isRegisteringCompany ? 'Setup Workspace' : 'Welcome back'}
          </h1>
          <p className="text-gray-400 text-sm font-medium">
            {isRegisteringCompany ? 'Create your company account to begin.' : 'Enter your credentials to access your portal.'}
          </p>
        </div>

        {/* Sleek Toggle Tabs */}
        <div className="flex p-1 bg-white/[0.03] border border-white/[0.05] rounded-xl mb-8 relative">
          <button
            type="button"
            onClick={() => { setIsRegisteringCompany(false); setError(''); }}
            className={`flex-1 py-2.5 text-sm font-semibold rounded-lg transition-all duration-300 z-10 ${!isRegisteringCompany ? 'text-white bg-white/10 shadow-lg' : 'text-gray-500 hover:text-gray-300'}`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => { setIsRegisteringCompany(true); setError(''); }}
            className={`flex-1 py-2.5 text-sm font-semibold rounded-lg transition-all duration-300 z-10 ${isRegisteringCompany ? 'text-white bg-white/10 shadow-lg' : 'text-gray-500 hover:text-gray-300'}`}
          >
            New Company
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-5">
          {error && (
            <div className="p-4 bg-red-500/10 border border-red-500/20 text-red-400 text-sm font-medium rounded-xl flex items-start gap-3">
              <svg className="w-5 h-5 shrink-0 mt-0.5" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" /></svg>
              {error}
            </div>
          )}

          {isRegisteringCompany && (
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-400 uppercase tracking-wider ml-1">Company</label>
                <input type="text" value={companyName} onChange={(e) => setCompanyName(e.target.value)} required 
                  className="w-full px-4 py-3 bg-white/[0.03] border border-white/[0.1] text-white rounded-xl focus:bg-white/[0.05] focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none transition-all placeholder-gray-600" 
                  placeholder="Acme Corp" 
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-400 uppercase tracking-wider ml-1">Username</label>
                <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} required 
                  className="w-full px-4 py-3 bg-white/[0.03] border border-white/[0.1] text-white rounded-xl focus:bg-white/[0.05] focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none transition-all placeholder-gray-600" 
                  placeholder="Boss123" 
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-gray-400 uppercase tracking-wider ml-1">Email</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required 
              className="w-full px-4 py-3 bg-white/[0.03] border border-white/[0.1] text-white rounded-xl focus:bg-white/[0.05] focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none transition-all placeholder-gray-600" 
              placeholder="you@company.com" 
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-gray-400 uppercase tracking-wider ml-1">Password</label>
            <div className="relative">
              <input type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} required 
                className="w-full px-4 py-3 bg-white/[0.03] border border-white/[0.1] text-white rounded-xl focus:bg-white/[0.05] focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none transition-all placeholder-gray-600 pr-12" 
                placeholder="••••••••" 
              />
              <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-500 hover:text-indigo-400 transition-colors">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">{showPassword ? <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /> : <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.29 3.29m0 0a10.05 10.05 0 015.422-1.282c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0l-3.29-3.29" />}</svg>
              </button>
            </div>
          </div>

          <div className="flex items-center pt-2 pb-2">
            <input id="rememberMe" type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} 
              className="w-4 h-4 rounded border-gray-600 bg-white/5 text-indigo-500 focus:ring-indigo-500 focus:ring-offset-gray-900 cursor-pointer" 
            />
            <label htmlFor="rememberMe" className="ml-2.5 text-sm font-medium text-gray-400 cursor-pointer select-none hover:text-gray-200 transition-colors">
              Remember me
            </label>
          </div>

          <button type="submit" disabled={isLoggingIn} 
            className="w-full bg-gradient-to-r from-indigo-500 via-purple-500 to-indigo-500 bg-[length:200%_auto] hover:bg-right text-white py-3.5 rounded-xl font-bold tracking-wide transition-all duration-500 shadow-[0_0_20px_rgba(99,102,241,0.3)] hover:shadow-[0_0_30px_rgba(168,85,247,0.5)] disabled:opacity-50 disabled:cursor-not-allowed flex justify-center items-center"
          >
            {isLoggingIn ? (
              <svg className="animate-spin h-5 w-5 text-white" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>
            ) : (isRegisteringCompany ? 'Create Workspace' : 'Sign In')}
          </button>
        </form>
      </div>
    </div>
  );
}