import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import API from '../api';

export default function AdminTeamManagement({ teamRefreshKey }) {
  const { permissions, user } = useAuth();
  const canManage = user?.role === 'admin' || permissions?.can_teams;
  const isAdmin = user?.role === 'admin';

  const [teams, setTeams] = useState([]);
  const [newTeam, setNewTeam] = useState({ name: '', description: '' });
  const [selectedMembers, setSelectedMembers] = useState([]);
  const [allUsers, setAllUsers] = useState([]);
  const [selectedTeam, setSelectedTeam] = useState(null);
  const [members, setMembers] = useState([]);
  const [addUserId, setAddUserId] = useState('');
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [isEditing, setIsEditing] = useState(false);

  const fetchTeams = async () => {
    try {
      const res = await API.get('/teams');
      setTeams(Array.isArray(res.data) ? res.data : []);
    } catch (err) { setTeams([]); }
  };

  const fetchUsers = async () => {
    try {
      const endpoint = isAdmin ? '/users' : '/users/limited';
      const res = await API.get(endpoint);
      setAllUsers(Array.isArray(res.data) ? res.data : []);
    } catch (err) { setAllUsers([]); }
  };

  useEffect(() => {
    fetchTeams();
    fetchUsers();
  }, []);

  useEffect(() => {
    if (teamRefreshKey) fetchTeams();
  }, [teamRefreshKey]);

  const handleCreateTeam = async (e) => {
    e.preventDefault();
    try {
      await API.post('/teams', {
        name: newTeam.name,
        description: newTeam.description,
        members: selectedMembers
      });
      setNewTeam({ name: '', description: '' });
      setSelectedMembers([]);
      fetchTeams();
    } catch (err) { /* silent */ }
  };

  const toggleMemberSelect = (userId) => {
    setSelectedMembers(prev =>
      prev.includes(userId) ? prev.filter(id => id !== userId) : [...prev, userId]
    );
  };

  const selectTeam = async (teamId) => {
    try {
      const res = await API.get(`/teams/${teamId}`);
      setSelectedTeam(res.data.team);
      setMembers(Array.isArray(res.data.members) ? res.data.members : []);
      setEditName(res.data.team.name);
      setEditDescription(res.data.team.description || '');
      setIsEditing(false);
      setAddUserId('');
    } catch (err) { /* silent */ }
  };

  const quickEditTeam = async (teamId) => {
    await selectTeam(teamId);
    setIsEditing(true);
  };

  const handleUpdateTeam = async (e) => {
    e.preventDefault();
    try {
      await API.put(`/teams/${selectedTeam.id}`, { name: editName, description: editDescription });
      const res = await API.get(`/teams/${selectedTeam.id}`);
      setSelectedTeam(res.data.team);
      setMembers(Array.isArray(res.data.members) ? res.data.members : []);
      setIsEditing(false);
      fetchTeams();
    } catch (err) { /* silent */ }
  };

  const addMember = async () => {
    if (!addUserId) return;
    try {
      await API.post(`/teams/${selectedTeam.id}/members`, { userId: addUserId });
      const res = await API.get(`/teams/${selectedTeam.id}`);
      setMembers(Array.isArray(res.data.members) ? res.data.members : []);
      setAddUserId('');
    } catch (err) { /* silent */ }
  };

  const removeMember = async (userId) => {
    try {
      await API.delete(`/teams/${selectedTeam.id}/members/${userId}`);
      const res = await API.get(`/teams/${selectedTeam.id}`);
      setMembers(Array.isArray(res.data.members) ? res.data.members : []);
    } catch (err) { /* silent */ }
  };

  const deleteTeam = async (teamId) => {
    try {
      await API.delete(`/teams/${teamId}`);
      setSelectedTeam(null);
      fetchTeams();
    } catch (err) { /* silent */ }
  };

  return (
    <div className="flex flex-col md:flex-row gap-6 animate-fade-in">
      {/* ---------- SIDEBAR: Teams list ---------- */}
      <div className="w-full md:w-1/3 lg:w-1/4 bg-white dark:bg-gray-800 rounded-3xl border border-gray-100 dark:border-gray-700 shadow-sm overflow-hidden flex flex-col max-h-[800px]">
        <div className="p-5 border-b border-gray-100 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-900/30">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <span className="p-2 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-xl">🛡️</span> 
            Teams
          </h2>
        </div>
        
        {canManage && (
          <div className="p-5 border-b border-gray-100 dark:border-gray-700 bg-white dark:bg-gray-800">
            <form onSubmit={handleCreateTeam} className="space-y-4">
              <div>
                <label htmlFor="teamName" className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wide">Team Name</label>
                <input
                  id="teamName"
                  name="teamName"
                  autoComplete="off"
                  className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
                  placeholder="e.g. Marketing"
                  value={newTeam.name}
                  onChange={e => setNewTeam({ ...newTeam, name: e.target.value })}
                  required
                />
              </div>
              <div>
                <label htmlFor="teamDescription" className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wide">Description</label>
                <input
                  id="teamDescription"
                  name="teamDescription"
                  autoComplete="off"
                  className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
                  placeholder="Optional description"
                  value={newTeam.description}
                  onChange={e => setNewTeam({ ...newTeam, description: e.target.value })}
                />
              </div>
              <div className="max-h-32 overflow-y-auto border border-gray-200 dark:border-gray-700 rounded-xl p-3 bg-gray-50 dark:bg-gray-900/50 custom-scrollbar">
                <p className="text-xs text-gray-500 dark:text-gray-400 mb-2 font-bold uppercase tracking-wide">Add Members</p>
                {allUsers.length === 0 && <p className="text-xs text-gray-400 italic">No users available</p>}
                {allUsers.map(u => (
                  <label key={u.id} htmlFor={`create_member_${u.id}`} className="flex items-center space-x-3 text-sm py-1 cursor-pointer group">
                    <input
                      id={`create_member_${u.id}`}
                      name={`create_member_${u.id}`}
                      type="checkbox"
                      checked={selectedMembers.includes(u.id)}
                      onChange={() => toggleMemberSelect(u.id)}
                      className="w-4 h-4 rounded border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                    />
                    <span className="font-semibold text-gray-700 dark:text-gray-300 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                      {u.username} <span className="text-[10px] uppercase font-bold text-gray-400 ml-1 bg-gray-200 dark:bg-gray-700 px-1.5 py-0.5 rounded">{u.role}</span>
                    </span>
                  </label>
                ))}
              </div>
              <button
                type="submit"
                className="w-full bg-indigo-600 text-white rounded-xl py-2.5 text-sm font-bold hover:bg-indigo-700 hover-elevate transition-all shadow-md shadow-indigo-500/20"
              >
                Create Team
              </button>
            </form>
          </div>
        )}
        
        <div className="divide-y divide-gray-100 dark:divide-gray-700/50 overflow-y-auto custom-scrollbar flex-1">
          {teams.length === 0 ? (
            <p className="p-6 text-sm text-gray-400 dark:text-gray-500 text-center italic">No teams yet</p>
          ) : (
            teams.map(team => (
              <div
                key={team.id}
                className={`flex items-center justify-between px-5 py-4 cursor-pointer transition-all ${
                  selectedTeam?.id === team.id ? 'bg-indigo-50/80 dark:bg-indigo-900/20 border-l-4 border-indigo-500' : 'hover:bg-gray-50 dark:hover:bg-gray-700/30 border-l-4 border-transparent'
                }`}
                onClick={() => selectTeam(team.id)}
              >
                <div className="flex-1 min-w-0 pr-2">
                  <p className={`text-sm font-bold truncate ${selectedTeam?.id === team.id ? 'text-indigo-700 dark:text-indigo-300' : 'text-gray-900 dark:text-white'}`}>{team.name}</p>
                  {team.description && (
                    <p className="text-xs text-gray-500 dark:text-gray-400 truncate mt-0.5">{team.description}</p>
                  )}
                </div>
                {canManage && (
                  <div className="flex items-center space-x-1 flex-shrink-0">
                    <button
                      onClick={(e) => { e.stopPropagation(); quickEditTeam(team.id); }}
                      className="text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 p-1.5 rounded-lg hover:bg-white dark:hover:bg-gray-800 transition-colors shadow-sm"
                      title="Edit team"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                        <path d="M13.586 3.586a2 2 0 112.828 2.828l-.793.793-2.828-2.828.793-.793zM11.379 5.793L3 14.172V17h2.828l8.38-8.379-2.83-2.828z" />
                      </svg>
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); deleteTeam(team.id); }}
                      className="text-gray-400 hover:text-red-500 dark:hover:text-red-400 p-1.5 rounded-lg hover:bg-white dark:hover:bg-gray-800 transition-colors shadow-sm"
                      title="Delete team"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                        <path fillRule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" />
                      </svg>
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* ---------- MAIN PANEL: Team details ---------- */}
      <div className="flex-1 bg-white dark:bg-gray-800 rounded-3xl border border-gray-100 dark:border-gray-700 shadow-sm p-6 sm:p-8 flex flex-col max-h-[800px]">
        {selectedTeam ? (
          <div className="flex flex-col h-full">
            {isEditing && canManage ? (
              <form onSubmit={handleUpdateTeam} className="space-y-5 mb-8 bg-gray-50/50 dark:bg-gray-900/30 p-6 rounded-2xl border border-gray-100 dark:border-gray-700">
                <h3 className="font-bold text-gray-900 dark:text-white mb-2">Edit Team Details</h3>
                <div>
                  <label htmlFor="editName" className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wide">Team Name</label>
                  <input
                    id="editName"
                    name="editName"
                    autoComplete="off"
                    className="w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
                    value={editName}
                    onChange={e => setEditName(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="editDescription" className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wide">Description</label>
                  <textarea
                    id="editDescription"
                    name="editDescription"
                    autoComplete="off"
                    className="w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all resize-none"
                    value={editDescription}
                    onChange={e => setEditDescription(e.target.value)}
                    placeholder="Team description"
                    rows="3"
                  />
                </div>
                <div className="flex space-x-3 pt-2 border-t border-gray-200 dark:border-gray-700">
                  <button type="submit" className="bg-indigo-600 text-white px-6 py-2.5 rounded-xl text-sm font-bold hover:bg-indigo-700 transition-all shadow-md shadow-indigo-500/20 hover-elevate">
                    Save Changes
                  </button>
                  <button type="button" onClick={() => setIsEditing(false)} className="bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 px-6 py-2.5 rounded-xl text-sm font-bold hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors">
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <div className="mb-8 pb-6 border-b border-gray-100 dark:border-gray-700">
                <div className="flex justify-between items-start">
                  <div>
                    <h3 className="text-3xl font-extrabold text-gray-900 dark:text-white tracking-tight">{selectedTeam.name}</h3>
                    {selectedTeam.description && (
                      <p className="text-gray-500 dark:text-gray-400 mt-2 text-sm max-w-2xl">{selectedTeam.description}</p>
                    )}
                  </div>
                  {canManage && (
                    <button onClick={() => setIsEditing(true)} className="text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 text-sm font-bold bg-indigo-50 dark:bg-indigo-900/30 px-4 py-2 rounded-lg transition-colors">
                      Edit Info
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Members list */}
            <div className="flex-1 overflow-hidden flex flex-col">
              <div className="flex justify-between items-end mb-4">
                <h4 className="font-bold text-gray-900 dark:text-white text-lg flex items-center gap-2">
                  <span className="p-1.5 bg-green-50 dark:bg-green-900/30 text-green-600 dark:text-green-400 rounded-lg">👥</span>
                  Members
                  <span className="text-sm font-semibold text-gray-400 dark:text-gray-500 bg-gray-100 dark:bg-gray-700 px-2 py-0.5 rounded-full">{members.length}</span>
                </h4>
              </div>

              <div className="space-y-3 overflow-y-auto custom-scrollbar flex-1 pr-2 mb-6">
                {members.map(m => (
                  <div key={m.id} className="flex items-center justify-between bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 px-4 py-3 rounded-2xl shadow-sm hover:shadow transition-shadow">
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-400 to-purple-500 text-white flex items-center justify-center text-sm font-bold shadow-md">
                        {m.username?.charAt(0).toUpperCase() || '?'}
                      </div>
                      <div>
                        <p className="text-sm font-bold text-gray-900 dark:text-white">{m.username}</p>
                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{m.email}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="px-2 py-1 bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 rounded text-[10px] uppercase font-bold tracking-wider">
                        {m.role}
                      </span>
                      {canManage && (
                        <button onClick={() => removeMember(m.id)} className="text-red-400 hover:text-red-600 dark:hover:text-red-300 p-2 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors" title="Remove member">
                          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                            <path fillRule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" />
                          </svg>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {members.length === 0 && (
                  <div className="py-8 text-center bg-gray-50 dark:bg-gray-900/50 rounded-2xl border border-dashed border-gray-200 dark:border-gray-700">
                    <p className="text-sm text-gray-500 dark:text-gray-400">No members in this team yet.</p>
                  </div>
                )}
              </div>

              {/* Add Member – improved UI */}
              {canManage && (
                <div className="bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700 rounded-2xl p-5 shadow-inner mt-auto">
                  <h4 className="font-bold text-gray-800 dark:text-gray-200 mb-3 text-sm uppercase tracking-wide">Add New Member</h4>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <div className="relative flex-1">
                      <select
                        id="addUserId"
                        name="addUserId"
                        autoComplete="off"
                        value={addUserId}
                        onChange={e => setAddUserId(e.target.value)}
                        className="w-full bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 appearance-none text-gray-900 dark:text-white transition-all shadow-sm cursor-pointer"
                      >
                        <option value="">Select a user to add...</option>
                        {allUsers.filter(u => !members.find(m => m.id === u.id)).map(u => (
                          <option key={u.id} value={u.id}>
                            {u.username} ({u.role})
                          </option>
                        ))}
                      </select>
                      <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-4 text-gray-500 dark:text-gray-400">
                        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                        </svg>
                      </div>
                    </div>
                    <button
                      onClick={addMember}
                      disabled={!addUserId}
                      className="bg-indigo-600 text-white px-6 py-3 rounded-xl text-sm font-bold hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all hover-elevate shadow-md shadow-indigo-500/20 flex items-center justify-center gap-2 whitespace-nowrap"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                      </svg>
                      Add Member
                    </button>
                  </div>
                  {allUsers.filter(u => !members.find(m => m.id === u.id)).length === 0 && (
                    <p className="text-xs text-gray-400 mt-3 italic flex items-center gap-1">
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                      All available users are already members of this team.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center h-full py-24 text-gray-400 dark:text-gray-500 animate-fade-in">
            <div className="w-24 h-24 bg-gray-50 dark:bg-gray-900/50 rounded-full flex items-center justify-center mb-6 shadow-inner border border-gray-100 dark:border-gray-800">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-12 w-12 text-gray-300 dark:text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </div>
            <p className="text-xl font-bold text-gray-600 dark:text-gray-300">Select a team</p>
            <p className="text-sm mt-2 font-medium">Choose a team from the sidebar to view or edit its details.</p>
          </div>
        )}
      </div>
    </div>
  );
}