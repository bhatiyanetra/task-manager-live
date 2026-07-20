import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { toast, Toaster } from 'react-hot-toast';
import AdminUserManagement from './AdminUserManagement';
import AdminTeamManagement from './AdminTeamManagement';
import Reports from './Reports';
import Tasks from './Tasks';
import Chat from './Chat';
import socket, { connectSocket, disconnectSocket } from '../socket';
import API from '../api';

const AVATAR_SEEDS = {
  Professional: ['Felix','Luna','Oliver','Sophie','Jack','Chloe','Leo','Mia','Max','Ava'].map(s => `https://api.dicebear.com/9.x/avataaars/svg?seed=${s}&backgroundColor=c0aede,d1d4f9,ffdfbf,ffd5dc`),
  Funny: ['Joker','Goofy','Silly','Wacky','Zany','Bonkers','Dizzy','Giggles','Chuckles','Snorts'].map(s => `https://api.dicebear.com/9.x/fun-emoji/svg?seed=${s}&backgroundColor=b6e3f4,c0aede,d1d4f9,ffd5dc`),
  Random: ['Hero','Bandit','Mage','Knight','Rogue','Ninja','Pirate','King','Queen','Jester'].map(s => `https://api.dicebear.com/9.x/micah/svg?seed=${s}&backgroundColor=ffdfbf,ffd5dc,d1d4f9,c0aede`)
};

