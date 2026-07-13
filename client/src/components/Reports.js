import { useState, useEffect } from 'react';
import API from '../api';

export default function Reports() {
  const [stats, setStats] = useState({ overall: { on_time: 0, delayed: 0, total: 0 }, byUser: [] });
  const [tasks, setTasks] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchReports = async () => {
      try {
        const [statsRes, tasksRes] = await Promise.all([
          API.get('/tasks/report'),
          API.get('/tasks/report/all')
        ]);
        setStats(statsRes.data);
        
        // Filter out active tasks so the report only shows historical completed tasks
        setTasks(tasksRes.data.filter(t => t.status === 'completed'));
      } catch (err) {
        console.error('Failed to load reports', err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchReports();
  }, []);

  if (isLoading) {
    return <div className="flex justify-center p-20"><div className="animate-spin h-10 w-10 border-4 border-indigo-500 rounded-full border-t-transparent"></div></div>;
  }

  return (
    <div className="space-y-8 animate-fade-in relative z-10 max-w-6xl mx-auto">
      
      {/* 1. TOP METRICS ROW */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="backdrop-blur-xl bg-white/[0.02] border border-white/[0.05] rounded-3xl p-6 relative overflow-hidden shadow-[0_0_30px_rgba(0,0,0,0.2)]">
          <div className="absolute top-0 right-0 w-32 h-32 bg-blue-500/10 rounded-full blur-2xl"></div>
          <p className="text-gray-400 text-xs font-bold uppercase tracking-widest mb-1">Total Completed</p>
          <p className="text-4xl font-extrabold text-white">{stats.overall.total || 0}</p>
        </div>
        
        <div className="backdrop-blur-xl bg-white/[0.02] border border-white/[0.05] rounded-3xl p-6 relative overflow-hidden shadow-[0_0_30px_rgba(0,0,0,0.2)]">
          <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/10 rounded-full blur-2xl"></div>
          <p className="text-emerald-400/80 text-xs font-bold uppercase tracking-widest mb-1">Completed On Time</p>
          <p className="text-4xl font-extrabold text-white">{stats.overall.on_time || 0}</p>
        </div>

        <div className="backdrop-blur-xl bg-white/[0.02] border border-white/[0.05] rounded-3xl p-6 relative overflow-hidden shadow-[0_0_30px_rgba(0,0,0,0.2)]">
          <div className="absolute top-0 right-0 w-32 h-32 bg-rose-500/10 rounded-full blur-2xl"></div>
          <p className="text-rose-400/80 text-xs font-bold uppercase tracking-widest mb-1">Completed Late</p>
          <p className="text-4xl font-extrabold text-white">{stats.overall.delayed || 0}</p>
        </div>
      </div>

      {/* 2. DETAILED REPORT TABLE */}
      <div className="backdrop-blur-xl bg-white/[0.02] border border-white/[0.05] rounded-3xl overflow-hidden shadow-[0_0_40px_rgba(0,0,0,0.3)]">
        <div className="px-8 py-6 border-b border-white/[0.05] flex justify-between items-center bg-white/[0.01]">
          <h3 className="text-xl font-bold text-white tracking-tight">Task Completion History</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-white/[0.02] border-b border-white/[0.05]">
                <th className="px-8 py-5 text-xs font-bold text-gray-400 uppercase tracking-widest">Task Title</th>
                <th className="px-8 py-5 text-xs font-bold text-gray-400 uppercase tracking-widest">Assigned To</th>
                <th className="px-8 py-5 text-xs font-bold text-gray-400 uppercase tracking-widest">Completed By</th>
                <th className="px-8 py-5 text-xs font-bold text-gray-400 uppercase tracking-widest text-center">Performance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {tasks.map(task => (
                <tr key={task.id} className="hover:bg-white/[0.02] transition-colors">
                  <td className="px-8 py-5">
                    <div className="text-sm font-bold text-gray-200">{task.title}</div>
                    <div className="text-xs text-gray-500 mt-1">
                      Completed: {new Date(task.completed_at).toLocaleDateString()}
                    </div>
                  </td>
                  <td className="px-8 py-5 text-sm text-gray-400">
                    {task.assigned_to_username || 'Unassigned'}
                  </td>
                  <td className="px-8 py-5 text-sm text-gray-400">
                    {task.completed_by_username || 'System'}
                  </td>
                  <td className="px-8 py-5 text-center">
                    {task.on_time === true && (
                      <span className="inline-flex px-3 py-1 rounded-lg text-xs font-bold tracking-wide bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        ON TIME
                      </span>
                    )}
                    {task.on_time === false && (
                      <span className="inline-flex px-3 py-1 rounded-lg text-xs font-bold tracking-wide bg-rose-500/10 text-rose-400 border border-rose-500/20">
                        DELAYED
                      </span>
                    )}
                    {task.on_time === null && (
                      <span className="inline-flex px-3 py-1 rounded-lg text-xs font-bold tracking-wide bg-gray-500/10 text-gray-400 border border-gray-500/20">
                        NO ESTIMATE
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {tasks.length === 0 && (
                <tr>
                  <td colSpan="4" className="px-8 py-16 text-center text-gray-500 font-medium">No completed tasks history available yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
}