import { useState, useEffect } from 'react';
import API from '../api';
import { useAuth } from '../contexts/AuthContext';
import Skeleton from './Skeleton';
import ConfirmModal from './ConfirmModal';
import toast from 'react-hot-toast';

export default function PersonalTaskList({ refreshKey }) {
  const { user } = useAuth();
  const [tasks, setTasks] = useState([]);
  const [editingTaskId, setEditingTaskId] = useState(null);
  const [editForm, setEditForm] = useState({
    title: '', description: '', due_date: '', reminder_at: '',
  });
  const [loading, setLoading] = useState(true);
  const [cancelConfirm, setCancelConfirm] = useState(null);

  const fetchTasks = async () => {
    setLoading(true);
    try {
      const res = await API.get('/tasks/me/personal');
      setTasks(res.data);
    } catch (err) { console.error('Failed to load personal tasks', err); }
    finally { setLoading(false); }
  };

  useEffect(() => { fetchTasks(); }, [user.id]);
  useEffect(() => { if (refreshKey) fetchTasks(); }, [refreshKey]);

  const markComplete = async (id) => {
    try {
      await API.put(`/tasks/${id}/complete`);
      toast.success('Task completed! 🎉');
      fetchTasks();
    } catch (err) { console.error('Failed to complete task', err); }
  };

  const cancelTask = async (id) => {
    try {
      await API.put(`/tasks/${id}/cancel`);
      setCancelConfirm(null);
      toast.success('Task cancelled');
      fetchTasks();
    } catch {}
  };

  const startEdit = (task) => {
    setEditingTaskId(task.id);
    setEditForm({
      title: task.title,
      description: task.description || '',
      due_date: task.due_date ? task.due_date.slice(0, 16) : '',
      reminder_at: task.reminder_at ? task.reminder_at.slice(0, 16) : '',
    });
  };

  const cancelEdit = () => setEditingTaskId(null);

  const saveEdit = async (taskId) => {
    try {
      await API.put(`/tasks/${taskId}`, {
        title: editForm.title, description: editForm.description,
        due_date: editForm.due_date || null, reminder_at: editForm.reminder_at || null,
      });
      setEditingTaskId(null);
      toast.success('Task updated');
      fetchTasks();
    } catch {}
  };

  const isOverdue = (task) => task.due_date && new Date(task.due_date) < new Date() && task.status !== 'completed' && task.status !== 'cancelled';

  const grouped = [];
  let curDate = null;
  tasks.forEach(t => {
    const d = new Date(t.due_date || t.created_at).toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' });
    if (d !== curDate) { curDate = d; grouped.push({ type:'date', label:d }); }
    grouped.push({ type:'task', data:t });
  });

  if (loading) {
    return (
      <div className="animate-pulse">
        <div className="h-8 bg-gray-200 dark:bg-gray-700 rounded w-1/4 mb-6"></div>
        <div className="space-y-4">
          <div className="h-24 bg-gray-100 dark:bg-gray-800 rounded-2xl"></div>
          <div className="h-24 bg-gray-100 dark:bg-gray-800 rounded-2xl"></div>
          <div className="h-24 bg-gray-100 dark:bg-gray-800 rounded-2xl"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <h2 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
          My Personal Tasks 
          <span className="bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300 text-xs px-2.5 py-0.5 rounded-full">{tasks.length}</span>
        </h2>
      </div>

      {cancelConfirm && (
        <ConfirmModal
          title="Cancel Task"
          message={`Are you sure you want to cancel "${cancelConfirm.title}"?`}
          confirmText="Cancel Task"
          danger={true}
          onConfirm={() => cancelTask(cancelConfirm.id)}
          onCancel={() => setCancelConfirm(null)}
        />
      )}

      {tasks.length === 0 ? (
        <div className="text-center py-16 bg-gray-50 dark:bg-gray-800/50 rounded-3xl border border-dashed border-gray-200 dark:border-gray-700">
          <div className="text-5xl mb-4 opacity-50 drop-shadow-sm">✨</div>
          <p className="text-lg font-bold text-gray-900 dark:text-white mb-1">No personal tasks yet</p>
          <p className="text-gray-500 dark:text-gray-400 text-sm">Create one above to get started</p>
        </div>
      ) : (
        <div className="space-y-3">
          {grouped.map((item, idx) => {
            if (item.type === 'date') {
              return (
                <div key={`d-${idx}`} className="flex items-center gap-4 my-5 first:mt-2">
                  <div className="h-px bg-gray-200 dark:bg-gray-700 flex-1"></div>
                  <span className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest">{item.label}</span>
                  <div className="h-px bg-gray-200 dark:bg-gray-700 flex-1"></div>
                </div>
              );
            }
            const task = item.data;
            const isCancelled = task.status === 'cancelled';
            const isCompleted = task.status === 'completed';
            const overdue = isOverdue(task);
            return (
              <div key={task.id} className={`p-5 rounded-2xl border transition-all duration-300 ${isCancelled ? 'opacity-60 bg-gray-50 dark:bg-gray-800/50 border-gray-100 dark:border-gray-800' : isCompleted ? 'bg-green-50/30 dark:bg-green-900/10 border-green-100 dark:border-green-900/30' : editingTaskId === task.id ? 'bg-indigo-50/50 dark:bg-indigo-900/10 border-indigo-200 dark:border-indigo-800' : overdue ? 'bg-red-50/30 dark:bg-red-900/10 border-red-100 dark:border-red-900/50' : 'bg-white dark:bg-gray-800 border-gray-100 dark:border-gray-700 hover:shadow-md hover:-translate-y-0.5'}`}>
                {editingTaskId === task.id ? (
                  <div className="flex flex-col space-y-4">
                    <div className="flex flex-col sm:flex-row sm:space-x-4 gap-4 sm:gap-0">
                      <div className="flex-1"><label htmlFor={`ptitle-${task.id}`} className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wide">Title</label><input id={`ptitle-${task.id}`} name="title" autoComplete="off" className="w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all dark:text-white" value={editForm.title} onChange={e => setEditForm({...editForm, title: e.target.value})} /></div>
                      <div className="flex-1"><label htmlFor={`pdue-${task.id}`} className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wide">Due Date</label><input id={`pdue-${task.id}`} name="due_date" autoComplete="off" type="datetime-local" className="w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all dark:text-white" value={editForm.due_date} onChange={e => setEditForm({...editForm, due_date: e.target.value})} /></div>
                    </div>
                    <div><label htmlFor={`pdesc-${task.id}`} className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wide">Description</label><textarea id={`pdesc-${task.id}`} name="description" autoComplete="off" className="w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all dark:text-white" rows="2" value={editForm.description} onChange={e => setEditForm({...editForm, description: e.target.value})} placeholder="Task description..." /></div>
                    <div><label htmlFor={`prem-${task.id}`} className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wide">Reminder (optional)</label><input id={`prem-${task.id}`} name="reminder_at" autoComplete="off" type="datetime-local" className="w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all dark:text-white" value={editForm.reminder_at} onChange={e => setEditForm({...editForm, reminder_at: e.target.value})} /></div>
                    <div className="flex space-x-3 justify-end pt-2 border-t border-gray-100 dark:border-gray-700/50 mt-2">
                      <button onClick={cancelEdit} className="px-5 py-2.5 rounded-xl text-sm font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors">Cancel</button>
                      <button onClick={() => saveEdit(task.id)} className="px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-md shadow-indigo-500/20 hover-elevate">Save Changes</button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-3 mb-1.5">
                        <h3 className={`text-base font-bold truncate ${isCancelled || isCompleted ? 'text-gray-500 dark:text-gray-400 line-through' : 'text-gray-900 dark:text-white'}`}>{task.title}</h3>
                        {task.parent_task_id && <span className="bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider flex items-center gap-1"><span>🔁</span> Recurring</span>}
                        {isCancelled && <span className="bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider">Cancelled</span>}
                        {isCompleted && <span className="bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider flex items-center gap-1"><span>✅</span> Completed</span>}
                      </div>
                      {task.description && <p className={`text-sm line-clamp-2 mb-3 ${isCancelled || isCompleted ? 'text-gray-400 dark:text-gray-500' : 'text-gray-500 dark:text-gray-400'}`}>{task.description}</p>}
                      <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
                        <div className={`flex items-center gap-1.5 px-2 py-1 rounded-lg ${overdue ? 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 border border-red-100 dark:border-red-900/30' : isCompleted || isCancelled ? 'text-gray-400 dark:text-gray-500' : 'text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/50'}`}>
                          <span>🗓️</span>
                          <span>{task.due_date ? new Date(task.due_date).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'No due date'}</span>
                          {overdue && <span className="ml-1 px-1.5 py-0.5 rounded-md bg-red-500 text-white text-[9px] uppercase tracking-wider">Overdue</span>}
                        </div>
                        {task.reminder_at && (
                          <div className={`flex items-center gap-1.5 px-2 py-1 rounded-lg ${isCompleted || isCancelled ? 'text-gray-400 dark:text-gray-500' : 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-900/30'}`}>
                            <span>🔔</span>
                            <span>{new Date(task.reminder_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                          </div>
                        )}
                      </div>
                    </div>
                    
                    {!isCancelled && !isCompleted && (
                      <div className="flex items-center gap-2 mt-3 sm:mt-0 w-full sm:w-auto border-t sm:border-t-0 sm:border-l border-gray-100 dark:border-gray-700 pt-3 sm:pt-0 sm:pl-4">
                        <button onClick={() => markComplete(task.id)} className="flex-1 sm:flex-none px-4 py-2 bg-green-500 text-white rounded-xl text-xs font-bold shadow-sm hover:bg-green-600 hover-elevate transition-all flex items-center justify-center gap-1.5"><span>✓</span> Mark Done</button>
                        <div className="flex items-center gap-1">
                          <button onClick={() => startEdit(task)} className="p-2 bg-gray-50 dark:bg-gray-800 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 text-gray-500 hover:text-indigo-600 dark:hover:text-indigo-400 rounded-lg transition-all" title="Edit">✏️</button>
                          <button onClick={() => setCancelConfirm(task)} className="p-2 bg-gray-50 dark:bg-gray-800 hover:bg-red-50 dark:hover:bg-red-900/30 text-gray-500 hover:text-red-600 rounded-lg transition-all" title="Cancel Task">🚫</button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}