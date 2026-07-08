import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import API from '../api';
import Skeleton from './Skeleton';
import ConfirmModal from './ConfirmModal';

export default function AdminTaskList({ refreshKey }) {
  const { user, permissions } = useAuth();
  const [tasks, setTasks] = useState([]);
  const [users, setUsers] = useState({});
  const [transferList, setTransferList] = useState([]);
  const [editingTaskId, setEditingTaskId] = useState(null);
  const [editForm, setEditForm] = useState({ title: '', description: '', due_date: '' });
  const [transferTaskId, setTransferTaskId] = useState(null);
  const [transferTo, setTransferTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [deleteConfirm, setDeleteConfirm] = useState(null);

  const canManage = user?.role === 'admin' || permissions?.can_tasks;
  const isAdmin = user?.role === 'admin';

  const fetchData = async () => {
    setLoading(true);
    try {
      const [tasksRes, usersRes, transferRes] = await Promise.all([
        API.get('/tasks'),
        API.get('/users'),
        API.get('/users/transfer-targets'),
      ]);
      setTasks(tasksRes.data);
      const userMap = {};
      (Array.isArray(usersRes.data) ? usersRes.data : []).forEach(u => userMap[u.id] = u.username);
      setUsers(userMap);
      setTransferList(Array.isArray(transferRes.data) ? transferRes.data : []);
    } catch (err) { console.error('Failed to load tasks', err); }
    finally { setLoading(false); }
  };

  useEffect(() => { fetchData(); }, []);
  useEffect(() => { if (refreshKey) fetchData(); }, [refreshKey]);

  const startTask = async (id) => { try { await API.put(`/tasks/${id}/start`); fetchData(); } catch {} };
  const completeTask = async (id) => { try { await API.put(`/tasks/${id}/complete`); fetchData(); } catch {} };
  const cancelTask = async (id) => { try { await API.put(`/tasks/${id}/cancel`); fetchData(); } catch {} };
  const transferTask = async () => {
    if (!transferTo) return;
    try { await API.put(`/tasks/${transferTaskId}/transfer`, { new_assignee_id: transferTo }); setTransferTaskId(null); setTransferTo(''); fetchData(); } catch {}
  };
  const startEdit = (task) => { setEditingTaskId(task.id); setEditForm({ title: task.title, description: task.description || '', due_date: task.due_date ? task.due_date.slice(0,16) : '' }); };
  const cancelEdit = () => setEditingTaskId(null);
  const saveEdit = async (taskId) => {
    try { await API.put(`/tasks/${taskId}`, { title: editForm.title, description: editForm.description, due_date: editForm.due_date || null }); setEditingTaskId(null); fetchData(); } catch {}
  };
  const deleteTask = async (id) => {
    if (!isAdmin) return;
    try { await API.delete(`/tasks/${id}`); setDeleteConfirm(null); fetchData(); } catch {}
  };

  const statusBadge = (status) => {
    const colors = { 
      todo: 'bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400 border border-amber-200 dark:border-amber-500/20', 
      in_progress: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/20' 
    };
    return <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wider shadow-sm uppercase ${colors[status] || 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300 border border-gray-200 dark:border-gray-700'}`}>{status.replace('_', ' ')}</span>;
  };

  const isOverdue = (task) => task.due_date && new Date(task.due_date) < new Date() && task.status !== 'completed';
  const isOwner = (task) => task.assigned_to === user?.id;

  const filtered = tasks.filter(t => {
    if (search && !t.title.toLowerCase().includes(search.toLowerCase())) return false;
    if (statusFilter !== 'all' && t.status !== statusFilter) return false;
    return true;
  });

  if (loading) {
    return (
      <div className="animate-pulse">
        <div className="h-8 bg-gray-200 dark:bg-gray-700 rounded w-1/4 mb-6"></div>
        <div className="space-y-4">
          <div className="h-20 bg-gray-100 dark:bg-gray-800 rounded-2xl"></div>
          <div className="h-20 bg-gray-100 dark:bg-gray-800 rounded-2xl"></div>
          <div className="h-20 bg-gray-100 dark:bg-gray-800 rounded-2xl"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <h2 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
          All Tasks 
          <span className="bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300 text-xs px-2.5 py-0.5 rounded-full">{filtered.length}</span>
        </h2>
        <div className="flex gap-3">
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">🔍</span>
            <input
              type="text"
              placeholder="Search tasks..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 pr-4 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white dark:focus:bg-gray-700 transition-all w-56 shadow-sm"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-4 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm transition-all cursor-pointer"
          >
            <option value="all">All Status</option>
            <option value="todo">Todo</option>
            <option value="in_progress">In Progress</option>
          </select>
        </div>
      </div>

      {deleteConfirm && (
        <ConfirmModal
          title="Delete Task"
          message={`Are you sure you want to permanently delete "${deleteConfirm.title}"? This cannot be undone.`}
          confirmText="Delete"
          danger={true}
          onConfirm={() => deleteTask(deleteConfirm.id)}
          onCancel={() => setDeleteConfirm(null)}
        />
      )}

      {filtered.length === 0 ? (
        <div className="text-center py-16 bg-gray-50 dark:bg-gray-800/50 rounded-3xl border border-dashed border-gray-200 dark:border-gray-700">
          <div className="text-5xl mb-4 opacity-50 drop-shadow-sm">📋</div>
          <p className="text-lg font-bold text-gray-900 dark:text-white mb-1">No tasks found</p>
          <p className="text-gray-500 dark:text-gray-400 text-sm">{search ? 'Try a different search term' : 'Create a new task to get started'}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(task => {
            const editing = editingTaskId === task.id;
            const owner = isOwner(task);
            const overdue = isOverdue(task);
            const isCancelled = task.status === 'cancelled';
            const isCompleted = task.status === 'completed';
            return (
              <div key={task.id} className={`p-5 rounded-2xl border transition-all duration-300 ${isCancelled ? 'opacity-60 bg-gray-50 dark:bg-gray-800/50 border-gray-100 dark:border-gray-800' : isCompleted ? 'bg-green-50/30 dark:bg-green-900/10 border-green-100 dark:border-green-900/30' : editing ? 'bg-indigo-50/50 dark:bg-indigo-900/10 border-indigo-200 dark:border-indigo-800' : overdue ? 'bg-red-50/30 dark:bg-red-900/10 border-red-100 dark:border-red-900/50' : 'bg-white dark:bg-gray-800 border-gray-100 dark:border-gray-700 hover:shadow-md hover:-translate-y-0.5'}`}>
                {editing ? (
                  <div className="flex flex-col space-y-4">
                    <div className="flex flex-col sm:flex-row sm:space-x-4 gap-4 sm:gap-0">
                      <div className="flex-1"><label htmlFor={`title-${task.id}`} className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wide">Title</label><input id={`title-${task.id}`} name="title" autoComplete="off" className="w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all dark:text-white" value={editForm.title} onChange={e => setEditForm({...editForm, title: e.target.value})} /></div>
                      <div className="flex-1"><label htmlFor={`due-${task.id}`} className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wide">Due Date</label><input id={`due-${task.id}`} name="due_date" autoComplete="off" type="datetime-local" className="w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all dark:text-white" value={editForm.due_date} onChange={e => setEditForm({...editForm, due_date: e.target.value})} /></div>
                    </div>
                    <div><label htmlFor={`desc-${task.id}`} className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wide">Description</label><textarea id={`desc-${task.id}`} name="description" autoComplete="off" className="w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all dark:text-white" rows="2" value={editForm.description} onChange={e => setEditForm({...editForm, description: e.target.value})} placeholder="Task description..." /></div>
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
                        {statusBadge(task.status)}
                      </div>
                      {task.description && <p className={`text-sm line-clamp-2 mb-3 ${isCancelled || isCompleted ? 'text-gray-400 dark:text-gray-500' : 'text-gray-500 dark:text-gray-400'}`}>{task.description}</p>}
                      <div className="flex flex-wrap items-center gap-5 text-xs font-semibold">
                        <div className={`flex items-center gap-2 px-2 py-1 rounded-lg border ${isCompleted || isCancelled ? 'text-gray-400 dark:text-gray-500 bg-gray-50/50 dark:bg-gray-800/50 border-gray-100 dark:border-gray-800' : 'text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-900/50 border-gray-100 dark:border-gray-700/50'}`}>
                          <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold uppercase ${isCompleted || isCancelled ? 'bg-gray-200 dark:bg-gray-700 text-gray-500' : 'bg-indigo-100 dark:bg-indigo-900 text-indigo-600 dark:text-indigo-400'}`}>{users[task.assigned_to]?.charAt(0) || '?'}</div>
                          <span>{users[task.assigned_to] || task.assigned_to || 'Unassigned'}</span>
                        </div>
                        <div className={`flex items-center gap-1.5 px-2 py-1 rounded-lg ${overdue ? 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 border border-red-100 dark:border-red-900/30' : isCompleted || isCancelled ? 'text-gray-400 dark:text-gray-500 bg-transparent border-transparent' : 'bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/50 text-gray-500 dark:text-gray-400'}`}>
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
                    
                    <div className="flex items-center gap-3 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0 hide-scrollbar mt-3 sm:mt-0">
                      {owner && task.status === 'todo' && (<><button onClick={() => startTask(task.id)} className="px-4 py-2 bg-green-500 text-white rounded-xl text-xs font-bold shadow-sm hover:bg-green-600 hover-elevate transition-all">Start Task</button><button onClick={() => completeTask(task.id)} className="px-4 py-2 bg-indigo-500 text-white rounded-xl text-xs font-bold shadow-sm hover:bg-indigo-600 hover-elevate transition-all">Mark Done</button></>)}
                      {owner && task.status === 'in_progress' && <button onClick={() => completeTask(task.id)} className="px-4 py-2 bg-indigo-500 text-white rounded-xl text-xs font-bold shadow-sm hover:bg-indigo-600 hover-elevate transition-all">Complete</button>}
                      
                      {canManage && (
                        <div className="flex items-center gap-1.5 pl-4 ml-1 border-l border-gray-200 dark:border-gray-700">
                          <button onClick={() => startEdit(task)} className="p-2 bg-gray-50 dark:bg-gray-800 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 text-gray-500 hover:text-indigo-600 dark:hover:text-indigo-400 rounded-lg transition-all" title="Edit">✏️</button>
                          {(isAdmin || owner) && (
                            transferTaskId === task.id ? (
                              <div className="flex items-center space-x-2 bg-white dark:bg-gray-900 p-1.5 rounded-xl border border-indigo-200 dark:border-indigo-700 shadow-sm"><select value={transferTo} onChange={e => setTransferTo(e.target.value)} className="bg-transparent text-xs font-medium outline-none dark:text-white px-1"><option value="">Select</option>{transferList.filter(u => u.id !== task.assigned_to).map(u => <option key={u.id} value={u.id}>{u.username}</option>)}</select><button onClick={transferTask} className="px-2 py-1 bg-indigo-50 text-indigo-600 rounded text-xs font-bold hover:bg-indigo-100">Go</button><button onClick={() => setTransferTaskId(null)} className="px-2 py-1 text-gray-400 hover:text-gray-600 text-xs">✕</button></div>
                            ) : <button onClick={() => setTransferTaskId(task.id)} className="p-2 bg-gray-50 dark:bg-gray-800 hover:bg-amber-50 dark:hover:bg-amber-900/30 text-gray-500 hover:text-amber-600 dark:hover:text-amber-400 rounded-lg transition-all" title="Transfer">🔄</button>
                          )}
                          {owner && <button onClick={() => cancelTask(task.id)} className="p-2 bg-gray-50 dark:bg-gray-800 hover:bg-red-50 dark:hover:bg-red-900/30 text-gray-500 hover:text-red-600 rounded-lg transition-all" title="Cancel">🚫</button>}
                          {isAdmin && <button onClick={() => setDeleteConfirm(task)} className="p-2 bg-gray-50 dark:bg-gray-800 hover:bg-red-50 dark:hover:bg-red-900/30 text-gray-500 hover:text-red-600 rounded-lg transition-all" title="Delete">🗑️</button>}
                        </div>
                      )}
                    </div>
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