import { useState, useEffect } from 'react';
import API from '../api';
import { toast } from 'react-hot-toast';
import ConfirmModal from './ConfirmModal';

export default function AdminTeamManagement({ refreshKey }) {
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [allUsers, setAllUsers] = useState([]);

  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newMembers, setNewMembers] = useState(() => new Set());
  const [creating, setCreating] = useState(false);

  const [expandedId, setExpandedId] = useState(null);
  const [expandedData, setExpandedData] = useState(null);
  const [expandLoading, setExpandLoading] = useState(false);
  const [addMemberId, setAddMemberId] = useState('');
  const [memberBusy, setMemberBusy] = useState(false);

  const [pendingDeleteTeam, setPendingDeleteTeam] = useState(null);
  const [pendingRemoveMember, setPendingRemoveMember] = useState(null);

  useEffect(() => { fetchTeams(); }, [refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { API.get('/users/limited').then(r => setAllUsers(r.data || [])).catch(() => {}); }, []);

  const fetchTeams = async () => {
    try { const res = await API.get('/teams'); setTeams(res.data || []); }
    catch (err) { toast.error('Failed to load teams'); }
    finally { setLoading(false); }
  };

  const toggleNewMember = (id) => {
    setNewMembers(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  };

  const createTeam = async (e) => {
    e.preventDefault();
    if (!newName.trim() || creating) return;
    setCreating(true);
    try {
      await API.post('/teams', { name: newName.trim(), description: newDesc.trim() || null, members: Array.from(newMembers) });
      toast.success('Team created');
      setNewName(''); setNewDesc(''); setNewMembers(new Set()); setShowCreate(false);
      fetchTeams();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to create team');
    } finally {
      setCreating(false);
    }
  };

  const confirmDeleteTeam = async () => {
    const id = pendingDeleteTeam;
    setPendingDeleteTeam(null);
    try {
      await API.delete(`/teams/${id}`);
      toast.success('Team deleted');
      if (expandedId === id) { setExpandedId(null); setExpandedData(null); }
      fetchTeams();
    } catch (err) {
      toast.error('Failed to delete team');
    }
  };

  const toggleExpand = async (teamId) => {
    if (expandedId === teamId) { setExpandedId(null); setExpandedData(null); return; }
    setExpandedId(teamId);
    setExpandedData(null);
    setExpandLoading(true);
    try {
      const res = await API.get(`/teams/${teamId}`);
      setExpandedData(res.data);
    } catch (err) {
      toast.error('Failed to load team details');
      setExpandedId(null);
    } finally {
      setExpandLoading(false);
    }
  };

  const addMember = async () => {
    if (!addMemberId || memberBusy) return;
    setMemberBusy(true);
    try {
      await API.post(`/teams/${expandedId}/members`, { userId: addMemberId });
      const res = await API.get(`/teams/${expandedId}`);
      setExpandedData(res.data);
      setAddMemberId('');
      fetchTeams();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to add member');
    } finally {
      setMemberBusy(false);
    }
  };

  const confirmRemoveMember = async () => {
    const userId = pendingRemoveMember;
    setPendingRemoveMember(null);
    try {
      await API.delete(`/teams/${expandedId}/members/${userId}`);
      const res = await API.get(`/teams/${expandedId}`);
      setExpandedData(res.data);
      fetchTeams();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to remove member');
    }
  };

  const memberIdsInExpanded = new Set((expandedData?.members || []).map(m => m.id));
  const addableUsers = allUsers.filter(u => !memberIdsInExpanded.has(u.id));

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-white">Squads</h2>
        <button onClick={() => setShowCreate(!showCreate)} className="bg-gradient-to-r from-indigo-500 to-purple-500 hover:from-indigo-400 hover:to-purple-400 text-white px-5 py-2.5 rounded-xl font-bold text-sm shadow-[0_0_20px_rgba(99,102,241,0.3)] transition-all">
          {showCreate ? 'Cancel' : '+ New Squad'}
        </button>
      </div>

      {showCreate && (
        <form onSubmit={createTeam} className="glass rounded-3xl p-6 space-y-4 animate-slide-up">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-gray-500">Squad Name</label>
              <input required disabled={creating} autoFocus value={newName} onChange={e => setNewName(e.target.value)} className="glass-input w-full" />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-gray-500">Description (optional)</label>
              <input disabled={creating} value={newDesc} onChange={e => setNewDesc(e.target.value)} className="glass-input w-full" />
            </div>
          </div>
          {allUsers.length > 0 && (
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-gray-500">Initial Members</label>
              <div className="flex flex-wrap gap-2 p-3 glass rounded-xl max-h-40 overflow-y-auto custom-scrollbar">
                {allUsers.map(u => (
                  <button type="button" key={u.id} onClick={() => toggleNewMember(u.id)} className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${newMembers.has(u.id) ? 'bg-indigo-500/20 text-indigo-400 border-indigo-500/30' : 'bg-white/[0.02] text-gray-400 border-white/[0.05] hover:border-white/[0.1]'}`}>
                    {u.username}
                  </button>
                ))}
              </div>
            </div>
          )}
          <button type="submit" disabled={creating} className="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-2.5 rounded-xl font-bold text-sm transition-all disabled:opacity-50">
            {creating ? 'Creating...' : 'Create Squad'}
          </button>
        </form>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {Array(3).fill(0).map((_, i) => <div key={i} className="glass rounded-3xl h-40 animate-pulse bg-gradient-to-r from-white/[0.02] via-white/[0.05] to-white/[0.02]" />)}
        </div>
      ) : teams.length === 0 ? (
        <div className="glass rounded-3xl p-12 text-center border border-dashed border-white/[0.08]">
          <span className="text-4xl opacity-50 block mb-4">👥</span>
          <p className="text-gray-400 font-medium">No teams configured</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 items-start">
          {teams.map(t => {
            const isOpen = expandedId === t.id;
            return (
              <div key={t.id} className={`glass rounded-3xl p-6 flex flex-col justify-between hover:border-white/[0.08] transition-all ${isOpen ? 'xl:col-span-3 md:col-span-2' : 'min-h-[160px]'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-bold text-white mb-2">{t.name}</h3>
                    {t.description && <p className="text-sm text-gray-500 mb-2">{t.description}</p>}
                    <div className="flex items-center gap-2 text-sm text-gray-400">
                      <div className="flex -space-x-2">
                        {Array.from({ length: Math.min(t.member_count || 0, 4) }).map((_, i) => (
                          <div key={i} className="w-8 h-8 rounded-full bg-white/[0.05] border-2 border-[#0a0d14] flex items-center justify-center text-xs text-white font-bold">{String.fromCharCode(65 + i)}</div>
                        ))}
                      </div>
                      <span>{t.member_count || 0} Members</span>
                    </div>
                  </div>
                  <button onClick={() => setPendingDeleteTeam(t.id)} aria-label="Delete team" className="text-gray-500 hover:text-rose-500 p-1 flex-shrink-0"><svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg></button>
                </div>

                {isOpen ? (
                  <div className="mt-6 pt-6 border-t border-white/[0.05] animate-fade-in">
                    {expandLoading ? (
                      <div className="flex justify-center py-6"><svg className="w-6 h-6 animate-spin text-indigo-400" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path></svg></div>
                    ) : (
                      <>
                        <div className="space-y-2 mb-4">
                          {(expandedData?.members || []).length === 0 ? (
                            <p className="text-sm text-gray-500">No members yet.</p>
                          ) : expandedData.members.map(m => (
                            <div key={m.id} className="flex items-center justify-between glass rounded-xl px-4 py-2.5">
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-8 h-8 rounded-full bg-white/[0.05] flex items-center justify-center text-xs font-bold text-white flex-shrink-0">{m.username?.charAt(0)?.toUpperCase()}</div>
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-white truncate">{m.username}</p>
                                  <p className="text-xs text-gray-500 truncate">{m.role?.replace('_', ' ')}</p>
                                </div>
                              </div>
                              <button onClick={() => setPendingRemoveMember(m.id)} className="text-xs font-bold text-rose-400 hover:text-rose-300 flex-shrink-0 ml-2">Remove</button>
                            </div>
                          ))}
                        </div>
                        {addableUsers.length > 0 && (
                          <div className="flex gap-2">
                            <select value={addMemberId} onChange={e => setAddMemberId(e.target.value)} className="glass-input flex-1">
                              <option value="" className="bg-[#0f121b]">Add a member...</option>
                              {addableUsers.map(u => <option key={u.id} value={u.id} className="bg-[#0f121b]">{u.username}</option>)}
                            </select>
                            <button onClick={addMember} disabled={!addMemberId || memberBusy} className="px-4 py-2 rounded-xl bg-indigo-500/20 text-indigo-400 text-sm font-bold hover:bg-indigo-500/30 disabled:opacity-50 flex-shrink-0">Add</button>
                          </div>
                        )}
                      </>
                    )}
                    <button onClick={() => toggleExpand(t.id)} className="mt-4 text-sm font-bold text-gray-500 hover:text-gray-300 transition-colors">Collapse ↑</button>
                  </div>
                ) : (
                  <button onClick={() => toggleExpand(t.id)} className="mt-4 text-sm font-bold text-indigo-400 hover:text-indigo-300 transition-colors self-start">View Details →</button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {pendingDeleteTeam && (
        <ConfirmModal
          title="Delete squad"
          message="This deletes the team and its shared chat. Existing tasks will be unassigned from it. This can't be undone."
          confirmText="Delete"
          danger
          onConfirm={confirmDeleteTeam}
          onCancel={() => setPendingDeleteTeam(null)}
        />
      )}
      {pendingRemoveMember && (
        <ConfirmModal
          title="Remove member"
          message="They'll lose access to this squad's tasks and chat."
          confirmText="Remove"
          danger
          onConfirm={confirmRemoveMember}
          onCancel={() => setPendingRemoveMember(null)}
        />
      )}
    </div>
  );
}
