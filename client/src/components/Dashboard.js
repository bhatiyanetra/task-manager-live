import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { toast, Toaster } from 'react-hot-toast'; 

import AdminUserManagement from './AdminUserManagement';
import AdminTeamManagement from './AdminTeamManagement';
import AdminReport from './AdminReport'; // RESTORED YOUR REPORT FILE
import Tasks from './Tasks';
import Chat from './Chat';
import socket, { connectSocket, disconnectSocket } from '../socket';
import API from '../api';

const AVATAR_SEEDS = {
  Professional: ['Felix', 'Luna', 'Oliver', 'Sophie', 'Jack', 'Chloe', 'Leo', 'Mia', 'Max', 'Ava'].map(s => `https://api.dicebear.com/9.x/avataaars/svg?seed=${s}&backgroundColor=c0aede,d1d4f9,ffdfbf,ffd5dc`),
  Funny: ['Joker', 'Goofy', 'Silly', 'Wacky', 'Zany', 'Bonkers', 'Dizzy', 'Giggles', 'Chuckles', 'Snorts'].map(s => `https://api.dicebear.com/9.x/fun-emoji/svg?seed=${s}&backgroundColor=b6e3f4,c0aede,d1d4f9,ffd5dc`),
  Random: ['Hero', 'Bandit', 'Mage', 'Knight', 'Rogue', 'Ninja', 'Pirate', 'King', 'Queen', 'Jester'].map(s => `https://api.dicebear.com/9.x/micah/svg?seed=${s}&backgroundColor=ffdfbf,ffd5dc,d1d4f9,c0aede`)
};

