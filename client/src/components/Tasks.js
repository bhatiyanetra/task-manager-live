import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import API from '../api';
import { toast } from 'react-hot-toast';

export default function Tasks({ refreshKey }) {
  const { user } = useAuth();
  const [tasks, setTasks] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('medium');
  const [dueDate, setDueDate] = useState('');
  const [assignee, setAssignee] = useState('me');
  const [showDesc, setShowDesc] = useState(false);

  const [filter, setFilter] = useState('all');
  const [sortBy, setSortBy] = useState('priority');

  useEffect(() => { fetchTasks(); fetchUsers(); }, [refreshKey]);

  const fetchTasks = async () => {
    try { const res = await API.get('/tasks'); setTasks(res.data||[]); } catch (err) { toast.error('Failed'); } finally { setLoading(false); }
  };
  const fetchUsers = async () => {
    try { const res = await API.get('/users/chat-contacts'); setUsers(res.data||[]); } catch (err) {}
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      await API.post('/tasks', { title, description, priority, due_date: dueDate||null, assigned_to: assignee==='me'?user.id:assignee, status:'todo' });
      toast.success('Task deployed');
      setTitle(''); setDescription(''); setPriority('medium'); setDueDate(''); setAssignee('me'); setShowDesc(false);
      fetchTasks();
    } catch (err) { toast.error('Failed'); }
  };

  const updateTask = async (id, payload) => { try { await API.put(`/tasks/${id}`, payload); fetchTasks(); } catch (err) { toast.error('Update failed'); } };

  const deleteTask = (id) => {
    if (!window.confirm('Delete permanently?')) return;
    API.delete(`/tasks/${id}`).then(() => { toast.success('Deleted'); fetchTasks(); }).catch(() => toast.error('Failed'));
  };

  const filtered = tasks.filter(t => filter==='my' ? t.assigned_to===user?.id : filter==='delegated' ? (t.created_by===user?.id && t.assigned_to!==user?.id) : true);
  const sorted = [...filtered].sort((a,b) => {
    if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
    if (sortBy==='priority') { const m = { high:3, medium:2, low:1 }; return (m[b.priority]||0) - (m[a.priority]||0); }
    if (sortBy==='dueDate') return new Date(a.due_date||'2099') - new Date(b.due_date||'2099');
    return new Date(b.created_at) - new Date(a.created_at);
  });

  const getUser = (id) => users.find(u => u.id === id);
  const priorityBorder = (p) => p==='high' ? 'border-l-[4px] border-l-rose-500' : p==='medium' ? 'border-l-[4px] border-l-amber-500' : 'border-l-[4px] border-l-blue-500';

  return (
    <div className="space-y-6">
      <form onSubmit={handleCreate} className="glass rounded-3xl p-6 space-y-4">
        <div className="flex flex-col md:flex-row gap-4">
          <input required placeholder="Task title..." value={title} onChange={e => setTitle(e.target.value)} className="glass-input flex-grow" />
          <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} className="glass-input w-full md:w-auto" />
          <div className="flex gap-2">
            {['low','medium','high'].map(p => (
              <button key={p} type="button" onClick={() => setPriority(p)} className={`px-4 py-2 rounded-lg text-xs font-bold uppercase ${priority===p ? (p==='high'?'bg-rose-500/20 text-rose-400':p==='medium'?'bg-amber-500/20 text-amber-400':'bg-blue-500/20 text-blue-400') : 'text-gray-500'}`}>{p}</button>
            ))}
          </div>
          <select value={assignee} onChange={e => setAssignee(e.target.value)} className="glass-input w-full md:w-48">
            <option value="me">Me</option>
            {users.map(u => <option key={u.id} value={u.id}>{u.username}</option>)}
          </select>
        </div>
        {showDesc && <textarea placeholder="Add details..." value={description} onChange={e => setDescription(e.target.value)} className="w-full glass-input h-auto py-3 resize-none" rows={3} />}
        <div className="flex items-center justify-between">
          <button type="button" onClick={() => setShowDesc(!showDesc)} className="text-xs font-bold text-indigo-400 uppercase">{showDesc ? '- Hide Details' : '+ Add Details'}</button>
          <button type="submit" className="bg-gradient-to-r from-indigo-500 to-purple-500 hover:from-indigo-400 hover:to-purple-400 text-white px-6 py-2.5 rounded-xl font-bold text-sm shadow-[0_0_20px_rgba(99,102,241,0.3)] transition-all">+ Deploy Task</button>
        </div>
      </form>

      <div className="flex flex-wrap gap-4 justify-between items-center">
        <div className="flex glass p-1 rounded-xl">
          {[{k:'all',l:'All Active'},{k:'my',l:'My Tasks'},{k:'delegated',l:'Delegated'}].map(f => (
            <button key={f.k} onClick={() => setFilter(f.k)} className={`px-5 py-2 rounded-lg text-sm font-bold ${filter===f.k ? 'bg-white/[0.05] text-white' : 'text-gray-500'}`}>{f.l}</button>
          ))}
        </div>
        <div className="glass px-4 h-11 rounded-xl flex items-center">
          <span className="text-xs font-bold text-gray-500 mr-2">Sort:</span>
          <select value={sortBy} onChange={e => setSortBy(e.target.value)} className="bg-transparent text-sm font-bold text-indigo-400 outline-none">
            <option value="priority" className="bg-[#0f121b]">Priority</option>
            <option value="dueDate" className="bg-[#0f121b]">Due Date</option>
            <option value="newest" className="bg-[#0f121b]">Newest</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {loading ? Array(6).fill(0).map((_,i) => <div key={i} className="glass rounded-2xl h-40 animate-pulse bg-gradient-to-r from-white/[0.02] via-white/[0.05] to-white/[0.02]" />) :
         sorted.length===0 ? (
          <div className="col-span-full py-20 flex flex-col items-center justify-center glass border-dashed rounded-3xl">
            <span className="text-6xl mb-4 opacity-50">🚀</span>
            <h3 className="text-xl font-bold text-white">No missions assigned</h3>
            <p className="text-gray-400 text-sm">Use the console above to deploy a task.</p>
          </div>
        ) : sorted.map((t,i) => {
          const assigneeUser = t.assigned_to ? getUser(t.assigned_to) : null;
          return (
            <div key={t.id} className={`glass glass-hover rounded-2xl p-5 flex flex-col group animate-slide-up ${priorityBorder(t.priority)} ${t.is_pinned ? 'shadow-[0_0_20px_rgba(99,102,241,0.2)]' : ''}`} style={{animationDelay:`${i*50}ms`}}>
              <button onClick={() => updateTask(t.id, { is_pinned: !t.is_pinned })} className={`absolute top-4 right-4 text-lg transition-transform hover:scale-110 ${t.is_pinned ? 'opacity-100 text-indigo-400' : 'opacity-30 hover:opacity-100 text-gray-500'}`}>📌</button>
              <div className="flex items-center gap-2 mb-3">
                <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border ${t.status==='completed'?'bg-emerald-500/10 text-emerald-400 border-emerald-500/20':t.status==='in_progress'?'bg-indigo-500/10 text-indigo-400 border-indigo-500/20':'bg-white/[0.05] text-gray-400 border-white/[0.05]'}`}>{t.status.replace('_',' ')}</span>
              </div>
              <h4 className="text-base font-bold text-white mb-2 pr-8">{t.title}</h4>
              {t.description && <p className="text-sm text-gray-400 line-clamp-2 mb-4">{t.description}</p>}
              <div className="flex items-center justify-between mt-auto pt-4 border-t border-white/[0.05]">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-full bg-white/[0.05] flex items-center justify-center text-xs font-bold text-white">{assigneeUser?.username?.charAt(0)?.toUpperCase() || 'Me'}</div>
                  <span className="text-xs text-gray-500">{assigneeUser?.username || 'Me'}</span>
                  {t.due_date && <span className="text-xs text-gray-500">{new Date(t.due_date).toLocaleDateString(undefined,{month:'short',day:'numeric'})}</span>}
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={() => deleteTask(t.id)} className="text-gray-500 hover:text-rose-500 opacity-100 md:opacity-0 group-hover:opacity-100 transition-opacity p-1"><svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg></button>
                  {t.status==='todo' && <button onClick={() => updateTask(t.id, { status:'in_progress' })} className="px-4 py-1.5 rounded-lg border border-indigo-500/50 text-indigo-400 text-xs font-bold hover:bg-indigo-500/10">Start</button>}
                  {t.status==='in_progress' && <button onClick={() => updateTask(t.id, { status:'completed' })} className="px-4 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-400 text-xs font-bold hover:bg-emerald-500/30">Complete</button>}
                  {t.status==='completed' && <span className="px-4 py-1.5 rounded-lg bg-emerald-500/10 text-emerald-400 text-xs font-bold border border-emerald-500/20">Done</span>}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}