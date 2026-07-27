import { useState, useEffect } from 'react';
import API from '../api';

export default function Reports() {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dateRange, setDateRange] = useState('all');

  useEffect(() => { API.get('/tasks/report/all').then(res => setTasks(res.data||[])).finally(()=>setLoading(false)); }, []);

  const now = new Date();
  const filtered = tasks.filter(t => {
    if (!t.completed_at) return false;
    const d = new Date(t.completed_at);
    if (dateRange==='7d') return (now - d)/86400000 <= 7;
    if (dateRange==='30d') return (now - d)/86400000 <= 30;
    return true;
  });

  const onTime = filtered.filter(t => t.on_time===true).length;
  const delayed = filtered.filter(t => t.on_time===false).length;
  const total = filtered.length;
  const rate = total ? Math.round((onTime/total)*100) : 0;

  if (loading) return <div className="glass rounded-3xl p-20 flex justify-center"><svg className="w-8 h-8 animate-spin text-indigo-400" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path></svg></div>;

  return (
    <div className="space-y-8 animate-fade-in">
      <div className="flex gap-2">
        {[{key:'7d',label:'7 Days'},{key:'30d',label:'30 Days'},{key:'all',label:'All Time'}].map(f => (
          <button key={f.key} onClick={() => setDateRange(f.key)} className={`px-5 py-2 rounded-xl text-sm font-bold ${dateRange===f.key ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/30' : 'glass text-gray-500 hover:text-gray-300'}`}>{f.label}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
        {[ {label:'Total Completed',value:total,icon:'✓',color:'text-blue-400'}, {label:'On Time',value:onTime,icon:'⏱',color:'text-emerald-400'}, {label:'Delayed',value:delayed,icon:'⚠',color:'text-rose-400'}, {label:'Success Rate',value:`${rate}%`,icon:'📊',color:'text-amber-400'} ].map((s,i) => (
          <div key={i} className="glass rounded-3xl p-6 relative overflow-hidden">
            <div className={`absolute top-0 right-0 w-32 h-32 opacity-10 rounded-full blur-2xl ${s.color} bg-current`}></div>
            <span className="text-2xl mb-2 block">{s.icon}</span>
            <p className="text-xs font-bold text-gray-400 uppercase mb-1">{s.label}</p>
            <p className={`text-3xl font-extrabold ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>
      {/* CSS Bar Chart */}
      <div className="glass rounded-3xl p-8">
        <h3 className="text-lg font-bold text-white mb-6">Team Performance</h3>
        {filtered.length === 0 ? (
          <p className="text-sm text-gray-500">No completed tasks in this range yet.</p>
        ) : (
        <div className="space-y-4">
          {Object.entries(filtered.reduce((acc, t) => {
            const name = t.assigned_to_username || 'Unassigned';
            if (!acc[name]) acc[name] = { total: 0, onTime: 0 };
            acc[name].total++;
            if (t.on_time) acc[name].onTime++;
            return acc;
          }, {})).map(([name, data]) => (
            <div key={name} className="flex items-center gap-4">
              <div className="w-24 text-sm text-gray-400 truncate">{name}</div>
              <div className="flex-1 h-5 bg-white/[0.02] rounded-full overflow-hidden">
                <div className="h-full bg-gradient-to-r from-indigo-500 to-purple-500 rounded-full transition-all duration-500" style={{ width: `${(data.onTime/data.total)*100}%` }}></div>
              </div>
              <span className="text-sm text-gray-500">{data.onTime}/{data.total}</span>
            </div>
          ))}
        </div>
        )}
      </div>
      {/* History Table */}
      <div className="glass rounded-3xl overflow-hidden">
        <div className="px-8 py-6 border-b border-white/[0.05] bg-white/[0.01]"><h3 className="text-lg font-bold text-white">Mission History</h3></div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead><tr className="border-b border-white/[0.05]"><th className="px-8 py-5 text-xs font-bold uppercase text-gray-500">Task</th><th className="px-8 py-5 text-xs font-bold uppercase text-gray-500">Assigned To</th><th className="px-8 py-5 text-xs font-bold uppercase text-gray-500">Completed</th><th className="px-8 py-5 text-xs font-bold uppercase text-gray-500">Performance</th></tr></thead>
            <tbody className="divide-y divide-white/[0.05]">
              {filtered.length===0 ? <tr><td colSpan={4} className="px-8 py-12 text-center text-sm font-medium text-gray-500">No data available</td></tr> :
                filtered.map(t => (
                  <tr key={t.id} className="glass-hover">
                    <td className="px-8 py-5 text-sm font-bold text-white">{t.title}</td>
                    <td className="px-8 py-5 text-sm font-medium text-gray-400">
                      <span className="inline-flex items-center gap-2"><span className="w-6 h-6 rounded-full bg-white/[0.05] flex items-center justify-center text-[10px] font-bold">{t.assigned_to_username?.charAt(0)||'U'}</span>{t.assigned_to_username||'Unassigned'}</span>
                    </td>
                    <td className="px-8 py-5 text-sm text-gray-500">{new Date(t.completed_at).toLocaleDateString()}</td>
                    <td className="px-8 py-5">
                      {t.on_time===true ? <span className="px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-xs font-bold uppercase">On Time</span> :
                       t.on_time===false ? <span className="px-3 py-1 rounded-full bg-rose-500/10 text-rose-400 border border-rose-500/20 text-xs font-bold uppercase">Delayed</span> :
                       <span className="px-3 py-1 rounded-full bg-white/[0.05] text-gray-400 border border-white/[0.05] text-xs font-bold uppercase">N/A</span>}
                    </td>
                  </tr>
                ))
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}