export default function Dashboard() {
  const { user, permissions, logout } = useAuth();
  const { dark, toggle: toggleTheme } = useTheme();
  
  const [activeTab, setActiveTab] = useState('');
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [profileForm, setProfileForm] = useState({ username: user?.username || '', password: '', profile_picture: user?.profile_picture || '', mood: user?.mood || '' });

  const [conversations, setConversations] = useState([]);
  const [contacts, setContacts]           = useState([]);
  const [unreadCounts, setUnreadCounts]   = useState({}); 
  const globalProcessedIdsRef = useRef(new Set());
  const processedIdsRef       = useRef(new Set());
  const activeConvRef         = useRef(null);

  const [taskRefreshKey, setTaskRefreshKey] = useState(0);
  const [teamRefreshKey, setTeamRefreshKey] = useState(0);
  const [taskStats, setTaskStats] = useState({ total: 0, todo: 0, inProgress: 0, overdue: 0 });

  const [alarmMuted, setAlarmMuted] = useState(() => localStorage.getItem('alarmMuted') === 'true');
  const alarmMutedRef = useRef(alarmMuted);

  const toggleMute = () => {
    const newMuted = !alarmMuted;
    setAlarmMuted(newMuted);
    alarmMutedRef.current = newMuted;
    localStorage.setItem('alarmMuted', newMuted);
  };

  const lastNotificationTime = useRef({});

  // EXACT ROLE LOGIC
  const isSuperAdmin = user?.role === 'super_admin';
  const isAdmin = user?.role === 'admin';
  
  const canTasks = isAdmin || permissions?.can_tasks;
  const canTeams = isAdmin || permissions?.can_teams;
  const canReport = isAdmin || permissions?.can_report || permissions?.can_view_staff_tasks;
  const canCreateStaff = isAdmin || permissions?.can_create_staff;

  // STRICT TAB ASSIGNMENT
  const tabs = [];
  if (isSuperAdmin) {
    tabs.push({ key: 'users', label: 'User Management' });
    tabs.push({ key: 'report', label: 'Reports' });
  } else {
    tabs.push({ key: 'chat', label: 'Chat' });
    if (canTasks) tabs.push({ key: 'tasks', label: 'Tasks' });
    if (canTeams) tabs.push({ key: 'teams', label: 'Teams' });
    if (canReport) tabs.push({ key: 'report', label: 'Reports' });
    if (canCreateStaff) tabs.push({ key: 'users', label: 'User Management' });
  }

  // Default active tab based on role
  useEffect(() => {
    if (isSuperAdmin) setActiveTab('users');
    else if (!activeTab) setActiveTab('chat');
  }, [user, isSuperAdmin, activeTab]);

  const fetchConversations = () => {
    API.get('/chat/conversations').then(r => {
      const convs = Array.isArray(r.data) ? r.data : [];
      setConversations(convs);
      const unreadMap = {};
      convs.forEach(c => {
        if (c.unread_count > 0) unreadMap[c.id] = parseInt(c.unread_count);
      });
      setUnreadCounts(prev => ({ ...prev, ...unreadMap }));
    }).catch(() => {});
  };

  const fetchTaskStats = () => {
    API.get('/tasks').then(r => {
      const all = Array.isArray(r.data) ? r.data : [];
      const now = new Date();
      setTaskStats({
        total: all.length,
        todo: all.filter(t => t.status === 'todo').length,
        inProgress: all.filter(t => t.status === 'in_progress').length,
        overdue: all.filter(t => t.due_date && new Date(t.due_date) < now && t.status !== 'completed').length,
      });
    }).catch(() => {});
  };

  useEffect(() => {
    if (!user) return;
    API.get('/users/chat-contacts').then(r => {
      setContacts((Array.isArray(r.data) ? r.data : []).filter(u => u.id !== user.id));
    }).catch(() => {});
    fetchConversations();
    fetchTaskStats();
  }, [user]);

  /* ---------- Global Socket Handler ---------- */
  useEffect(() => {
    if (!user) return;
    connectSocket();

    const onMsg = (msg) => {
      if (globalProcessedIdsRef.current.has(msg.id)) return;
      globalProcessedIdsRef.current.add(msg.id);
      const convIdStr = String(msg.conversation_id);
      
      setConversations(prev => {
        if (!prev.some(c => String(c.id) === convIdStr)) { 
          fetchConversations(); 
          return prev; 
        }
        const preview = msg.file_url 
          ? (msg.file_type === 'video' ? '🎥 Video' : msg.file_type === 'image' ? '📷 Photo' : '📎 Document') 
          : msg.content?.substring(0, 40) || '';
        
        return prev.map(c => String(c.id) === convIdStr ? { ...c, last_message: preview, last_time: msg.sent_at } : c);
      });

      if (msg.sender_id !== user.id) {
        if (convIdStr !== String(activeConvRef.current)) {
          setUnreadCounts(prev => ({ ...prev, [convIdStr]: (prev[convIdStr] || 0) + 1 }));
        } else {
          setUnreadCounts(prev => ({ ...prev, [convIdStr]: 0 }));
        }
      }
    };

    const onDelete = (data) => fetchConversations();

    socket.on('newMessage', onMsg);
    socket.on('messageDeleted', onDelete);
    socket.on('newTask', () => setTaskRefreshKey(k=>k+1));
    socket.on('taskUpdate', () => setTaskRefreshKey(k=>k+1));
    socket.on('newTeam', () => setTeamRefreshKey(k=>k+1));
    socket.on('personalTaskCreated', () => setTaskRefreshKey(k=>k+1));
    socket.on('overdueAlert', () => setTaskRefreshKey(k=>k+1));

    return () => {
      socket.off('newMessage', onMsg); socket.off('messageDeleted', onDelete);
      socket.off('newTask'); socket.off('taskUpdate'); socket.off('newTeam'); socket.off('personalTaskCreated'); socket.off('overdueAlert');
      disconnectSocket();
    };
  }, [user]);

  return (
    <div className="h-screen w-full bg-gray-50 dark:bg-gray-900 flex flex-col overflow-hidden relative">
      <Toaster />

      <div className="glass flex-shrink-0 relative z-20 border-b border-gray-200/50 dark:border-gray-700/50">
        <div className="w-full px-8 py-5 flex justify-between items-center">
          <div className="flex items-center space-x-5">
            <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-white font-bold text-xl uppercase shadow-lg shadow-indigo-500/30 overflow-hidden">
              {user?.profile_picture ? (
                <img src={user.profile_picture} alt="Avatar" className="w-full h-full object-cover" />
              ) : (
                user?.username?.charAt(0) || '?'
              )}
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white tracking-tight leading-tight">{user?.username}</h1>
              <p className="text-indigo-600 dark:text-indigo-400 text-sm font-medium">{user?.role.replace('_', ' ').toUpperCase()}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={() => setShowProfileModal(true)} className="p-2.5 rounded-xl text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors bg-white dark:bg-gray-800 shadow-sm border border-gray-200 dark:border-gray-700 font-semibold text-sm" title="Profile Settings">
              ⚙️ Profile
            </button>
            <button onClick={toggleTheme} className="p-2.5 rounded-xl text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors bg-white dark:bg-gray-800 shadow-sm border border-gray-200 dark:border-gray-700" title={dark ? 'Light Mode' : 'Dark Mode'}>
              {dark ? '☀️' : '🌙'}
            </button>
            <button onClick={toggleMute} className="p-2.5 rounded-xl text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors bg-white dark:bg-gray-800 shadow-sm border border-gray-200 dark:border-gray-700" title={alarmMuted ? 'Unmute Alarms' : 'Mute Alarms'}>
              {alarmMuted ? '🔇' : '🔔'}
            </button>
            <button onClick={logout} className="px-5 py-2.5 rounded-xl bg-gray-900 dark:bg-white text-white dark:text-gray-900 font-semibold hover:bg-gray-800 dark:hover:bg-gray-100 transition-all shadow-md hover-elevate text-sm">
              Sign Out
            </button>
          </div>
        </div>
      </div>

      <div className="w-full px-8 pt-6 pb-2 flex-shrink-0 bg-gray-50 dark:bg-gray-900 z-10">
        <div className="flex flex-wrap gap-3 bg-gray-200/50 dark:bg-gray-800/50 p-1.5 rounded-2xl inline-flex backdrop-blur-sm border border-gray-200 dark:border-gray-700/50">
          {tabs.map(tab => {
            const totalUnread = tab.key === 'chat' ? Object.values(unreadCounts).reduce((a, b) => a + b, 0) : 0;
            return (
              <button key={tab.key} onClick={() => setActiveTab(tab.key)} className={`relative px-6 py-2.5 rounded-xl font-semibold text-sm transition-all duration-300 ${activeTab === tab.key ? 'bg-white dark:bg-gray-700 text-indigo-600 dark:text-indigo-400 shadow-sm scale-105' : 'bg-transparent text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-white hover:bg-gray-200 dark:hover:bg-gray-700'}`}>
                {tab.label}
                {totalUnread > 0 && (
                  <span className="absolute -top-2 -right-2 bg-red-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-md animate-pulse-slow">
                    {totalUnread > 99 ? '99+' : totalUnread}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 w-full bg-gray-50 dark:bg-gray-900 overflow-y-auto pt-2 pb-8 px-8">
        <div className="h-full animate-fade-in">
          
          {activeTab === 'chat' && (
            <Chat 
              conversations={conversations} setConversations={setConversations} 
              contacts={contacts} unreadCounts={unreadCounts} setUnreadCounts={setUnreadCounts} 
              processedIdsRef={processedIdsRef} activeConvRef={activeConvRef} 
            />
          )}

          {activeTab === 'tasks' && (
            <div className="max-w-7xl mx-auto space-y-8 animate-slide-up">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
                <div className="glass-card bg-gradient-to-br from-blue-500/90 to-blue-600/90 dark:from-blue-600/80 dark:to-blue-800/80 rounded-2xl p-6 text-white shadow-lg hover-elevate relative overflow-hidden">
                  <div className="absolute top-0 right-0 -mt-4 -mr-4 w-24 h-24 bg-white opacity-10 rounded-full blur-xl"></div>
                  <p className="text-blue-100 text-sm font-bold uppercase tracking-wider mb-2">Total Tasks</p>
                  <p className="text-4xl font-extrabold">{taskStats.total}</p>
                </div>
                <div className="glass-card bg-gradient-to-br from-amber-500/90 to-orange-500/90 dark:from-amber-600/80 dark:to-orange-800/80 rounded-2xl p-6 text-white shadow-lg hover-elevate relative overflow-hidden">
                  <div className="absolute top-0 right-0 -mt-4 -mr-4 w-24 h-24 bg-white opacity-10 rounded-full blur-xl"></div>
                  <p className="text-amber-100 text-sm font-bold uppercase tracking-wider mb-2">To Do</p>
                  <p className="text-4xl font-extrabold">{taskStats.todo}</p>
                </div>
                <div className="glass-card bg-gradient-to-br from-indigo-500/90 to-purple-600/90 dark:from-indigo-600/80 dark:to-purple-800/80 rounded-2xl p-6 text-white shadow-lg hover-elevate relative overflow-hidden">
                  <div className="absolute top-0 right-0 -mt-4 -mr-4 w-24 h-24 bg-white opacity-10 rounded-full blur-xl"></div>
                  <p className="text-indigo-100 text-sm font-bold uppercase tracking-wider mb-2">In Progress</p>
                  <p className="text-4xl font-extrabold">{taskStats.inProgress}</p>
                </div>
                <div className="glass-card bg-gradient-to-br from-rose-500/90 to-pink-600/90 dark:from-rose-600/80 dark:to-pink-800/80 rounded-2xl p-6 text-white shadow-lg hover-elevate relative overflow-hidden">
                  <div className="absolute top-0 right-0 -mt-4 -mr-4 w-24 h-24 bg-white opacity-10 rounded-full blur-xl"></div>
                  <p className="text-rose-100 text-sm font-bold uppercase tracking-wider mb-2">Overdue</p>
                  <p className="text-4xl font-extrabold">{taskStats.overdue}</p>
                </div>
              </div>
              <Tasks />
            </div>
          )}

          {activeTab === 'teams' && <div className="max-w-7xl mx-auto animate-slide-up glass-card p-6"><AdminTeamManagement teamRefreshKey={teamRefreshKey} /></div>}
          
          {/* REPORTS ARE BACK */}
          {activeTab === 'report' && (
            <div className="max-w-7xl mx-auto animate-slide-up glass-card p-6">
              <AdminReport refreshKey={taskRefreshKey} />
            </div>
          )}

          {activeTab === 'users' && (isSuperAdmin || canCreateStaff) && (
            <div className="max-w-7xl mx-auto animate-slide-up">
              <AdminUserManagement />
            </div>
          )}

        </div>
      </div>

      {showProfileModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/40 backdrop-blur-sm animate-fade-in">
          <div className="bg-white dark:bg-gray-800 w-full max-w-5xl h-[85vh] rounded-3xl shadow-2xl flex overflow-hidden border border-gray-200/50 dark:border-gray-700">
            
            <div className="w-64 bg-gray-50 dark:bg-gray-900/50 border-r border-gray-200 dark:border-gray-700/50 p-8 flex flex-col">
              <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-8 tracking-tight">Settings</h2>
              <div className="space-y-1">
                <button className="w-full text-left px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors bg-white dark:bg-gray-800 text-indigo-600 dark:text-indigo-400 shadow-sm border border-gray-100 dark:border-gray-700">Public profile</button>
              </div>
              <div className="mt-auto">
                <button onClick={() => setShowProfileModal(false)} className="w-full px-4 py-2.5 text-center text-sm font-semibold text-gray-500 hover:text-gray-800 transition-colors">Close Settings</button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-12 bg-white dark:bg-gray-800 relative">
              <div className="max-w-2xl">
                <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-8">Public profile</h3>
                
                <form onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await API.put('/users/profile', profileForm);
                    toast.success('Profile updated successfully! Reloading...');
                    setShowProfileModal(false);
                    setTimeout(() => window.location.reload(), 1500);
                  } catch(err) {
                    toast.error(err.response?.data?.error || 'Failed to update profile');
                  }
                }} className="space-y-8">
                  
                  <div className="flex flex-col items-center justify-center gap-4 mb-8 pb-8 border-b border-gray-100 dark:border-gray-700/50">
                    <div className="relative group cursor-pointer" onClick={() => document.getElementById('avatar-grid-toggle').click()}>
                      <div className="w-32 h-32 rounded-full overflow-hidden shadow-xl border-4 border-white dark:border-gray-800 bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-white text-5xl font-bold transition-transform group-hover:scale-105">
                        {profileForm.profile_picture ? (
                          <img src={profileForm.profile_picture} alt="Avatar" className="w-full h-full object-cover" />
                        ) : (profileForm.username?.[0] || '?')}
                      </div>
                    </div>
                    <div className="text-center">
                      <button type="button" id="avatar-grid-toggle" onClick={() => document.getElementById('avatar-grid-container').classList.toggle('hidden')} className="text-sm font-bold text-indigo-500 hover:text-indigo-600 dark:text-indigo-400 hover:underline">
                        Edit picture or avatar
                      </button>
                    </div>

                    <div id="avatar-grid-container" className="hidden w-full mt-4 p-5 bg-gray-50 dark:bg-gray-900/50 rounded-2xl border border-gray-100 dark:border-gray-700/50 animate-fade-in shadow-inner">
                      <div className="flex justify-between items-center mb-4">
                        <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Choose Avatar</label>
                        <button type="button" onClick={() => setProfileForm({...profileForm, profile_picture: ''})} className="text-xs text-red-500 hover:text-red-600 font-bold">Remove Current</button>
                      </div>
                      
                      <div className="h-48 overflow-y-auto custom-scrollbar pr-2 space-y-6">
                        {Object.entries(AVATAR_SEEDS).map(([category, urls]) => (
                          <div key={category}>
                            <h4 className="text-[11px] font-bold text-gray-400 uppercase mb-2 ml-1">{category}</h4>
                            <div className="grid grid-cols-5 md:grid-cols-10 gap-2">
                              {urls.map((url, i) => (
                                <div 
                                  key={i} 
                                  onClick={() => { setProfileForm({...profileForm, profile_picture: url}); document.getElementById('avatar-grid-container').classList.add('hidden'); }}
                                  className={`cursor-pointer rounded-xl overflow-hidden p-1 transition-all hover:scale-110 ${profileForm.profile_picture === url ? 'bg-indigo-500 ring-2 ring-indigo-500 shadow-lg' : 'hover:bg-white dark:hover:bg-gray-800 border border-transparent hover:border-gray-200 dark:hover:border-gray-700'}`}
                                >
                                  <img src={url} alt={`Avatar ${i}`} className="w-full h-auto rounded-lg" />
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label htmlFor="profile_username" className="block text-[13px] font-bold text-gray-700 dark:text-gray-300">Username</label>
                      <input id="profile_username" name="username" value={profileForm.username} onChange={e => setProfileForm({...profileForm, username: e.target.value})} className="w-full bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all dark:text-white shadow-sm" required />
                    </div>
                    <div className="space-y-2">
                      <label htmlFor="profile_email" className="block text-[13px] font-bold text-gray-700 dark:text-gray-300">Email Address</label>
                      <input id="profile_email" name="email" value={user?.email || ''} disabled className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3 text-sm text-gray-500 cursor-not-allowed shadow-sm" />
                    </div>
                    <div className="space-y-2 md:col-span-2 relative">
                      <label htmlFor="profile_mood" className="block text-[13px] font-bold text-gray-700 dark:text-gray-300">😊 What's Your Mood?</label>
                      <input id="profile_mood" name="mood" value={profileForm.mood} onChange={e => setProfileForm({...profileForm, mood: e.target.value})} placeholder="Feeling great!" maxLength={100} className="w-full bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all dark:text-white shadow-sm" />
                    </div>
                    <div className="space-y-2 md:col-span-2">
                      <label htmlFor="profile_password" className="block text-[13px] font-bold text-gray-700 dark:text-gray-300">New Password (leave blank to keep current)</label>
                      <input id="profile_password" name="password" type="password" value={profileForm.password} onChange={e => setProfileForm({...profileForm, password: e.target.value})} className="w-full bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all dark:text-white shadow-sm" />
                    </div>
                  </div>

                  <div className="pt-6 flex justify-end">
                    <button type="submit" className="px-8 py-3 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-lg shadow-indigo-500/30 transition-all hover:-translate-y-0.5">Save Changes</button>
                  </div>

                </form>
              </div>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}