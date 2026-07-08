import { useState, useEffect } from 'react';
import API from '../api';
import { useAuth } from '../contexts/AuthContext';
import Skeleton from './Skeleton';
import { showError } from '../utils/toast';

export default function AdminReport({ refreshKey }) {
  const { user } = useAuth();
  const [staffList, setStaffList] = useState([]);
  const [selectedStaff, setSelectedStaff] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);

  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    const fetchInitialData = async () => {
      try {
        const [usersRes, tasksRes] = await Promise.all([
          API.get('/users'),
          API.get('/tasks/report/all'),
        ]);
        const staff = usersRes.data.filter(u => u.role === 'staff');
        setStaffList(staff);
        setTasks(Array.isArray(tasksRes.data) ? tasksRes.data : []);
      } catch (err) {
        showError('Failed to load report data');
      }
      setLoading(false);
    };
    fetchInitialData();
  }, []);

  useEffect(() => {
    if (!refreshKey) return;
    API.get('/tasks/report/all')
      .then(res => setTasks(Array.isArray(res.data) ? res.data : []))
      .catch(() => {});
  }, [refreshKey]);

  const deleteTask = async (taskId) => {
    if (!isAdmin) return;
    try {
      await API.delete(`/tasks/${taskId}`);
      setTasks(prev => prev.filter(t => t.id !== taskId));
    } catch (err) {
      showError('Delete failed');
    }
  };

  const filteredTasks = selectedStaff
    ? tasks.filter(t => t.assigned_to === selectedStaff)
    : tasks;

  const completed = filteredTasks.filter(t => t.status === 'completed');
  const onTimeCount = completed.filter(t => t.on_time).length;
  const delayedCount = completed.filter(t => !t.on_time).length;

  const getDelayInfo = (task) => {
    if (!task.due_date || !task.completed_at) return { text: '—', color: '' };
    const due = new Date(task.due_date);
    const completedDate = new Date(task.completed_at);
    const diffMs = completedDate - due;
    const diffMin = Math.round(diffMs / 60000);
    if (diffMin > 0) {
      return { text: `+${diffMin} min late`, color: 'text-red-600 font-semibold' };
    } else if (diffMin < 0) {
      return { text: `${diffMin} min early`, color: 'text-green-600 font-semibold' };
    }
    return { text: 'On time', color: 'text-green-600 font-semibold' };
  };

  const getUserName = (task) => task.assigned_to_username || task.assigned_to || '—';
  const getCompletedByName = (task) => task.completed_by_username || task.completed_by || '—';

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <div className="flex flex-col md:flex-row gap-6 animate-fade-in">
      {/* SIDEBAR */}
      <div className="w-full md:w-1/3 lg:w-1/4 bg-white dark:bg-gray-800 rounded-3xl border border-gray-100 dark:border-gray-700 shadow-sm overflow-hidden flex flex-col max-h-[800px] flex-shrink-0">
        <div className="p-5 border-b border-gray-100 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-900/30">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <span className="p-2 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-xl">👥</span> 
            Staff Directory
          </h2>
        </div>
        <div className="divide-y divide-gray-100 dark:divide-gray-700/50 overflow-y-auto custom-scrollbar flex-1">
          <div
            onClick={() => setSelectedStaff(null)}
            className={`px-5 py-4 hover:bg-gray-50 dark:hover:bg-gray-700/30 cursor-pointer flex items-center gap-4 transition-all ${
              selectedStaff === null ? 'bg-indigo-50/80 dark:bg-indigo-900/20 border-l-4 border-indigo-500' : 'border-l-4 border-transparent'
            }`}
          >
            <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-gray-300 to-gray-400 dark:from-gray-600 dark:to-gray-700 text-white flex items-center justify-center text-sm font-bold uppercase shadow-sm">
              ALL
            </span>
            <p className={`text-sm font-bold ${selectedStaff === null ? 'text-indigo-700 dark:text-indigo-300' : 'text-gray-900 dark:text-white'}`}>All Staff</p>
          </div>
          {staffList.map(s => (
            <div
              key={s.id}
              onClick={() => setSelectedStaff(s.id)}
              className={`px-5 py-4 hover:bg-gray-50 dark:hover:bg-gray-700/30 cursor-pointer flex items-center gap-4 transition-all ${
                selectedStaff === s.id ? 'bg-indigo-50/80 dark:bg-indigo-900/20 border-l-4 border-indigo-500' : 'border-l-4 border-transparent'
              }`}
            >
              <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-400 to-purple-500 text-white flex items-center justify-center text-sm font-bold uppercase shadow-md">
                {s.username[0]}
              </span>
              <p className={`text-sm font-bold truncate ${selectedStaff === s.id ? 'text-indigo-700 dark:text-indigo-300' : 'text-gray-900 dark:text-white'}`}>{s.username}</p>
            </div>
          ))}
        </div>
      </div>

      {/* MAIN PANEL */}
      <div className="flex-1 bg-white dark:bg-gray-800 rounded-3xl border border-gray-100 dark:border-gray-700 shadow-sm p-6 sm:p-8 flex flex-col max-h-[800px]">
        <div className="mb-8 pb-6 border-b border-gray-100 dark:border-gray-700">
          <h3 className="text-3xl font-extrabold text-gray-900 dark:text-white tracking-tight flex items-center gap-3">
            {selectedStaff ? (
              <>
                <span className="w-12 h-12 rounded-xl bg-gradient-to-br from-indigo-400 to-purple-500 text-white flex items-center justify-center text-xl font-bold shadow-md">
                  {staffList.find(s => s.id === selectedStaff)?.username[0]}
                </span>
                {staffList.find(s => s.id === selectedStaff)?.username}
              </>
            ) : 'All Staff'}
          </h3>
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mt-2 ml-[60px]">
            {selectedStaff ? 'Individual Performance Report' : 'Aggregate Performance Overview'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mb-8">
          <div className="bg-gray-50/50 dark:bg-gray-900/30 border border-gray-100 dark:border-gray-700 rounded-2xl p-5 shadow-sm hover:shadow-md transition-shadow">
            <p className="text-xs font-bold text-gray-500 dark:text-gray-400 mb-2 uppercase tracking-wide">Total Completed</p>
            <p className="text-4xl font-extrabold text-gray-900 dark:text-white">{completed.length}</p>
          </div>
          <div className="bg-green-50/50 dark:bg-green-900/10 border border-green-100 dark:border-green-900/30 rounded-2xl p-5 shadow-sm hover:shadow-md transition-shadow">
            <p className="text-xs font-bold text-green-600 dark:text-green-400 mb-2 uppercase tracking-wide">On Time</p>
            <p className="text-4xl font-extrabold text-green-700 dark:text-green-300">{onTimeCount}</p>
          </div>
          <div className="bg-red-50/50 dark:bg-red-900/10 border border-red-100 dark:border-red-900/30 rounded-2xl p-5 shadow-sm hover:shadow-md transition-shadow">
            <p className="text-xs font-bold text-red-600 dark:text-red-400 mb-2 uppercase tracking-wide">Delayed</p>
            <p className="text-4xl font-extrabold text-red-700 dark:text-red-300">{delayedCount}</p>
          </div>
        </div>

        <div className="flex-1 overflow-hidden flex flex-col">
          <div className="flex justify-between items-end mb-4">
            <h4 className="font-bold text-gray-900 dark:text-white text-lg flex items-center gap-2">
              <span className="p-1.5 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-lg">📋</span>
              All Tasks
              <span className="text-sm font-semibold text-gray-400 dark:text-gray-500 bg-gray-100 dark:bg-gray-700 px-2 py-0.5 rounded-full">{filteredTasks.length}</span>
            </h4>
          </div>
          <div className="overflow-x-auto overflow-y-auto custom-scrollbar border border-gray-100 dark:border-gray-700 rounded-2xl shadow-sm">
            <table className="w-full border-collapse">
              <thead className="sticky top-0 bg-gray-50 dark:bg-gray-900/80 backdrop-blur-sm z-10 border-b border-gray-200 dark:border-gray-700">
                <tr className="text-left">
                  <th className="p-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Title</th>
                  <th className="p-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Assigned To</th>
                  <th className="p-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Assigned By</th>
                  <th className="p-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Status</th>
                  <th className="p-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Due Date</th>
                  <th className="p-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Completed</th>
                  <th className="p-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Performance</th>
                  {isAdmin && <th className="p-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-700/50 bg-white dark:bg-gray-800">
                {filteredTasks.length === 0 ? (
                  <tr>
                    <td colSpan={isAdmin ? 8 : 7} className="p-8 text-center text-gray-400 dark:text-gray-500 italic">
                      No tasks found.
                    </td>
                  </tr>
                ) : (
                  filteredTasks.map(task => {
                    const delayInfo = getDelayInfo(task);
                    const rowBg =
                      task.status === 'completed' && task.on_time === false
                        ? 'bg-red-50/30 dark:bg-red-900/10'
                        : task.status === 'completed' && task.on_time === true
                        ? 'bg-green-50/30 dark:bg-green-900/10'
                        : '';
                    return (
                      <tr key={task.id} className={`hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors ${rowBg}`}>
                        <td className="p-4 text-sm font-bold text-gray-900 dark:text-white max-w-xs">
                          <div className="truncate" title={task.title}>{task.title}</div>
                        </td>
                        <td className="p-4 text-sm font-medium text-gray-600 dark:text-gray-300">
                          {getUserName(task)}
                        </td>
                        <td className="p-4 text-sm font-medium text-gray-600 dark:text-gray-300">
                          {task.created_by_username || 'System'}
                        </td>
                        <td className="p-4">
                          <span
                            className={`inline-flex px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                              task.status === 'completed'
                                ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400'
                                : task.status === 'in_progress'
                                ? 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400'
                                : task.status === 'cancelled'
                                ? 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400'
                                : 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400'
                            }`}
                          >
                            {task.status.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="p-4 text-xs font-medium text-gray-600 dark:text-gray-400 whitespace-nowrap">
                          {task.due_date ? new Date(task.due_date).toLocaleString() : '—'}
                        </td>
                        <td className="p-4 text-xs font-medium text-gray-600 dark:text-gray-400 whitespace-nowrap">
                          {task.completed_at ? new Date(task.completed_at).toLocaleString() : '—'}
                        </td>
                        <td className={`p-4 text-xs whitespace-nowrap ${delayInfo.color}`}>
                          {task.status === 'completed' ? (
                            <span className="flex items-center gap-1.5">
                              {task.on_time ? '⏱️' : '⚠️'} {delayInfo.text}
                            </span>
                          ) : '—'}
                        </td>
                        {isAdmin && (
                          <td className="p-4">
                            <button
                              onClick={() => deleteTask(task.id)}
                              className="text-gray-400 hover:text-red-600 dark:hover:text-red-400 p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors shadow-sm"
                              title="Delete Task"
                            >
                              <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" /></svg>
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}