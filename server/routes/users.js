const express = require('express');
const router = express.Router();
const { authenticate, requireAdmin } = require('../middleware/auth');
const bcrypt = require('bcrypt');

// GET /api/users – admin sees all users
router.get('/', authenticate, requireAdmin, async (req, res) => {
  const pool = req.app.get('pool');
  try {
    const users = await pool.query('SELECT id, username, email, role, profile_picture, created_at FROM users');
    res.json(users.rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// GET /api/users/limited – staff gets limited user list for name mapping
router.get('/limited', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  try {
    if (req.user.role === 'admin') {
      const users = await pool.query('SELECT id, username, profile_picture FROM users');
      return res.json(users.rows);
    } else {
      const users = await pool.query(`
        SELECT u.id, u.username, u.profile_picture
        FROM users u
        WHERE u.id = $1
           OR EXISTS (
             SELECT 1 FROM tasks t 
             WHERE t.assigned_to = u.id 
               AND (t.assigned_to = $1 OR EXISTS (
                 SELECT 1 FROM team_members tm WHERE tm.team_id = t.team_id AND tm.user_id = $1
               ))
           )
           OR EXISTS (
             SELECT 1 FROM team_members tm1 
             JOIN team_members tm2 ON tm1.team_id = tm2.team_id 
             WHERE tm1.user_id = u.id AND tm2.user_id = $1
           )
        ORDER BY u.username
      `, [req.user.id]);
      return res.json(users.rows);
    }
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// GET /api/users/chat-contacts – returns users the current user can chat with
router.get('/chat-contacts', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  try {
    if (req.user.role === 'admin') {
      const users = await pool.query('SELECT id, username, role, profile_picture, mood FROM users WHERE id != $1 ORDER BY username', [req.user.id]);
      return res.json(users.rows);
    }
    const perms = await pool.query('SELECT can_chat FROM permissions WHERE user_id = $1', [req.user.id]);
    if (perms.rows.length > 0 && perms.rows[0].can_chat) {
      const users = await pool.query('SELECT id, username, role, profile_picture, mood FROM users WHERE id != $1 ORDER BY username', [req.user.id]);
      return res.json(users.rows);
    }
    
    const users = await pool.query(`
      SELECT u.id, u.username, u.role, u.profile_picture, u.mood
      FROM users u
      WHERE u.id != $1 AND (
        EXISTS (
          SELECT 1 FROM tasks t 
          WHERE t.assigned_to = u.id 
            AND (t.assigned_to = $1 OR EXISTS (
              SELECT 1 FROM team_members tm WHERE tm.team_id = t.team_id AND tm.user_id = $1
            ))
        )
        OR EXISTS (
          SELECT 1 FROM team_members tm1 
          JOIN team_members tm2 ON tm1.team_id = tm2.team_id 
          WHERE tm1.user_id = u.id AND tm2.user_id = $1
        )
      )
      ORDER BY u.username
    `, [req.user.id]);
    res.json(users.rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch contacts' });
  }
});

// GET /api/users/staff-list – returns all staff members
router.get('/staff-list', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  try {
    const users = await pool.query(
      'SELECT id, username, role, profile_picture FROM users WHERE role = $1 ORDER BY username',
      ['staff']
    );
    res.json(users.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch staff list' });
  }
});

// GET /api/users/transfer-targets – returns ALL users for transfer dropdown
router.get('/transfer-targets', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  try {
    const users = await pool.query(
      'SELECT id, username, role FROM users WHERE id != $1 ORDER BY username',
      [req.user.id]
    );
    res.json(users.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch transfer targets' });
  }
});

// GET /api/users/me/permissions – returns current user's permissions
router.get('/me/permissions', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  if (req.user.role === 'admin') {
    return res.json({
      can_chat: true, can_tasks: true, can_teams: true, 
      can_report: true, can_create_staff: true, can_view_staff_tasks: true,
    });
  }
  try {
    const perms = await pool.query(
      'SELECT can_chat, can_tasks, can_teams, can_report, can_create_staff, can_view_staff_tasks FROM permissions WHERE user_id = $1',
      [req.user.id]
    );
    res.json(perms.rows[0] || {
      can_chat: false, can_tasks: false, can_teams: false, 
      can_report: false, can_create_staff: false, can_view_staff_tasks: false,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch permissions' });
  }
});

// GET /api/users/:id/permissions – admin fetches any user's permissions
router.get('/:id/permissions', authenticate, requireAdmin, async (req, res) => {
  const pool = req.app.get('pool');
  try {
    const perms = await pool.query(
      'SELECT can_chat, can_tasks, can_teams, can_report, can_create_staff, can_view_staff_tasks FROM permissions WHERE user_id = $1',
      [req.params.id]
    );
    res.json(perms.rows[0] || {
      can_chat: false, can_tasks: false, can_teams: false, 
      can_report: false, can_create_staff: false, can_view_staff_tasks: false,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch permissions' });
  }
});

// PUT /api/users/:id/permissions – admin updates a staff member’s permissions
router.put('/:id/permissions', authenticate, requireAdmin, async (req, res) => {
  const pool = req.app.get('pool');
  const { can_chat, can_tasks, can_teams, can_report, can_create_staff, can_view_staff_tasks } = req.body;
  try {
    // UPSERT – insert if not exists, update otherwise
    await pool.query(
      `INSERT INTO permissions (user_id, can_chat, can_tasks, can_teams, can_report, can_create_staff, can_view_staff_tasks)
       VALUES ($7, $1, $2, $3, $4, $5, $6)
       ON CONFLICT (user_id) DO UPDATE SET
         can_chat = EXCLUDED.can_chat,
         can_tasks = EXCLUDED.can_tasks,
         can_teams = EXCLUDED.can_teams,
         can_report = EXCLUDED.can_report,
         can_create_staff = EXCLUDED.can_create_staff,
         can_view_staff_tasks = EXCLUDED.can_view_staff_tasks`,
      [can_chat, can_tasks, can_teams, can_report, can_create_staff, can_view_staff_tasks, req.params.id]
    );
    res.json({ message: 'Permissions updated' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Update failed' });
  }
});

// PUT /api/users/profile – user updates their own profile
router.put('/profile', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const { username, password, profile_picture, mood } = req.body;
  const userId = req.user.id;

  try {
    const fields = [];
    const values = [];
    let index = 1;

    if (username !== undefined && username.trim() !== '') { 
      fields.push(`username = $${index++}`); 
      values.push(username.trim()); 
    }
    if (password !== undefined && password.trim() !== '') {
      const hashed = await bcrypt.hash(password, 10);
      fields.push(`password_hash = $${index++}`);
      values.push(hashed);
    }
    if (profile_picture !== undefined) {
      fields.push(`profile_picture = $${index++}`);
      values.push(profile_picture);
    }
    if (mood !== undefined) {
      fields.push(`mood = $${index++}`);
      values.push(mood);
    }

    if (fields.length === 0) return res.status(400).json({ error: 'No fields to update' });

    values.push(userId);
    const query = `UPDATE users SET ${fields.join(', ')} WHERE id = $${index} RETURNING id, username, email, role, profile_picture, mood, created_at`;
    const result = await pool.query(query, values);

    if (result.rows.length === 0) return res.status(404).json({ error: 'User not found' });
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    if (err.code === '23505') {
      return res.status(400).json({ error: 'Username already taken' });
    }
    res.status(500).json({ error: 'Profile update failed' });
  }
});

// PUT /api/users/:id – admin updates a user's basic info
router.put('/:id', authenticate, requireAdmin, async (req, res) => {
  const pool = req.app.get('pool');
  const { username, email, password } = req.body;

  try {
    const fields = [];
    const values = [];
    let index = 1;

    if (username !== undefined) { fields.push(`username = $${index++}`); values.push(username); }
    if (email !== undefined) { fields.push(`email = $${index++}`); values.push(email); }
    if (password && password.trim() !== '') {
      const hashed = await bcrypt.hash(password, 10);
      fields.push(`password_hash = $${index++}`);
      values.push(hashed);
    }

    if (fields.length === 0) return res.status(400).json({ error: 'No fields to update' });

    values.push(req.params.id);
    const query = `UPDATE users SET ${fields.join(', ')} WHERE id = $${index} RETURNING id, username, email, role, created_at`;
    const result = await pool.query(query, values);

    if (result.rows.length === 0) return res.status(404).json({ error: 'User not found' });
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    if (err.code === '23505') {
      return res.status(400).json({ error: 'Username or email already exists' });
    }
    res.status(500).json({ error: 'Update failed' });
  }
});

// DELETE /api/users/:id – admin OR staff with can_create_staff can delete
router.delete('/:id', authenticate, async (req, res) => {
  const pool = req.app.get('pool');

  // Prevent self-deletion
  if (req.user.id === req.params.id) {
    return res.status(400).json({ error: 'Cannot delete yourself' });
  }

  // Check permission: admin or has can_create_staff
  if (req.user.role !== 'admin') {
    const perms = await pool.query('SELECT can_create_staff FROM permissions WHERE user_id = $1', [req.user.id]);
    if (!perms.rows.length || !perms.rows[0].can_create_staff) {
      return res.status(403).json({ error: 'Not authorized to delete users' });
    }
  }

  // Prevent staff from deleting admins
  const targetUser = await pool.query('SELECT role FROM users WHERE id = $1', [req.params.id]);
  if (targetUser.rows.length === 0) return res.status(404).json({ error: 'User not found' });
  if (req.user.role !== 'admin' && targetUser.rows[0].role === 'admin') {
    return res.status(403).json({ error: 'Staff members cannot delete admin accounts' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. Remove from team members
    await client.query('DELETE FROM team_members WHERE user_id = $1', [req.params.id]);

    // 2. Remove from conversation participants
    await client.query('DELETE FROM conversation_participants WHERE user_id = $1', [req.params.id]);

    // 3. Delete messages sent by this user
    await client.query('DELETE FROM messages WHERE sender_id = $1', [req.params.id]);

    // 4. Update tasks: set assigned_to, completed_by, created_by to NULL
    await client.query('UPDATE tasks SET assigned_to = NULL WHERE assigned_to = $1', [req.params.id]);
    await client.query('UPDATE tasks SET completed_by = NULL WHERE completed_by = $1', [req.params.id]);
    await client.query('UPDATE tasks SET created_by = NULL WHERE created_by = $1', [req.params.id]);

    // 5. Delete permissions
    await client.query('DELETE FROM permissions WHERE user_id = $1', [req.params.id]);

    // 6. Finally delete the user
    const result = await client.query('DELETE FROM users WHERE id = $1 RETURNING id', [req.params.id]);
    if (result.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'User not found' });
    }

    await client.query('COMMIT');
    res.json({ message: 'User deleted successfully' });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Deletion failed due to database error' });
  } finally {
    client.release();
  }
});



module.exports = router;