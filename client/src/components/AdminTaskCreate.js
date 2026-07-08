import { useState, useEffect } from 'react';
import API from '../api';
import toast from 'react-hot-toast';

export default function AdminTaskCreate({ setTaskRefreshKey }) {
  const [allUsers, setAllUsers] = useState([]);
  const [teams, setTeams] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    title: '',
    description: '',
    assigned_to: '',
    team_id: '',
    due_date: '',
    due_date: '',
    reminder_at: '',
    recurrence_type: 'none',
    recurrence_time: '09:00',
    recurrence_day: 0,
    recurrence_date: 1,
  });

  useEffect(() => {
    API.get('/users/transfer-targets')
      .then(res => setAllUsers(Array.isArray(res.data) ? res.data : []))
      .catch(() => setAllUsers([]));
    API.get('/teams')
      .then(res => setTeams(Array.isArray(res.data) ? res.data : []))
      .catch(() => setTeams([]));
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) { toast.error('Title is required'); return; }
    if (!form.assigned_to && !form.team_id) { toast.error('Assign to a user or team'); return; }
    setSubmitting(true);
    try {
      const payload = {
        ...form,
        assigned_to: form.assigned_to || null,
        team_id: form.team_id || null,
        estimated_minutes: null,
      };
      if (form.recurrence_type !== 'none') {
        payload.recurrence_type = form.recurrence_type;
        payload.recurrence_time = form.recurrence_time;
        if (form.recurrence_type === 'weekly') payload.recurrence_day = form.recurrence_day;
        else if (form.recurrence_type === 'monthly') payload.recurrence_date = form.recurrence_date;
      } else {
        delete payload.recurrence_type;
        delete payload.recurrence_time;
        delete payload.recurrence_day;
        delete payload.recurrence_date;
      }
      
      await API.post('/tasks', payload);
      setForm({ title: '', description: '', assigned_to: '', team_id: '', due_date: '', reminder_at: '', recurrence_type: 'none', recurrence_time: '09:00', recurrence_day: 0, recurrence_date: 1 });
      setTaskRefreshKey(prev => prev + 1);
      toast.success('Task created!');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to create task');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mb-8 bg-white dark:bg-gray-800 p-6 sm:p-8 rounded-3xl border border-gray-100 dark:border-gray-700 shadow-sm transition-all hover:shadow-md">
      <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-6 flex items-center gap-2">
        <span className="p-2 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-xl">✨</span> 
        Create New Task
      </h2>
      <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-6">
        
        <div className="md:col-span-1">
          <label htmlFor="title" className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-2 uppercase tracking-wide">Task Title</label>
          <input
            id="title"
            name="title"
            autoComplete="off"
            placeholder="e.g. Review Q3 Reports"
            className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
            value={form.title}
            onChange={e => setForm({...form, title: e.target.value})}
            required
          />
        </div>

        <div className="md:col-span-1">
          <label htmlFor="recurrence_type" className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-2 uppercase tracking-wide">Repeat</label>
          <select
            id="recurrence_type"
            name="recurrence_type"
            autoComplete="off"
            className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all appearance-none cursor-pointer"
            value={form.recurrence_type}
            onChange={e => setForm({...form, recurrence_type: e.target.value})}
          >
            <option value="none">No Repeat (One-time task)</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
          </select>
        </div>

        {form.recurrence_type !== 'none' && (
          <div className="md:col-span-1">
            <label htmlFor="recurrence_time" className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-2 uppercase tracking-wide">Time of Day</label>
            <input
              id="recurrence_time"
              name="recurrence_time"
              autoComplete="off"
              type="time"
              className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
              value={form.recurrence_time}
              onChange={e => setForm({...form, recurrence_time: e.target.value})}
              required
            />
          </div>
        )}

        {form.recurrence_type === 'weekly' && (
          <div className="md:col-span-1">
            <label htmlFor="recurrence_day" className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-2 uppercase tracking-wide">Day of Week</label>
            <select
              id="recurrence_day"
              name="recurrence_day"
              autoComplete="off"
              className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all appearance-none cursor-pointer"
              value={form.recurrence_day}
              onChange={e => setForm({...form, recurrence_day: Number(e.target.value)})}
            >
              {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((name, idx) => (
                <option key={idx} value={idx}>{name}</option>
              ))}
            </select>
          </div>
        )}

        {form.recurrence_type === 'monthly' && (
          <div className="md:col-span-1">
            <label htmlFor="recurrence_date" className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-2 uppercase tracking-wide">Date (1-31)</label>
            <input
              id="recurrence_date"
              name="recurrence_date"
              autoComplete="off"
              type="number"
              min="1"
              max="31"
              className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
              placeholder="Date (1-31)"
              value={form.recurrence_date}
              onChange={e => setForm({...form, recurrence_date: Number(e.target.value)})}
              required
            />
          </div>
        )}

        {form.recurrence_type === 'none' && (
          <div className="md:col-span-1">
            <label htmlFor="due_date" className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-2 uppercase tracking-wide">Due Date</label>
            <input
              id="due_date"
              name="due_date"
              autoComplete="off"
              type="datetime-local"
              className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
              value={form.due_date}
              onChange={e => setForm({...form, due_date: e.target.value})}
            />
          </div>
        )}

        <div className="md:col-span-1">
          <label htmlFor="reminder_at" className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-2 uppercase tracking-wide">Reminder (Optional)</label>
          <input
            id="reminder_at"
            name="reminder_at"
            autoComplete="off"
            type="datetime-local"
            className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
            value={form.reminder_at}
            onChange={e => setForm({...form, reminder_at: e.target.value})}
          />
        </div>

        <div className="md:col-span-2">
          <label htmlFor="description" className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-2 uppercase tracking-wide">Description</label>
          <textarea
            id="description"
            name="description"
            autoComplete="off"
            placeholder="Detailed task description..."
            rows="3"
            className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all resize-none"
            value={form.description}
            onChange={e => setForm({...form, description: e.target.value})}
          />
        </div>

        <div className="md:col-span-1">
          <label htmlFor="assigned_to" className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-2 uppercase tracking-wide">Assign to User</label>
          <select
            id="assigned_to"
            name="assigned_to"
            autoComplete="off"
            className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all appearance-none cursor-pointer"
            value={form.assigned_to}
            onChange={e => setForm({...form, assigned_to: e.target.value, team_id: ''})}
          >
            <option value="">Assign to user...</option>
            {allUsers.map(u => <option key={u.id} value={u.id}>{u.username}</option>)}
          </select>
        </div>

        <div className="md:col-span-1">
          <label htmlFor="team_id" className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-2 uppercase tracking-wide">Or Assign to Team</label>
          <select
            id="team_id"
            name="team_id"
            autoComplete="off"
            className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all appearance-none cursor-pointer"
            value={form.team_id}
            onChange={e => setForm({...form, team_id: e.target.value, assigned_to: ''})}
          >
            <option value="">Assign to team...</option>
            {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>

        <div className="md:col-span-2 pt-2 border-t border-gray-100 dark:border-gray-700/50 flex justify-end">
          <button type="submit" disabled={submitting} className="bg-indigo-600 text-white px-8 py-3 rounded-xl font-bold hover:bg-indigo-700 shadow-md shadow-indigo-500/20 hover-elevate disabled:opacity-50 disabled:cursor-not-allowed transition-all">
            {submitting ? 'Creating...' : 'Create Task'}
          </button>
        </div>
      </form>
    </div>
  );
}