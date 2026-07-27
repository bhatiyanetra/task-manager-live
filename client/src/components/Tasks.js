import { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../contexts/AuthContext';
import API from '../api';
import { toast } from 'react-hot-toast';
import ConfirmModal from './ConfirmModal';

export default function Tasks({ refreshKey }) {
  const { user } = useAuth();
  const [tasks, setTasks] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [estimatedMinutes, setEstimatedMinutes] = useState('');
  const [priority, setPriority] = useState('medium');
  const [dueDate, setDueDate] = useState('');
  const [assignee, setAssignee] = useState('me');
  const [showDesc, setShowDesc] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [filter, setFilter] = useState('all');
  const [sortBy, setSortBy] = useState('priority');
  const [pendingDelete, setPendingDelete] = useState(null);
  const [busyIds, setBusyIds] = useState(() => new Set());

  useEffect(() => { fetchTasks(); fetchUsers(); }, [refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchTasks = async () => {
    try {
      // Company/team tasks and this user's personal (unteamed) tasks live behind
      // two separate endpoints on the backend - merge them, then keep the board
      // focused on active work only (a personal task can come back 'completed').
      const [companyRes, personalRes] = await Promise.all([
        API.get('/tasks'),
        API.get('/tasks/me/personal').catch(() => ({ data: [] })),
      ]);
      const byId = new Map();
      [...(companyRes.data || []), ...(personalRes.data || [])].forEach(t => byId.set(t.id, t));
      const merged = Array.from(byId.values()).filter(t => t.status === 'todo' || t.status === 'in_progress');
      setTasks(merged);
    } catch (err) {
      toast.error('Failed to load tasks');
    } finally {
      setLoading(false);
    }
  };

  const fetchUsers = async () => {
    try { const res = await API.get('/users/chat-contacts'); setUsers(res.data || []); } catch (err) {}
  };

  const resetForm = () => {
    setTitle(''); setDescription(''); setEstimatedMinutes(''); setPriority('medium');
    setDueDate(''); setAssignee('me'); setShowDesc(false);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!title.trim() || submitting) return;
    setSubmitting(true);
    try {
      await API.post('/tasks', {
        title: title.trim(),
        description: description.trim() || null,
        priority,
        due_date: dueDate || null,
        assigned_to: assignee === 'me' ? user.id : assignee,
        estimated_minutes: estimatedMinutes ? parseInt(estimatedMinutes, 10) : null,
        status: 'todo',
      });
      toast.success('Task deployed');
      resetForm();
      fetchTasks();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to create task');
    } finally {
      setSubmitting(false);
    }
  };

  const withBusy = async (id, fn) => {
    setBusyIds(prev => new Set(prev).add(id));
    try { await fn(); } finally { setBusyIds(prev => { const n = new Set(prev); n.delete(id); return n; }); }
  };

  // Pin toggling has no side-effect columns, so the generic PUT is fine here.
  const togglePin = (t) => withBusy(t.id, async () => {
    try { await API.put(`/tasks/${t.id}`, { is_pinned: !t.is_pinned }); fetchTasks(); }
    catch (err) { toast.error('Failed to update'); }
  });

  // Start/Complete MUST hit their dedicated endpoints - those are the only
  // routes that stamp started_at / completed_at / on_time, which Reports.js
  // depends on entirely. The generic PUT /tasks/:id does not set them.
  const startTask = (id) => withBusy(id, async () => {
    try { await API.put(`/tasks/${id}/start`); fetchTasks(); }
    catch (err) { toast.error(err.response?.data?.error || 'Failed to start task'); }
  });
  const completeTask = (id) => withBusy(id, async () => {
    try { await API.put(`/tasks/${id}/complete`); toast.success('Task completed'); fetchTasks(); }
    catch (err) { toast.error(err.response?.data?.error || 'Failed to complete task'); }
  });

  const confirmDelete = async () => {
    const id = pendingDelete;
    setPendingDelete(null);
    try { await API.delete(`/tasks/${id}`); toast.success('Deleted'); fetchTasks(); }
    catch (err) { toast.error('Failed to delete task'); }
  };

  const filtered = tasks.filter(t =>
    filter === 'my' ? t.assigned_to === user?.id :
    filter === 'delegated' ? (t.created_by === user?.id && t.assigned_to !== user?.id) :
    true
  );
  const sorted = [...filtered].sort((a, b) => {
    if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
    if (sortBy === 'priority') { const m = { high: 3, medium: 2, low: 1 }; return (m[b.priority] || 0) - (m[a.priority] || 0); }
    if (sortBy === 'dueDate') return new Date(a.due_date || '2099-12-31') - new Date(b.due_date || '2099-12-31');
    return new Date(b.created_at) - new Date(a.created_at);
  });

  const stats = useMemo(() => {
    const now = new Date();
    return {
      total: tasks.length,
      todo: tasks.filter(t => t.status === 'todo').length,
      inProgress: tasks.filter(t => t.status === 'in_progress').length,
      overdue: tasks.filter(t => t.due_date && new Date(t.due_date) < now).length,
    };
  }, [tasks]);

  const getAssigneeLabel = (t) => {
    if (!t.assigned_to || t.assigned_to === user?.id) return 'Me';
    const u = users.find(u => u.id === t.assigned_to);
    return u?.username || 'Teammate';
  };
  const priorityBorder = (p) => p === 'high' ? 'border-l-[4px] border-l-rose-500' : p === 'medium' ? 'border-l-[4px] border-l-amber-500' : 'border-l-[4px] border-l-blue-500';
  const isOverdue = (t) => t.due_date && new Date(t.due_date) < new Date();

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Total Active', value: stats.total, color: 'text-indigo-400' },
          { label: 'To Do', value: stats.todo, color: 'text-gray-300' },
          { label: 'In Progress', value: stats.inProgress, color: 'text-blue-400' },
          { label: 'Overdue', value: stats.overdue, color: 'text-rose-400' },
        ].map((s, i) => (
          <div key={i} className="glass rounded-2xl p-4">
            <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1">{s.label}</p>
            <p className={`text-2xl font-extrabold ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      <form onSubmit={handleCreate} className="glass rounded-3xl p-6 space-y-4">
        <div className="flex flex-col md:flex-row gap-4">
          <input required disabled={submitting} placeholder="Task title..." value={title} onChange={e => setTitle(e.target.value)} className="glass-input flex-grow" />
          <input type="date" disabled={submitting} value={dueDate} onChange={e => setDueDate(e.target.value)} className="glass-input w-full md:w-auto" aria-label="Due date" />
          <div className="flex gap-2">
            {['low', 'medium', 'high'].map(p => (
              <button key={p} type="button" disabled={submitting} onClick={() => setPriority(p)} className={`px-4 py-2 rounded-lg text-xs font-bold uppercase transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500/50 ${priority === p ? (p === 'high' ? 'bg-rose-500/20 text-rose-400' : p === 'medium' ? 'bg-amber-500/20 text-amber-400' : 'bg-blue-500/20 text-blue-400') : 'text-gray-500 hover:text-gray-300'}`}>{p}</button>
            ))}
          </div>
          <select value={assignee} disabled={submitting} onChange={e => setAssignee(e.target.value)} className="glass-input w-full md:w-48">
            <option value="me" className="bg-[#0f121b]">Me</option>
            {users.map(u => <option key={u.id} value={u.id} className="bg-[#0f121b]">{u.username}</option>)}
          </select>
        </div>
        {showDesc && (
          <div className="flex flex-col md:flex-row gap-4 animate-slide-up">
            <textarea placeholder="Add details..." value={description} onChange={e => setDescription(e.target.value)} className="w-full glass-input h-auto py-3 resize-none flex-grow" rows={3} />
            <input type="number" min="1" placeholder="Est. minutes" value={estimatedMinutes} onChange={e => setEstimatedMinutes(e.target.value)} className="glass-input w-full md:w-40" aria-label="Estimated minutes" />
          </div>
        )}
        <div className="flex items-center justify-between">
          <button type="button" onClick={() => setShowDesc(!showDesc)} className="text-xs font-bold text-indigo-400 uppercase hover:text-indigo-300">{showDesc ? '- Hide Details' : '+ Add Details'}</button>
          <button type="submit" disabled={submitting} className="bg-gradient-to-r from-indigo-500 to-purple-500 hover:from-indigo-400 hover:to-purple-400 text-white px-6 py-2.5 rounded-xl font-bold text-sm shadow-[0_0_20px_rgba(99,102,241,0.3)] transition-all disabled:opacity-50">
            {submitting ? 'Deploying...' : '+ Deploy Task'}
          </button>
        </div>
      </form>

      <div className="flex flex-wrap gap-4 justify-between items-center">
        <div className="flex glass p-1 rounded-xl">
          {[{ k: 'all', l: 'All Active' }, { k: 'my', l: 'My Tasks' }, { k: 'delegated', l: 'Delegated' }].map(f => (
            <button key={f.k} onClick={() => setFilter(f.k)} className={`px-5 py-2 rounded-lg text-sm font-bold transition-colors ${filter === f.k ? 'bg-white/[0.05] text-white' : 'text-gray-500 hover:text-gray-300'}`}>{f.l}</button>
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
        {loading ? Array(6).fill(0).map((_, i) => <div key={i} className="glass rounded-2xl h-40 animate-pulse bg-gradient-to-r from-white/[0.02] via-white/[0.05] to-white/[0.02]" />) :
         sorted.length === 0 ? (
          <div className="col-span-full py-20 flex flex-col items-center justify-center glass border border-dashed border-white/[0.08] rounded-3xl">
            <span className="text-6xl mb-4 opacity-50">🚀</span>
            <h3 className="text-xl font-bold text-white">No missions assigned</h3>
            <p className="text-gray-400 text-sm">Use the console above to deploy a task.</p>
          </div>
        ) : sorted.map((t, i) => {
          const busy = busyIds.has(t.id);
          return (
            <div key={t.id} className={`relative glass glass-hover rounded-2xl p-5 flex flex-col group animate-slide-up ${priorityBorder(t.priority)} ${t.is_pinned ? 'shadow-[0_0_20px_rgba(99,102,241,0.2)]' : ''}`} style={{ animationDelay: `${i * 50}ms` }}>
              <button onClick={() => togglePin(t)} disabled={busy} aria-label={t.is_pinned ? 'Unpin task' : 'Pin task'} className={`absolute top-4 right-4 text-lg transition-transform hover:scale-110 focus:outline-none ${t.is_pinned ? 'opacity-100 text-indigo-400' : 'opacity-30 hover:opacity-100 text-gray-500'}`}>📌</button>
              <div className="flex items-center gap-2 mb-3">
                <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border ${t.status === 'in_progress' ? 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20' : 'bg-white/[0.05] text-gray-400 border-white/[0.05]'}`}>{t.status.replace('_', ' ')}</span>
                {isOverdue(t) && <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border bg-rose-500/10 text-rose-400 border-rose-500/20">Overdue</span>}
              </div>
              <h4 className="text-base font-bold text-white mb-2 pr-8">{t.title}</h4>
              {t.description && <p className="text-sm text-gray-400 line-clamp-2 mb-4">{t.description}</p>}
              <div className="flex items-center justify-between mt-auto pt-4 border-t border-white/[0.05] gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-full bg-white/[0.05] flex items-center justify-center text-xs font-bold text-white flex-shrink-0">{getAssigneeLabel(t).charAt(0).toUpperCase()}</div>
                  <span className="text-xs text-gray-500 truncate">{getAssigneeLabel(t)}</span>
                  {t.due_date && <span className={`text-xs flex-shrink-0 ${isOverdue(t) ? 'text-rose-400 font-bold' : 'text-gray-500'}`}>{new Date(t.due_date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>}
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button onClick={() => setPendingDelete(t.id)} aria-label="Delete task" className="text-gray-500 hover:text-rose-500 opacity-100 md:opacity-0 group-hover:opacity-100 transition-opacity p-1 focus:outline-none focus:opacity-100"><svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg></button>
                  {t.status === 'todo' && <button onClick={() => startTask(t.id)} disabled={busy} className="px-4 py-1.5 rounded-lg border border-indigo-500/50 text-indigo-400 text-xs font-bold hover:bg-indigo-500/10 disabled:opacity-50">{busy ? '...' : 'Start'}</button>}
                  {t.status === 'in_progress' && <button onClick={() => completeTask(t.id)} disabled={busy} className="px-4 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-400 text-xs font-bold hover:bg-emerald-500/30 disabled:opacity-50">{busy ? '...' : 'Complete'}</button>}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {pendingDelete && (
        <ConfirmModal
          title="Delete task"
          message="This permanently deletes the task. This can't be undone."
          confirmText="Delete"
          danger
          onConfirm={confirmDelete}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </div>
  );
}
