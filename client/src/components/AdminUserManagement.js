import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import API from '../api';
import { toast } from 'react-hot-toast';

export default function AdminUserManagement() {
  const { user } = useAuth();
  const [users, setUsers] = useState([]);
  const [newUser, setNewUser] = useState({ username: '', email: '', password: '', role: 'office_member' });
  
  // Squad Management State
  const [squadModal, setSquadModal] = useState({ isOpen: false, headId: null, headName: '' });
  const [selectedMembers, setSelectedMembers] = useState([]);

  // Determine allowed roles based on the logged-in user
  const isSuperAdmin = user?.role === 'super_admin';
  const availableRoles = isSuperAdmin 
    ? [{ value: 'admin', label: 'Admin' }, { value: 'head', label: 'Head' }, { value: 'office_member', label: 'Office Member' }]
    : [{ value: 'head', label: 'Head' }, { value: 'office_member', label: 'Office Member' }];

  const fetchUsers = async () => {
    try {
      const res = await API.get('/users');
      setUsers(res.data);
    } catch (err) {
      console.error('Failed to fetch users');
    }
  };

  useEffect(() => { fetchUsers(); }, []);

  const handleCreateUser = async (e) => {
    e.preventDefault();
    try {
      await API.post('/auth/register-user', newUser);
      setNewUser({ username: '', email: '', password: '', role: 'office_member' });
      toast.success(`${newUser.role.replace('_', ' ').toUpperCase()} created successfully!`);
      fetchUsers();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to create user');
    }
  };

  const deleteUser = async (userId) => {
    if (!window.confirm("Are you sure you want to delete this user?")) return;
    try {
      await API.delete(`/users/${userId}`);
      toast.success('User deleted successfully!');
      fetchUsers();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to delete user');
    }
  };

  // --- SQUAD MANAGEMENT LOGIC ---
  const officeMembers = users.filter(u => u.role === 'office_member');

  const openSquadModal = (headUser) => {
    // Pre-select members that already report to this head
    const currentSquad = users.filter(u => u.reports_to === headUser.id).map(u => u.id);
    setSelectedMembers(currentSquad);
    setSquadModal({ isOpen: true, headId: headUser.id, headName: headUser.username });
  };

  const toggleMemberSelection = (memberId) => {
    setSelectedMembers(prev => 
      prev.includes(memberId) ? prev.filter(id => id !== memberId) : [...prev, memberId]
    );
  };

  const handleSaveSquad = async () => {
    try {
      await API.put(`/users/${squadModal.headId}/assign-members`, { memberIds: selectedMembers });
      toast.success(`Squad updated for ${squadModal.headName}`);
      setSquadModal({ isOpen: false, headId: null, headName: '' });
      fetchUsers();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to assign squad');
    }
  };

  return (
    <div className="space-y-8 animate-fade-in relative z-10">
      
      {/* 1. PREMIUM CREATION FORM */}
      <div className="backdrop-blur-xl bg-white/[0.02] border border-white/[0.05] rounded-3xl p-6 sm:p-8 shadow-[0_0_40px_rgba(0,0,0,0.3)] relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />
        
        <h3 className="text-xl font-bold text-white mb-6 flex items-center gap-3 relative z-10">
          <div className="w-10 h-10 bg-gradient-to-tr from-indigo-500 to-purple-500 rounded-xl flex items-center justify-center shadow-[0_0_15px_rgba(99,102,241,0.4)]">
            <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" /></svg>
          </div>
          Register New Staff
        </h3>
        
        <form onSubmit={handleCreateUser} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 relative z-10">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-gray-400 uppercase tracking-wider ml-1">Username</label>
            <input required placeholder="jdoe" value={newUser.username} onChange={(e) => setNewUser({...newUser, username: e.target.value})}
              className="w-full px-4 py-3 bg-white/[0.03] border border-white/[0.1] text-white rounded-xl focus:bg-white/[0.05] focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none transition-all placeholder-gray-600" 
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-gray-400 uppercase tracking-wider ml-1">Email</label>
            <input required type="email" placeholder="you@company.com" value={newUser.email} onChange={(e) => setNewUser({...newUser, email: e.target.value})}
              className="w-full px-4 py-3 bg-white/[0.03] border border-white/[0.1] text-white rounded-xl focus:bg-white/[0.05] focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none transition-all placeholder-gray-600" 
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-gray-400 uppercase tracking-wider ml-1">Password</label>
            <input required type="password" placeholder="••••••••" value={newUser.password} onChange={(e) => setNewUser({...newUser, password: e.target.value})}
              className="w-full px-4 py-3 bg-white/[0.03] border border-white/[0.1] text-white rounded-xl focus:bg-white/[0.05] focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none transition-all placeholder-gray-600" 
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-gray-400 uppercase tracking-wider ml-1">Role</label>
            <select value={newUser.role} onChange={(e) => setNewUser({...newUser, role: e.target.value})}
              className="w-full px-4 py-3 bg-[#0f121b] border border-white/[0.1] text-white rounded-xl focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none transition-all appearance-none cursor-pointer" 
            >
              {availableRoles.map(r => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2 lg:col-span-4 flex justify-end mt-2">
            <button type="submit" className="bg-gradient-to-r from-indigo-500 to-purple-500 hover:from-indigo-400 hover:to-purple-400 text-white px-8 py-3 rounded-xl font-bold tracking-wide shadow-[0_0_15px_rgba(99,102,241,0.4)] hover:shadow-[0_0_25px_rgba(168,85,247,0.6)] transition-all border border-white/10">
              Create Account
            </button>
          </div>
        </form>
      </div>

      {/* 2. PREMIUM USER DIRECTORY */}
      <div className="backdrop-blur-xl bg-white/[0.02] border border-white/[0.05] rounded-3xl overflow-hidden shadow-[0_0_40px_rgba(0,0,0,0.3)]">
        <div className="px-8 py-6 border-b border-white/[0.05] flex justify-between items-center bg-white/[0.01]">
          <h3 className="text-xl font-bold text-white tracking-tight">Organization Roster</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-white/[0.02] border-b border-white/[0.05]">
                <th className="px-8 py-5 text-xs font-bold text-gray-400 uppercase tracking-widest">Employee</th>
                <th className="px-8 py-5 text-xs font-bold text-gray-400 uppercase tracking-widest">Role</th>
                <th className="px-8 py-5 text-xs font-bold text-gray-400 uppercase tracking-widest">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {users.map(u => (
                <tr key={u.id} className="hover:bg-white/[0.02] transition-colors group">
                  <td className="px-8 py-5">
                    <div className="flex items-center">
                      <div className="h-10 w-10 rounded-full bg-gradient-to-tr from-indigo-500/20 to-purple-500/20 border border-white/10 flex items-center justify-center font-bold text-indigo-300 shadow-inner">
                        {u.username.charAt(0).toUpperCase()}
                      </div>
                      <div className="ml-4">
                        <div className="text-sm font-bold text-gray-200 group-hover:text-white transition-colors">{u.username}</div>
                        <div className="text-xs text-gray-500">{u.email}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-8 py-5">
                    <span className={`inline-flex px-3 py-1 rounded-lg text-xs font-bold tracking-wide border ${
                      u.role === 'super_admin' ? 'bg-amber-500/10 text-amber-400 border-amber-500/20' :
                      u.role === 'admin' ? 'bg-purple-500/10 text-purple-400 border-purple-500/20' : 
                      u.role === 'head' ? 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20' : 
                      'bg-blue-500/10 text-blue-400 border-blue-500/20'
                    }`}>
                      {u.role.replace('_', ' ').toUpperCase()}
                    </span>
                    {u.role === 'office_member' && u.reports_to && (
                       <div className="text-xs text-gray-500 mt-1">
                         Reports to: <span className="text-indigo-400">{users.find(h => h.id === u.reports_to)?.username || 'Unknown'}</span>
                       </div>
                    )}
                  </td>
                  <td className="px-8 py-5 text-sm font-medium">
                    <div className="flex items-center gap-4">
                      {u.role === 'head' && (
                        <button onClick={() => openSquadModal(u)} className="text-indigo-400 hover:text-indigo-300 font-bold transition-colors flex items-center gap-1.5">
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" /></svg>
                          Manage Squad
                        </button>
                      )}
                      
                      {u.role !== 'super_admin' && (u.role !== 'admin' || isSuperAdmin) && (
                        <button onClick={() => deleteUser(u.id)} className="text-red-400 hover:text-red-300 font-bold transition-colors">
                          Remove
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {users.length === 0 && (
                <tr>
                  <td colSpan="3" className="px-8 py-12 text-center text-gray-500 font-medium">No users found in this organization.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. GLASSMORPHISM SQUAD ASSIGNMENT MODAL */}
      {squadModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-[#0f121b] border border-white/10 rounded-3xl w-full max-w-md shadow-[0_0_60px_rgba(0,0,0,0.8)] overflow-hidden">
            <div className="px-6 py-5 border-b border-white/[0.05] flex justify-between items-center bg-white/[0.02]">
              <h3 className="text-lg font-bold text-white">Assign Squad to <span className="text-indigo-400">{squadModal.headName}</span></h3>
              <button onClick={() => setSquadModal({ isOpen: false, headId: null, headName: '' })} className="text-gray-400 hover:text-white transition-colors">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            
            <div className="p-6 max-h-[60vh] overflow-y-auto">
              <p className="text-sm text-gray-400 mb-4">Select the Office Members that will report directly to this Head.</p>
              
              <div className="space-y-2">
                {officeMembers.length === 0 ? (
                  <div className="text-center py-6 text-gray-500 text-sm border border-white/5 rounded-xl bg-white/[0.02]">
                    No office members available to assign.
                  </div>
                ) : (
                  officeMembers.map(member => (
                    <label key={member.id} className={`flex items-center p-3 rounded-xl border cursor-pointer transition-all ${selectedMembers.includes(member.id) ? 'bg-indigo-500/10 border-indigo-500/30' : 'bg-white/[0.02] border-white/5 hover:bg-white/[0.04]'}`}>
                      <input type="checkbox" checked={selectedMembers.includes(member.id)} onChange={() => toggleMemberSelection(member.id)}
                        className="w-4 h-4 rounded border-gray-600 bg-white/5 text-indigo-500 focus:ring-indigo-500 focus:ring-offset-gray-900 cursor-pointer" 
                      />
                      <div className="ml-3">
                        <p className="text-sm font-bold text-gray-200">{member.username}</p>
                        <p className="text-xs text-gray-500">{member.email}</p>
                      </div>
                    </label>
                  ))
                )}
              </div>
            </div>
            
            <div className="p-5 border-t border-white/[0.05] bg-white/[0.01] flex justify-end gap-3">
              <button onClick={() => setSquadModal({ isOpen: false, headId: null, headName: '' })} className="px-5 py-2.5 text-sm font-bold text-gray-400 hover:text-white transition-colors">
                Cancel
              </button>
              <button onClick={handleSaveSquad} className="bg-indigo-600 hover:bg-indigo-500 text-white px-6 py-2.5 rounded-xl text-sm font-bold shadow-[0_0_15px_rgba(99,102,241,0.3)] transition-all">
                Save Assignments
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}