import { useState, useEffect } from 'react';
import API from '../api';
import { toast } from 'react-hot-toast';
import ConfirmModal from './ConfirmModal';

export default function AdminUserManagement() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [creating, setCreating] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [form, setForm] = useState({ username: '', email: '', password: '', role: 'member' });

  const fetchUsers = () => { API.get('/users').then(res => setUsers(res.data||[])).finally(()=>setLoading(false)); };
  useEffect(() => { fetchUsers(); }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    try {
      await API.post('/auth/register-user', form);
      toast.success('User added');
      setShowAdd(false);
      setForm({ username: '', email: '', password: '', role: 'member' });
      fetchUsers();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed');
    } finally {
      setCreating(false);
    }
  };

  const confirmDeleteUser = async () => {
    const id = pendingDelete;
    setPendingDelete(null);
    try { await API.delete(`/users/${id}`); toast.success('User removed'); fetchUsers(); }
    catch (err) { toast.error(err.response?.data?.error || 'Failed to remove user'); }
  };

  const roleColors = {
    super_admin: 'text-purple-400 bg-purple-500/10 border-purple-500/20',
    admin: 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20',
    head: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
    member: 'text-blue-400 bg-blue-500/10 border-blue-500/20'
  };

  if (loading) return <div className="space-y-4">{Array(5).fill(0).map((_,i)=><div key={i} className="glass rounded-2xl h-14 animate-pulse bg-gradient-to-r from-white/[0.02] via-white/[0.05] to-white/[0.02]" />)}</div>;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-white">Personnel Roster</h2>
        <button onClick={() => setShowAdd(!showAdd)} className="bg-white/[0.05] hover:bg-white/[0.1] text-white px-5 py-2 rounded-xl text-sm font-bold transition-all">{showAdd ? 'Cancel' : '+ Add User'}</button>
      </div>
      {showAdd && (
        <form onSubmit={handleCreate} className="glass rounded-3xl p-6 flex flex-wrap gap-4 animate-slide-up">
          <input required placeholder="Username" value={form.username} onChange={e => setForm({...form, username: e.target.value})} className="glass-input flex-1 min-w-[200px]" />
          <input required type="email" placeholder="Email" value={form.email} onChange={e => setForm({...form, email: e.target.value})} className="glass-input flex-1 min-w-[200px]" />
          <input required type="password" placeholder="Password" value={form.password} onChange={e => setForm({...form, password: e.target.value})} className="glass-input flex-1 min-w-[200px]" />
          <select value={form.role} onChange={e => setForm({...form, role: e.target.value})} className="glass-input">
            <option value="admin">Admin</option>
            <option value="head">Head</option>
            <option value="member">Member</option>
          </select>
          <button type="submit" disabled={creating} className="bg-indigo-600 hover:bg-indigo-700 text-white px-6 rounded-xl font-bold text-sm disabled:opacity-50 transition-colors">{creating ? 'Saving...' : 'Save'}</button>
        </form>
      )}
      <div className="glass rounded-3xl overflow-hidden">
        <table className="w-full text-left">
          <thead><tr className="bg-white/[0.02] border-b border-white/[0.05]"><th className="px-6 py-4 text-xs font-bold text-gray-500 uppercase">User</th><th className="px-6 py-4 text-xs font-bold text-gray-500 uppercase">Role</th><th className="px-6 py-4"></th></tr></thead>
          <tbody className="divide-y divide-white/[0.05]">
            {users.map(u => (
              <tr key={u.id} className="glass-hover">
                <td className="px-6 py-4"><div className="font-bold text-sm text-white">{u.username}</div><div className="text-xs text-gray-500">{u.email}</div></td>
                <td className="px-6 py-4"><span className={`px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider border ${roleColors[u.role]||roleColors.member}`}>{u.role.replace('_',' ')}</span></td>
                <td className="px-6 py-4 text-right"><button onClick={() => setPendingDelete(u.id)} className="text-rose-400 hover:text-rose-300 text-sm font-bold">Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pendingDelete && (
        <ConfirmModal
          title="Remove user"
          message="They'll immediately lose access to this workspace. This can't be undone."
          confirmText="Remove"
          danger
          onConfirm={confirmDeleteUser}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </div>
  );
}