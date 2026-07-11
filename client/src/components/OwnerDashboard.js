import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';

export default function OwnerDashboard() {
  const { user, logout } = useAuth();
  const [activeTab, setActiveTab] = useState('users'); 
  
  // Advanced Mouse Tracking for the Dashboard
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const handleMouseMove = (e) => {
      requestAnimationFrame(() => {
        setMousePos({ x: e.clientX, y: e.clientY });
      });
    };
    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, []);

  return (
    <div className="flex h-screen bg-[#030712] overflow-hidden font-sans text-gray-200 selection:bg-indigo-500/30 relative">
      
      {/* 1. INTERACTIVE MOUSE GLOW */}
      <div 
        className="pointer-events-none fixed inset-0 z-0 transition-opacity duration-300"
        style={{
          background: `
            radial-gradient(600px circle at ${mousePos.x}px ${mousePos.y}px, rgba(99, 102, 241, 0.08), transparent 40%),
            radial-gradient(400px circle at ${mousePos.x}px ${mousePos.y}px, rgba(168, 85, 247, 0.08), transparent 40%)
          `
        }}
      />

      {/* 2. AMBIENT BACKGROUND BLOBS */}
      <div className="absolute top-[-10%] right-[-5%] w-[40%] h-[40%] rounded-full bg-indigo-600/10 blur-[120px] pointer-events-none" />
      <div className="absolute bottom-[-10%] left-[-5%] w-[40%] h-[40%] rounded-full bg-purple-600/10 blur-[120px] pointer-events-none" />

      {/* 3. GLASS SIDEBAR */}
      <aside className="w-64 backdrop-blur-2xl bg-white/[0.01] border-r border-white/[0.05] flex flex-col z-10 shadow-[4px_0_24px_rgba(0,0,0,0.5)]">
        <div className="h-20 flex items-center px-8 border-b border-white/[0.05]">
          <div className="w-8 h-8 bg-gradient-to-tr from-indigo-500 to-purple-500 rounded-lg flex items-center justify-center mr-3 shadow-[0_0_15px_rgba(99,102,241,0.4)]">
            <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
          </div>
          <span className="text-xl font-bold text-white tracking-tight">Owner Panel</span>
        </div>
        
        <nav className="flex-1 px-4 py-6 space-y-2 overflow-y-auto">
          <button 
            onClick={() => setActiveTab('users')}
            className={`w-full flex items-center px-4 py-3 rounded-xl transition-all duration-300 font-medium text-sm ${activeTab === 'users' ? 'bg-white/10 text-white shadow-lg border border-white/10' : 'text-gray-400 hover:text-gray-200 hover:bg-white/[0.03]'}`}
          >
            <svg className="w-5 h-5 mr-3 opacity-70" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" /></svg>
            User Management
          </button>
          
          <button 
            onClick={() => setActiveTab('reports')}
            className={`w-full flex items-center px-4 py-3 rounded-xl transition-all duration-300 font-medium text-sm ${activeTab === 'reports' ? 'bg-white/10 text-white shadow-lg border border-white/10' : 'text-gray-400 hover:text-gray-200 hover:bg-white/[0.03]'}`}
          >
            <svg className="w-5 h-5 mr-3 opacity-70" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg>
            Staff Reports
          </button>
        </nav>

        <div className="p-4 border-t border-white/[0.05]">
          <div className="flex items-center p-3 mb-4 rounded-xl bg-white/[0.02] border border-white/[0.05]">
            <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-indigo-500 to-purple-500 flex items-center justify-center text-white font-bold text-lg shadow-inner">
              {user?.username?.charAt(0).toUpperCase() || 'O'}
            </div>
            <div className="ml-3 overflow-hidden">
              <p className="text-sm font-bold text-white truncate">{user?.username || 'Owner'}</p>
              <p className="text-xs text-indigo-400 uppercase tracking-wider">{user?.role || 'Role'}</p>
            </div>
          </div>
          <button onClick={logout} className="w-full flex items-center justify-center px-4 py-2.5 text-sm font-bold text-red-400 bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 hover:border-red-500/40 rounded-xl transition-all">
            <svg className="w-4 h-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" /></svg>
            Logout
          </button>
        </div>
      </aside>

      {/* 4. MAIN CONTENT AREA */}
      <main className="flex-1 overflow-y-auto relative z-10">
        <header className="h-20 backdrop-blur-md bg-white/[0.02] border-b border-white/[0.05] flex items-center px-8 justify-between sticky top-0 z-20">
          <h2 className="text-2xl font-bold text-white tracking-tight">
            {activeTab === 'users' ? 'User Management' : 'Staff Reports'}
          </h2>
          {activeTab === 'users' && (
            <button className="bg-gradient-to-r from-indigo-500 to-purple-500 hover:from-indigo-400 hover:to-purple-400 text-white px-5 py-2.5 rounded-xl font-bold text-sm shadow-[0_0_15px_rgba(99,102,241,0.4)] hover:shadow-[0_0_25px_rgba(168,85,247,0.6)] transition-all flex items-center border border-white/10">
              <svg className="w-5 h-5 mr-1.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 6v6m0 0v6m0-6h6m-6 0H6" /></svg>
              Add New User
            </button>
          )}
        </header>

        <div className="p-8 max-w-7xl mx-auto">
          {activeTab === 'users' ? (
            /* USER MANAGEMENT VIEW */
            <div className="backdrop-blur-xl bg-white/[0.02] border border-white/[0.05] rounded-3xl overflow-hidden shadow-[0_0_40px_rgba(0,0,0,0.3)]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-white/[0.02] border-b border-white/[0.05]">
                    <th className="px-6 py-5 text-xs font-bold text-gray-400 uppercase tracking-widest">Employee</th>
                    <th className="px-6 py-5 text-xs font-bold text-gray-400 uppercase tracking-widest">Role</th>
                    <th className="px-6 py-5 text-xs font-bold text-gray-400 uppercase tracking-widest">Department</th>
                    <th className="px-6 py-5 text-xs font-bold text-gray-400 uppercase tracking-widest">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  <tr className="hover:bg-white/[0.02] transition-colors group">
                    <td className="px-6 py-5">
                      <div className="flex items-center">
                        <div className="h-10 w-10 rounded-full bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center font-bold text-indigo-300">S</div>
                        <div className="ml-4">
                          <div className="text-sm font-bold text-gray-200 group-hover:text-white transition-colors">Sarah Jenkins</div>
                          <div className="text-xs text-gray-500">sarah@company.com</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-5">
                      <span className="px-3 py-1 inline-flex text-xs font-bold rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20">Head</span>
                    </td>
                    <td className="px-6 py-5 text-sm font-medium text-gray-300">Engineering</td>
                    <td className="px-6 py-5 text-sm font-medium">
                      <button className="text-indigo-400 hover:text-indigo-300 mr-4 font-bold transition-colors">Edit</button>
                      <button className="text-red-400 hover:text-red-300 font-bold transition-colors">Remove</button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : (
            /* STAFF REPORTS VIEW */
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="backdrop-blur-xl bg-white/[0.02] p-6 rounded-3xl border border-white/[0.05] shadow-[0_0_30px_rgba(0,0,0,0.2)]">
                  <h3 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-2">Total Active Staff</h3>
                  <p className="text-4xl font-extrabold text-white">24</p>
                </div>
                <div className="backdrop-blur-xl bg-white/[0.02] p-6 rounded-3xl border border-white/[0.05] shadow-[0_0_30px_rgba(0,0,0,0.2)]">
                  <h3 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-2">Tasks Completed</h3>
                  <p className="text-4xl font-extrabold text-emerald-400 drop-shadow-[0_0_10px_rgba(52,211,153,0.3)]">142</p>
                </div>
                <div className="backdrop-blur-xl bg-white/[0.02] p-6 rounded-3xl border border-white/[0.05] shadow-[0_0_30px_rgba(0,0,0,0.2)]">
                  <h3 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-2">Overdue Tasks</h3>
                  <p className="text-4xl font-extrabold text-rose-400 drop-shadow-[0_0_10px_rgba(251,113,133,0.3)]">3</p>
                </div>
              </div>
              
              <div className="backdrop-blur-xl bg-white/[0.02] border border-white/[0.05] p-8 rounded-3xl flex flex-col items-center justify-center h-64 shadow-[0_0_30px_rgba(0,0,0,0.2)]">
                <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center mb-4 border border-white/10">
                  <svg className="w-8 h-8 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                </div>
                <h3 className="text-lg font-bold text-white tracking-wide">Detailed analytics coming soon</h3>
                <p className="text-gray-500 text-sm mt-1 font-medium">Connect backend metrics to generate full staff performance graphs.</p>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}