import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import API from '../api';
import { toast } from 'react-hot-toast';

export default function AdminUserManagement() {
  const { user, permissions } = useAuth();
  const [users, setUsers] = useState([]);
  const [newUser, setNewUser] = useState({ username: '', email: '', password: '', role: 'staff' });
  const [editingPerms, setEditingPerms] = useState(null);
  const [perms, setPerms] = useState({
    can_chat: false,
    can_tasks: false,
    can_teams: false,
    can_report: false,
    can_create_staff: false,
    can_view_staff_tasks: false,
  });

  const isAdmin = user?.role === 'admin';
  const canCreateStaff = isAdmin || permissions?.can_create_staff;
  const canDelete = isAdmin || permissions?.can_create_staff;

  const fetchUsers = async () => {
    try {
      const res = await API.get('/users');
      setUsers(res.data);
    } catch (err) {
      console.error('Failed to fetch users');
    }
  };

  useEffect(() => { fetchUsers(); }, []);

  const handleCreateStaff = async (e) => {
    e.preventDefault();
    try {
      await API.post('/auth/register', newUser);
      setNewUser({ username: '', email: '', password: '', role: 'staff' });
      toast.success('Staff account created successfully!');
      fetchUsers();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to create user');
    }
  };

  const openPermissions = async (u) => {
    setEditingPerms(u.id);
    try {
      const res = await API.get(`/users/${u.id}/permissions`);
      const data = res.data;
      setPerms({
        can_chat: data.can_chat || false,
        can_tasks: data.can_tasks || false,
        can_teams: data.can_teams || false,
        can_report: data.can_report || false,
        can_create_staff: data.can_create_staff || false,
        can_view_staff_tasks: data.can_view_staff_tasks || false,
      });
    } catch (err) {
      console.error(err);
      setPerms({
        can_chat: false, can_tasks: false, can_teams: false,
        can_report: false, can_create_staff: false, can_view_staff_tasks: false,
      });
    }
  };

  const updatePermissions = async (userId) => {
    try {
      await API.put(`/users/${userId}/permissions`, perms);
      setEditingPerms(null);
      toast.success('Permissions updated successfully!');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to update permissions');
    }
  };

  const deleteUser = async (userId) => {
    try {
      await API.delete(`/users/${userId}`);
      toast.success('User deleted successfully!');
      fetchUsers();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to delete user');
    }
  };

  return (
    <div className="space-y-8 animate-fade-in">
      {canCreateStaff && (
        <div className="bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 rounded-3xl p-6 sm:p-8 shadow-sm transition-all hover:shadow-md">
          <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-6 flex items-center gap-2">
            <span className="p-2 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-xl">✨</span> 
            Create Staff Account
          </h3>
          <form onSubmit={handleCreateStaff} className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            <div>
              <label htmlFor="username" className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-2 uppercase tracking-wide">Username</label>
              <input
                id="username"
                name="username"
                autoComplete="off"
                placeholder="e.g. jdoe"
                value={newUser.username}
                onChange={(e) => setNewUser({...newUser, username: e.target.value})}
                className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
                required
              />
            </div>
            <div>
              <label htmlFor="email" className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-2 uppercase tracking-wide">Email</label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="off"
                placeholder="jdoe@company.com"
                value={newUser.email}
                onChange={(e) => setNewUser({...newUser, email: e.target.value})}
                className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
                required
              />
            </div>
            <div>
              <label htmlFor="password" className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-2 uppercase tracking-wide">Password</label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="new-password"
                placeholder="••••••••"
                value={newUser.password}
                onChange={(e) => setNewUser({...newUser, password: e.target.value})}
                className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
                required
              />
            </div>
            <div className="sm:col-span-3 pt-2 border-t border-gray-100 dark:border-gray-700/50 flex justify-end">
              <button
                type="submit"
                className="bg-indigo-600 text-white px-8 py-3 rounded-xl font-bold hover:bg-indigo-700 shadow-md shadow-indigo-500/20 hover-elevate transition-all"
              >
                Create Staff
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 rounded-3xl shadow-sm overflow-hidden">
        <div className="px-6 py-5 border-b border-gray-100 dark:border-gray-700">
          <h3 className="text-xl font-bold text-gray-900 dark:text-white">User Directory</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 dark:bg-gray-900 border-b border-gray-200 dark:border-gray-700">
              <tr>
                <th className="text-left px-6 py-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Username</th>
                <th className="text-left px-6 py-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Email</th>
                <th className="text-left px-6 py-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Role</th>
                <th className="text-left px-6 py-4 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700/50">
              {users.map(u => (
                <tr key={u.id} className={`hover:bg-gray-50/50 dark:hover:bg-gray-700/30 transition-colors ${editingPerms === u.id ? 'bg-indigo-50/50 dark:bg-indigo-900/10' : ''}`}>
                  <td className="px-6 py-5 whitespace-nowrap text-sm font-bold text-gray-900 dark:text-white">{u.username}</td>
                  <td className="px-6 py-5 whitespace-nowrap text-sm text-gray-600 dark:text-gray-300">{u.email}</td>
                  <td className="px-6 py-5 whitespace-nowrap">
                    <span className={`inline-flex px-3 py-1 rounded-full text-xs font-bold tracking-wide ${
                      u.role === 'admin' ? 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400' : 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'
                    }`}>
                      {u.role.toUpperCase()}
                    </span>
                  </td>
                  <td className="px-6 py-5 whitespace-nowrap text-sm">
                    {u.role === 'staff' && (
                      editingPerms === u.id ? (
                        <div className="space-y-4 animate-scale-in">
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 bg-white dark:bg-gray-800 p-5 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm">
                            <label htmlFor={`can_chat_${u.id}`} className="flex items-center space-x-3 cursor-pointer group">
                              <input id={`can_chat_${u.id}`} name="can_chat" type="checkbox" checked={perms.can_chat} onChange={(e) => setPerms({...perms, can_chat: e.target.checked})} className="w-5 h-5 rounded-md border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500 cursor-pointer" />
                              <span className="text-sm font-semibold text-gray-700 dark:text-gray-300 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">Chat</span>
                            </label>
                            <label htmlFor={`can_tasks_${u.id}`} className="flex items-center space-x-3 cursor-pointer group">
                              <input id={`can_tasks_${u.id}`} name="can_tasks" type="checkbox" checked={perms.can_tasks} onChange={(e) => setPerms({...perms, can_tasks: e.target.checked})} className="w-5 h-5 rounded-md border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500 cursor-pointer" />
                              <span className="text-sm font-semibold text-gray-700 dark:text-gray-300 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">Tasks</span>
                            </label>
                            <label htmlFor={`can_teams_${u.id}`} className="flex items-center space-x-3 cursor-pointer group">
                              <input id={`can_teams_${u.id}`} name="can_teams" type="checkbox" checked={perms.can_teams} onChange={(e) => setPerms({...perms, can_teams: e.target.checked})} className="w-5 h-5 rounded-md border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500 cursor-pointer" />
                              <span className="text-sm font-semibold text-gray-700 dark:text-gray-300 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">Teams</span>
                            </label>
                            <label htmlFor={`can_report_${u.id}`} className="flex items-center space-x-3 cursor-pointer group">
                              <input id={`can_report_${u.id}`} name="can_report" type="checkbox" checked={perms.can_report} onChange={(e) => setPerms({...perms, can_report: e.target.checked})} className="w-5 h-5 rounded-md border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500 cursor-pointer" />
                              <span className="text-sm font-semibold text-gray-700 dark:text-gray-300 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">Reports</span>
                            </label>
                            <label htmlFor={`can_create_staff_${u.id}`} className="flex items-center space-x-3 cursor-pointer group">
                              <input id={`can_create_staff_${u.id}`} name="can_create_staff" type="checkbox" checked={perms.can_create_staff} onChange={(e) => setPerms({...perms, can_create_staff: e.target.checked})} className="w-5 h-5 rounded-md border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500 cursor-pointer" />
                              <span className="text-sm font-semibold text-gray-700 dark:text-gray-300 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">Create Staff</span>
                            </label>
                            <label htmlFor={`can_view_staff_tasks_${u.id}`} className="flex items-center space-x-3 cursor-pointer group">
                              <input id={`can_view_staff_tasks_${u.id}`} name="can_view_staff_tasks" type="checkbox" checked={perms.can_view_staff_tasks} onChange={(e) => setPerms({...perms, can_view_staff_tasks: e.target.checked})} className="w-5 h-5 rounded-md border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500 cursor-pointer" />
                              <span className="text-sm font-semibold text-gray-700 dark:text-gray-300 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">View Staff Tasks</span>
                            </label>
                          </div>
                          <div className="flex space-x-3">
                            <button onClick={() => updatePermissions(u.id)} className="bg-indigo-600 text-white px-5 py-2.5 rounded-xl text-sm font-bold hover:bg-indigo-700 hover-elevate transition-all shadow-md shadow-indigo-500/20">
                              Save Permissions
                            </button>
                            <button onClick={() => setEditingPerms(null)} className="bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 px-5 py-2.5 rounded-xl text-sm font-bold hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors">
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center space-x-3">
                          <button onClick={() => openPermissions(u)} className="bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-400 px-4 py-2 rounded-lg text-sm font-bold hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors">
                            Edit Permissions
                          </button>
                          {canDelete && (
                            <button onClick={() => deleteUser(u.id)} className="text-gray-400 hover:text-red-600 dark:hover:text-red-400 p-2 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors" title="Delete User">
                              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" /></svg>
                            </button>
                          )}
                        </div>
                      )
                    )}
                    {u.role === 'admin' && (
                      <span className="text-gray-400 text-xs italic">No actions</span>
                    )}
                  </td>
                </tr>
              ))}
              {users.length === 0 && (
                <tr>
                  <td colSpan="4" className="px-6 py-12 text-center text-gray-400">No users found</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}