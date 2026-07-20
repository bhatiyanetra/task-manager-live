import { useState, useEffect } from 'react';
import API from '../api';

export default function AdminTeamManagement() {
  const [teams, setTeams] = useState([]);
  useEffect(() => { API.get('/teams').then(res => setTeams(res.data||[])).catch(()=>{}); }, []);

  return (
    <div className="space-y-6 animate-fade-in">
      <h2 className="text-xl font-bold text-white">Squads</h2>
      {teams.length===0 ? (
        <div className="glass rounded-3xl p-12 text-center border-dashed">
          <span className="text-4xl opacity-50 block mb-4">👥</span>
          <p className="text-gray-400 font-medium">No teams configured</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {teams.map(t => (
            <div key={t.id} className="glass rounded-3xl p-6 min-h-[160px] flex flex-col justify-between hover:border-white/[0.08] transition-all">
              <div>
                <h3 className="text-lg font-bold text-white mb-2">{t.name}</h3>
                <div className="flex items-center gap-2 text-sm text-gray-400">
                  <div className="flex -space-x-2">
                    {Array.from({ length: Math.min(t.member_count||0, 4) }).map((_,i) => (
                      <div key={i} className="w-8 h-8 rounded-full bg-white/[0.05] border-2 border-[#0a0d14] flex items-center justify-center text-xs text-white font-bold">{String.fromCharCode(65+i)}</div>
                    ))}
                  </div>
                  <span>{t.member_count||0} Members</span>
                </div>
              </div>
              <button className="mt-4 text-sm font-bold text-indigo-400 hover:text-indigo-300 transition-colors">View Details →</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}