export default function Dashboard() {
  const { user, permissions, logout } = useAuth();
  const { dark, toggle: toggleTheme } = useTheme();
  const [activeTab, setActiveTab] = useState('');
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [profileForm, setProfileForm] = useState({ username: user?.username || '', password: '', profile_picture: user?.profile_picture || '', mood: user?.mood || '' });

  // Fully restored Chat state
  const [conversations, setConversations] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [unreadCounts, setUnreadCounts] = useState({});
  const globalProcessedIdsRef = useRef(new Set());
  const processedIdsRef = useRef(new Set());
  const activeConvRef = useRef(null);

  const [taskRefreshKey, setTaskRefreshKey] = useState(0);
  const [teamRefreshKey, setTeamRefreshKey] = useState(0);
  const [taskStats, setTaskStats] = useState({ total: 0, todo: 0, inProgress: 0, overdue: 0 });

  const isSuperAdmin = user?.role === 'super_admin';
  const isAdmin = user?.role === 'admin';
  const canTasks = isAdmin || permissions?.can_tasks;
  const canTeams = isAdmin || permissions?.can_teams;
  const canReport = isAdmin || permissions?.can_report || permissions?.can_view_staff_tasks;
  const canCreateStaff = isAdmin || permissions?.can_create_staff;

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

  useEffect(() => { if (!activeTab) setActiveTab(isSuperAdmin ? 'users' : 'chat'); }, [isSuperAdmin, activeTab]);

  // Fetch data only for non‑Super Admin
  useEffect(() => {
    if (!user || isSuperAdmin) return;
    API.get('/users/chat-contacts').then(r => setContacts((r.data||[]).filter(u => u.id !== user.id))).catch(()=>{});
    API.get('/chat/conversations').then(r => {
      const convs = r.data || [];
      setConversations(convs);
      const unreadMap = {};
      convs.forEach(c => { if (c.unread_count > 0) unreadMap[c.id] = parseInt(c.unread_count); });
      setUnreadCounts(prev => ({ ...prev, ...unreadMap }));
    }).catch(()=>{});
    API.get('/tasks').then(r => {
      const all = r.data || [];
      const now = new Date();
      setTaskStats({
        total: all.length,
        todo: all.filter(t => t.status === 'todo').length,
        inProgress: all.filter(t => t.status === 'in_progress').length,
        overdue: all.filter(t => t.due_date && new Date(t.due_date) < now && t.status !== 'completed').length,
      });
    }).catch(()=>{});
  }, [user, isSuperAdmin]);

  // Socket.io – only for non‑Super Admin
  useEffect(() => {
    if (!user || isSuperAdmin) return;
    connectSocket();
    const onMsg = (msg) => {
      if (globalProcessedIdsRef.current.has(msg.id)) return;
      globalProcessedIdsRef.current.add(msg.id);
      const convIdStr = String(msg.conversation_id);
      setConversations(prev => {
        if (!prev.some(c => String(c.id) === convIdStr)) return prev;
        const preview = msg.file_url ? (msg.file_type==='video'?'🎥 Video':'📷 Photo') : msg.content?.substring(0,40)||'';
        return prev.map(c => String(c.id)===convIdStr ? {...c, last_message:preview, last_time:msg.sent_at} : c);
      });
      if (msg.sender_id !== user.id && convIdStr !== String(activeConvRef.current)) {
        setUnreadCounts(prev => ({ ...prev, [convIdStr]: (prev[convIdStr]||0)+1 }));
      }
    };
    socket.on('newMessage', onMsg);
    socket.on('newTask', () => setTaskRefreshKey(k=>k+1));
    socket.on('taskUpdate', () => setTaskRefreshKey(k=>k+1));
    return () => { socket.off('newMessage', onMsg); socket.off('newTask'); socket.off('taskUpdate'); disconnectSocket(); };
  }, [user, isSuperAdmin]);

  const totalUnread = Object.values(unreadCounts).reduce((a,b)=>a+b,0);

  return (
    <div className="flex flex-col h-screen bg-[#0a0d14]">
      <Toaster toastOptions={{ style: { background: '#0f121b', color: '#fff', border: '1px solid rgba(255,255,255,0.05)' } }} />
      <header className="flex-shrink-0 glass border-b border-white/[0.05] z-20">
        <div className="w-full px-6 py-4 flex justify-between items-center">
          <div className="flex items-center space-x-4">
            <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-500 flex items-center justify-center text-white font-bold text-lg shadow-lg overflow-hidden">
              {user?.profile_picture ? <img src={user.profile_picture} alt="" className="w-full h-full object-cover" /> : user?.username?.charAt(0) || '?'}
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">{user?.username}</h1>
              <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${isSuperAdmin ? 'bg-purple-500/10 text-purple-400 border-purple-500/20' : 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20'}`}>
                {isSuperAdmin ? 'Super Admin' : user?.role?.replace('_',' ')?.toUpperCase()}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={() => setShowProfileModal(true)} className="w-10 h-10 rounded-xl glass glass-hover flex items-center justify-center text-gray-400">⚙️</button>
            <button onClick={toggleTheme} className="w-10 h-10 rounded-xl glass glass-hover flex items-center justify-center text-gray-400">{dark ? '☀️' : '🌙'}</button>
            <button onClick={logout} className="px-4 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-white font-bold text-sm">Sign Out</button>
          </div>
        </div>
      </header>

      <div className="w-full px-6 py-4 flex-shrink-0 overflow-x-auto custom-scrollbar">
        <div className="flex gap-2 p-1 bg-white/[0.02] border border-white/[0.05] rounded-2xl inline-flex">
          {tabs.map(tab => (
            <button key={tab.key} onClick={() => setActiveTab(tab.key)} className={`relative px-5 py-2 rounded-xl text-sm font-bold transition-all ${activeTab===tab.key ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/30 shadow-[0_0_15px_rgba(99,102,241,0.1)]' : 'text-gray-500 hover:text-gray-300'}`}>
              {tab.label}
              {(tab.key==='chat' && totalUnread>0) && <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[9px] font-bold animate-pulse">{totalUnread>99?'99+':totalUnread}</span>}
            </button>
          ))}
        </div>
      </div>

      <main className="flex-1 w-full overflow-y-auto custom-scrollbar">
        <div className="max-w-7xl mx-auto pt-2 pb-12 px-6 animate-fade-in min-h-[50vh]">
          {activeTab==='chat' && !isSuperAdmin && <Chat conversations={conversations} setConversations={setConversations} contacts={contacts} unreadCounts={unreadCounts} setUnreadCounts={setUnreadCounts} processedIdsRef={processedIdsRef} activeConvRef={activeConvRef} />}
          {activeTab==='tasks' && !isSuperAdmin && <Tasks refreshKey={taskRefreshKey} />}
          {activeTab==='teams' && !isSuperAdmin && <AdminTeamManagement />}
          {activeTab==='report' && <Reports />}
          {activeTab==='users' && <AdminUserManagement />}
        </div>
      </main>

      {showProfileModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm animate-fade-in p-4">
          <div className="glass rounded-3xl w-full max-w-5xl h-[85vh] shadow-2xl flex overflow-hidden">
            <div className="w-64 bg-white/[0.01] border-r border-white/[0.05] p-8 flex flex-col flex-shrink-0">
              <h2 className="text-xl font-bold text-white mb-8">Settings</h2>
              <div className="flex-1 space-y-1">
                <button className="w-full text-left px-4 py-2.5 rounded-xl text-sm font-bold bg-indigo-500/20 text-indigo-400">Public profile</button>
              </div>
              <button onClick={() => setShowProfileModal(false)} className="w-full px-4 py-2.5 text-sm font-bold text-gray-400 hover:text-white">Close</button>
            </div>
            <div className="flex-1 overflow-y-auto p-12">
              <h3 className="text-xl font-bold text-white mb-8">Public profile</h3>
              <form onSubmit={async (e) => { e.preventDefault(); try { await API.put('/users/profile', profileForm); toast.success('Profile updated!'); setShowProfileModal(false); setTimeout(() => window.location.reload(), 1500); } catch(err) { toast.error('Failed'); } }} className="space-y-8 max-w-2xl">
                <div className="flex flex-col items-center gap-4 pb-8 border-b border-white/[0.05]">
                  <div className="w-24 h-24 rounded-full bg-gradient-to-br from-indigo-500 to-purple-500 flex items-center justify-center text-white text-3xl font-bold overflow-hidden">
                    {profileForm.profile_picture ? <img src={profileForm.profile_picture} alt="" className="w-full h-full object-cover" /> : profileForm.username?.[0] || '?'}
                  </div>
                  <button type="button" onClick={() => document.getElementById('avatar-grid')?.classList.toggle('hidden')} className="text-sm font-bold text-indigo-400">Edit picture or avatar</button>
                  <div id="avatar-grid" className="hidden w-full p-5 glass rounded-2xl mt-2 animate-fade-in">
                    {Object.entries(AVATAR_SEEDS).map(([cat, urls]) => (
                      <div key={cat} className="mb-4">
                        <h4 className="text-xs font-bold text-gray-500 uppercase mb-2">{cat}</h4>
                        <div className="grid grid-cols-5 gap-2">
                          {urls.map((url, i) => (
                            <div key={i} onClick={() => { setProfileForm({...profileForm, profile_picture: url}); document.getElementById('avatar-grid')?.classList.add('hidden'); }} className={`cursor-pointer rounded-xl overflow-hidden p-1 border-2 transition-all ${profileForm.profile_picture===url ? 'border-indigo-500' : 'border-transparent'}`}>
                              <img src={url} alt="" className="w-full rounded-lg" />
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                    <button type="button" onClick={() => setProfileForm({...profileForm, profile_picture: ''})} className="text-xs text-rose-400 font-bold mt-2">Remove</button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-6">
                  <div className="space-y-1.5"><label className="text-xs font-bold text-gray-400 uppercase">Username</label><input value={profileForm.username} onChange={e => setProfileForm({...profileForm, username: e.target.value})} className="glass-input w-full" required /></div>
                  <div className="space-y-1.5"><label className="text-xs font-bold text-gray-400 uppercase">Email</label><input value={user?.email||''} disabled className="glass-input w-full opacity-50 cursor-not-allowed" /></div>
                  <div className="space-y-1.5 col-span-2"><label className="text-xs font-bold text-gray-400 uppercase">Mood</label><input value={profileForm.mood} onChange={e => setProfileForm({...profileForm, mood: e.target.value})} placeholder="Feeling great!" maxLength={100} className="glass-input w-full" /></div>
                  <div className="space-y-1.5 col-span-2"><label className="text-xs font-bold text-gray-400 uppercase">New Password (optional)</label><input type="password" value={profileForm.password} onChange={e => setProfileForm({...profileForm, password: e.target.value})} className="glass-input w-full" /></div>
                </div>
                <button type="submit" className="bg-indigo-600 hover:bg-indigo-700 text-white px-8 py-3 rounded-xl font-bold transition-all">Save Changes</button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}