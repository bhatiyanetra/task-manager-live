import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import API from '../api';
import { toast } from 'react-hot-toast';

export default function Tasks() {
  const { user } = useAuth();
  const [tasks, setTasks] = useState([]);
  const [users, setUsers] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  
  // View Controls
  const [filter, setFilter] = useState('all'); // 'all', 'my_tasks', 'delegated'
  const [sortBy, setSortBy] = useState('newest'); // 'newest', 'priority', 'due_date'

  // Inline Creation State
  const [newTask, setNewTask] = useState({
    title: '',
    priority: 'medium',
    assigned_to: user?.id || '',
    due_date: ''
  });

  const fetchInitialData = async () => {
    try {
      // Fetch both team tasks and personal tasks, plus the user roster
      const [tasksRes, personalRes, usersRes] = await Promise.all([
        API.get('/tasks'),
        API.get('/tasks/me/personal'),
        API.get('/users')
      ]);
      
      // Merge and remove any unlikely duplicates
      const combined = [...tasksRes.data, ...personalRes.data];
      const uniqueTasks = Array.from(new Map(combined.map(item => [item.id, item])).values());
      
      setTasks(uniqueTasks);
      setUsers(usersRes.data);
    } catch (err) {
      toast.error('Failed to load tasks data');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      setNewTask(prev => ({ ...prev, assigned_to: user.id }));
      fetchInitialData();
    }
  }, [user]);

  // --- ACTIONS ---

  const handleCreateTask = async (e) => {
    e.preventDefault();
    if (!newTask.title.trim()) return toast.error('Task title is required');

    try {
      const res = await API.post('/tasks', newTask);
      setTasks(prev => [res.data, ...prev]);
      setNewTask({ ...newTask, title: '', due_date: '' }); // Reset title but keep preferences
      toast.success('Task deployed! 🚀');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to create task');
    }
  };

  const togglePin = async (task) => {
    try {
      await API.put(`/tasks/${task.id}`, { is_pinned: !task.is_pinned });
      setTasks(tasks.map(t => t.id === task.id ? { ...t, is_pinned: !task.is_pinned } : t));
    } catch (err) {
      toast.error('Failed to pin task');
    }
  };

  const handleTaskAction = async (taskId, action) => {
    try {
      if (action === 'delete') {
        if (!window.confirm("Delete this task permanently?")) return;
        await API.delete(`/tasks/${taskId}`);
        setTasks(tasks.filter(t => t.id !== taskId));
        toast.success("Task deleted");
      } else {
        const res = await API.put(`/tasks/${taskId}/${action}`);
        if (action === 'complete') {
          // Remove from active board
          setTasks(tasks.filter(t => t.id !== taskId));
          toast.success("Task completed! 🎉");
        } else {
          // Update status to in_progress
          setTasks(tasks.map(t => t.id === taskId ? res.data : t));
          toast.success("Task started");
        }
      }
    } catch (err) {
      toast.error(`Failed to ${action} task`);
    }
  };

  // --- SMART FILTERING & SORTING ---

  const priorityWeight = { high: 3, medium: 2, low: 1 };

  const processedTasks = tasks
    .filter(t => {
      if (filter === 'my_tasks') return t.assigned_to === user?.id;
      if (filter === 'delegated') return t.created_by === user?.id && t.assigned_to !== user?.id;
      return true;
    })
    .sort((a, b) => {
      // 1. Pinned always floats to the absolute top
      if (a.is_pinned !== b.is_pinned) return b.is_pinned ? 1 : -1;

      // 2. Then apply the user's chosen sort
      if (sortBy === 'priority') {
        return priorityWeight[b.priority || 'medium'] - priorityWeight[a.priority || 'medium'];
      }
      if (sortBy === 'due_date') {
        if (!a.due_date) return 1;
        if (!b.due_date) return -1;
        return new Date(a.due_date) - new Date(b.due_date);
      }
      // default: newest
      return new Date(b.created_at) - new Date(a.created_at);
    });

  if (isLoading) return <div className="flex justify-center p-20"><div className="animate-spin h-10 w-10 border-4 border-indigo-500 rounded-full border-t-transparent"></div></div>;

  return (
    <div className="space-y-8 animate-fade-in relative z-10 max-w-6xl mx-auto">
      
      {/* 1. INLINE COMMAND CONSOLE (No Popups) */}
      <div className="backdrop-blur-2xl bg-white/[0.02] border border-white/[0.05] rounded-3xl p-6 shadow-[0_0_40px_rgba(0,0,0,0.3)] relative overflow-hidden">
        <div className="absolute top-[-50%] left-[-10%] w-64 h-64 bg-indigo-500/20 rounded-full blur-[80px] pointer-events-none" />
        
        <form onSubmit={handleCreateTask} className="relative z-10 flex flex-col md:flex-row gap-4 items-end">
          <div className="flex-grow w-full space-y-1.5">
            <label className="text-xs font-bold text-gray-400 uppercase tracking-wider ml-1">New Task</label>
            <input 
              required autoFocus placeholder="What needs to be done?" value={newTask.title} onChange={(e) => setNewTask({...newTask, title: e.target.value})}
              className="w-full px-5 py-3.5 bg-white/[0.03] border border-white/[0.1] text-white rounded-xl focus:bg-white/[0.05] focus:border-indigo-500 outline-none transition-all placeholder-gray-600 font-medium" 
            />
          </div>

          <div className="w-full md:w-auto space-y-1.5">
            <label className="text-xs font-bold text-gray-400 uppercase tracking-wider ml-1">Priority</label>
            <div className="flex bg-white/[0.03] border border-white/[0.1] rounded-xl p-1">
              {['low', 'medium', 'high'].map(p => (
                <button 
                  key={p} type="button" onClick={() => setNewTask({...newTask, priority: p})}
                  className={`px-4 py-2.5 rounded-lg text-xs font-bold capitalize transition-all ${
                    newTask.priority === p 
                      ? p === 'high' ? 'bg-red-500/20 text-red-400 shadow-[0_0_10px_rgba(239,68,68,0.3)]' 
                      : p === 'medium' ? 'bg-amber-500/20 text-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.3)]'
                      : 'bg-blue-500/20 text-blue-400 shadow-[0_0_10px_rgba(59,130,246,0.3)]'
                      : 'text-gray-500 hover:text-gray-300'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <div className="w-full md:w-48 space-y-1.5">
            <label className="text-xs font-bold text-gray-400 uppercase tracking-wider ml-1">Assign To</label>
            <select 
              value={newTask.assigned_to} onChange={(e) => setNewTask({...newTask, assigned_to: e.target.value})}
              className="w-full px-4 py-3.5 bg-[#0f121b] border border-white/[0.1] text-white rounded-xl focus:border-indigo-500 outline-none appearance-none font-medium cursor-pointer"
            >
              <option value={user?.id} className="font-bold text-indigo-400">⚡ Me (Self-Task)</option>
              <option disabled>──────────</option>
              {users.filter(u => u.id !== user?.id).map(u => (
                <option key={u.id} value={u.id}>{u.username} ({u.role.replace('_', ' ')})</option>
              ))}
            </select>
          </div>

          <div className="w-full md:w-auto">
            <button type="submit" className="w-full md:w-auto bg-gradient-to-r from-indigo-500 to-purple-500 hover:from-indigo-400 hover:to-purple-400 text-white px-8 py-3.5 rounded-xl font-bold tracking-wide shadow-[0_0_15px_rgba(99,102,241,0.4)] transition-all">
              Deploy
            </button>
          </div>
        </form>
      </div>

      {/* 2. THE CONTROL BAR */}
      <div className="flex flex-col sm:flex-row justify-between items-center gap-4 bg-white/[0.01] p-2 rounded-2xl border border-white/[0.05]">
        <div className="flex gap-1 p-1 bg-white/[0.03] rounded-xl w-full sm:w-auto overflow-x-auto">
          {[
            { id: 'all', label: 'All Active' },
            { id: 'my_tasks', label: 'My Tasks' },
            { id: 'delegated', label: 'Delegated' }
          ].map(f => (
            <button 
              key={f.id} onClick={() => setFilter(f.id)}
              className={`px-5 py-2 rounded-lg text-sm font-bold transition-all whitespace-nowrap ${
                filter === f.id ? 'bg-indigo-500/20 text-indigo-300 shadow-sm' : 'text-gray-500 hover:text-gray-300'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        
        <div className="flex items-center gap-3 w-full sm:w-auto px-2">
          <span className="text-xs font-bold text-gray-500 uppercase tracking-wider">Sort:</span>
          <select 
            value={sortBy} onChange={(e) => setSortBy(e.target.value)}
            className="bg-transparent text-sm font-bold text-indigo-300 outline-none cursor-pointer border-b border-dashed border-indigo-500/30 pb-0.5"
          >
            <option value="newest" className="bg-[#0f121b]">Newest First</option>
            <option value="priority" className="bg-[#0f121b]">Highest Priority</option>
            <option value="due_date" className="bg-[#0f121b]">Due Date</option>
          </select>
        </div>
      </div>

      {/* 3. THE TASK BOARD */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {processedTasks.map(task => {
          const isHighPriority = task.priority === 'high';
          const isPinned = task.is_pinned;
          const assignedUser = users.find(u => u.id === task.assigned_to);
          
          return (
            <div key={task.id} className={`relative flex flex-col justify-between p-6 rounded-3xl border transition-all duration-300 group hover:-translate-y-1 ${
              isPinned ? 'bg-indigo-900/10 border-indigo-500/40 shadow-[0_0_30px_rgba(99,102,241,0.15)]' : 
              'bg-white/[0.02] border-white/[0.05] hover:border-white/[0.1] hover:bg-white/[0.04]'
            } ${isHighPriority && !isPinned ? 'border-red-500/30 shadow-[0_0_20px_rgba(239,68,68,0.1)]' : ''}`}>
              
              {/* Pin Icon */}
              <button onClick={() => togglePin(task)} className={`absolute top-5 right-5 transition-transform ${isPinned ? 'text-indigo-400 rotate-45' : 'text-gray-600 hover:text-white opacity-0 group-hover:opacity-100'}`}>
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20"><path d="M10.894 2.553a1 1 0 00-1.788 0l-7 14a1 1 0 001.169 1.409l5-1.429A1 1 0 009 15.571V11a1 1 0 112 0v4.571a1 1 0 00.725.962l5 1.428a1 1 0 001.17-1.408l-7-14z" /></svg>
              </button>

              <div>
                <div className="flex gap-2 mb-3">
                  {/* Status Badge */}
                  <span className={`px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                    task.status === 'in_progress' ? 'bg-amber-500/20 text-amber-400 border border-amber-500/20 animate-pulse' : 'bg-gray-500/10 text-gray-400 border border-gray-500/20'
                  }`}>
                    {task.status.replace('_', ' ')}
                  </span>
                  {/* Priority Badge */}
                  <span className={`px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider border ${
                    isHighPriority ? 'bg-red-500/10 text-red-400 border-red-500/20' : 
                    task.priority === 'medium' ? 'bg-amber-500/10 text-amber-400 border-amber-500/20' : 
                    'bg-blue-500/10 text-blue-400 border-blue-500/20'
                  }`}>
                    {task.priority || 'Medium'}
                  </span>
                </div>

                <h4 className="text-lg font-bold text-white mb-2 pr-6 leading-tight">{task.title}</h4>
                
                <div className="flex items-center gap-2 mt-4 text-sm font-medium text-gray-400">
                  <div className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center text-xs text-white border border-white/20">
                    {assignedUser ? assignedUser.username.charAt(0).toUpperCase() : '?'}
                  </div>
                  <span>{assignedUser?.username === user?.username ? 'Me' : assignedUser?.username}</span>
                </div>
              </div>

              {/* 1-Click Actions */}
              <div className="mt-6 pt-4 border-t border-white/[0.05] flex gap-3">
                {task.status === 'todo' ? (
                  <button onClick={() => handleTaskAction(task.id, 'start')} className="flex-1 bg-white/[0.05] hover:bg-amber-500/20 text-white hover:text-amber-400 py-2 rounded-xl text-xs font-bold transition-colors border border-transparent hover:border-amber-500/30">
                    Start Task
                  </button>
                ) : (
                  <button onClick={() => handleTaskAction(task.id, 'complete')} className="flex-1 bg-indigo-500/20 hover:bg-indigo-500 text-indigo-300 hover:text-white py-2 rounded-xl text-xs font-bold transition-all border border-indigo-500/30">
                    Complete
                  </button>
                )}
                
                {(user?.role === 'admin' || user?.role === 'super_admin' || task.created_by === user?.id) && (
                  <button onClick={() => handleTaskAction(task.id, 'delete')} className="px-3 bg-white/[0.02] hover:bg-red-500/20 text-gray-500 hover:text-red-400 rounded-xl transition-colors border border-transparent hover:border-red-500/30">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {processedTasks.length === 0 && (
          <div className="col-span-full py-20 text-center border border-dashed border-white/10 rounded-3xl bg-white/[0.01]">
            <div className="text-4xl mb-4">🚀</div>
            <h3 className="text-xl font-bold text-white mb-2">Zero Active Tasks</h3>
            <p className="text-gray-500 font-medium">Use the console above to deploy a new task.</p>
          </div>
        )}
      </div>
    </div>
  );
}