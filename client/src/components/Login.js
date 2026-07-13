import { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import API from '../api';
import { toast, Toaster } from 'react-hot-toast';

export default function Login() {
  const { login } = useAuth();
  
  // Toggle between 'login' and 'register'
  const [isLoginView, setIsLoginView] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  
  // The Exact Fields You Requested
  const [formData, setFormData] = useState({
    companyName: '',
    email: '',
    password: ''
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    
    try {
      if (isLoginView) {
        // --- SIGN IN FLOW ---
        const res = await API.post('/auth/login', { 
          email: formData.email, 
          password: formData.password 
        });
        toast.success('Welcome back!');
        login(res.data.user, res.data.token);
        
      } else {
        // --- NEW COMPANY FLOW ---
        if (!formData.companyName) {
          toast.error('Company Name is required');
          setIsLoading(false);
          return;
        }
        
        // We auto-generate the username so the user doesn't have to type it.
        const payload = {
          company_name: formData.companyName,
          username: `${formData.companyName} Admin`, 
          email: formData.email,
          password: formData.password,
          role: 'super_admin'
        };
        
        const res = await API.post('/auth/register', payload);
        toast.success('Company created! Welcome to your dashboard.');
        login(res.data.user, res.data.token);
      }
    } catch (err) {
      toast.error(err.response?.data?.error || 'Authentication failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#0a0d14] flex items-center justify-center p-4 relative overflow-hidden">
      <Toaster />
      
      {/* Background Ambient Glow */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-indigo-600/20 rounded-full blur-[120px] pointer-events-none"></div>

      <div className="w-full max-w-md relative z-10 animate-fade-in">
        
        {/* Logo/Header */}
        <div className="text-center mb-10">
          <div className="w-16 h-16 bg-gradient-to-tr from-indigo-500 to-purple-600 rounded-2xl mx-auto flex items-center justify-center shadow-[0_0_30px_rgba(99,102,241,0.4)] mb-6">
            <svg className="w-8 h-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
          </div>
          <h1 className="text-3xl font-bold text-white tracking-tight mb-2">
            {isLoginView ? 'Welcome Back' : 'Launch Your Workspace'}
          </h1>
          <p className="text-gray-400 font-medium">
            {isLoginView ? 'Sign in to access your dashboard.' : 'Create a new company in seconds.'}
          </p>
        </div>

        {/* Glassmorphism Form Card */}
        <div className="backdrop-blur-xl bg-white/[0.02] border border-white/[0.05] rounded-3xl p-8 shadow-[0_0_50px_rgba(0,0,0,0.5)]">
          
          {/* View Toggle */}
          <div className="flex bg-white/[0.02] p-1 rounded-xl mb-8 border border-white/[0.05]">
            <button 
              type="button"
              onClick={() => { setIsLoginView(true); setFormData({ companyName: '', email: '', password: '' }); }}
              className={`flex-1 py-2.5 text-sm font-bold rounded-lg transition-all ${isLoginView ? 'bg-indigo-500/20 text-indigo-400 shadow-sm' : 'text-gray-500 hover:text-gray-300'}`}
            >
              Sign In
            </button>
            <button 
              type="button"
              onClick={() => { setIsLoginView(false); setFormData({ companyName: '', email: '', password: '' }); }}
              className={`flex-1 py-2.5 text-sm font-bold rounded-lg transition-all ${!isLoginView ? 'bg-indigo-500/20 text-indigo-400 shadow-sm' : 'text-gray-500 hover:text-gray-300'}`}
            >
              New Company
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            
            {/* ONLY show Company Name if registering */}
            {!isLoginView && (
              <div className="space-y-1.5 animate-slide-up">
                <label className="text-xs font-bold text-gray-400 uppercase tracking-wider ml-1">Company Name</label>
                <input 
                  required 
                  autoFocus
                  placeholder="Acme Corp" 
                  value={formData.companyName} 
                  onChange={(e) => setFormData({...formData, companyName: e.target.value})}
                  className="w-full px-5 py-3.5 bg-[#0f121b] border border-white/[0.1] text-white rounded-xl focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none transition-all placeholder-gray-600 font-medium" 
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-400 uppercase tracking-wider ml-1">Work Email</label>
              <input 
                required 
                type="email" 
                placeholder="you@company.com" 
                value={formData.email} 
                onChange={(e) => setFormData({...formData, email: e.target.value})}
                className="w-full px-5 py-3.5 bg-[#0f121b] border border-white/[0.1] text-white rounded-xl focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none transition-all placeholder-gray-600 font-medium" 
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-400 uppercase tracking-wider ml-1">Password</label>
              <input 
                required 
                type="password" 
                placeholder="••••••••" 
                value={formData.password} 
                onChange={(e) => setFormData({...formData, password: e.target.value})}
                className="w-full px-5 py-3.5 bg-[#0f121b] border border-white/[0.1] text-white rounded-xl focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none transition-all placeholder-gray-600 font-medium" 
              />
            </div>

            <button 
              type="submit" 
              disabled={isLoading}
              className="w-full mt-4 bg-gradient-to-r from-indigo-500 to-purple-500 hover:from-indigo-400 hover:to-purple-400 text-white px-8 py-4 rounded-xl font-bold tracking-wide shadow-[0_0_20px_rgba(99,102,241,0.4)] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? 'Processing...' : isLoginView ? 'Sign In to Dashboard' : 'Create Company Workspace'}
            </button>
          </form>

        </div>
      </div>
    </div>
  );
}