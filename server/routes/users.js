const express = require('express');
const router = express.Router();
const { authenticate, requireAdmin } = require('../middleware/auth');
const bcrypt = require('bcrypt');

// GET /api/users – admin/super_admin sees all users IN THEIR COMPANY (Now includes reports_to)
router.get('/', authenticate, requireAdmin, async (req, res) => {
  const pool = req.app.get('pool');
  try {
    const users = await pool.query(
      'SELECT id, username, email, role, department, reports_to, profile_picture, created_at FROM users WHERE company_id = $1 ORDER BY created_at DESC',
      [req.user.company_id]
    );
    res.json(users.rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// GET /api/users/limited
router.get('/limited', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  try {
    if (req.user.role === 'admin' || req.user.role === 'super_admin') {
      const users = await pool.query('SELECT id, username, profile_picture FROM users WHERE company_id = $1', [req.user.company_id]);
      return res.json(users.rows);
    } else {
      const users = await pool.query(`
        SELECT u.id, u.username, u.profile_picture
        FROM users u
        WHERE u.company_id = $2 AND (u.id = $1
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
           ))
        ORDER BY u.username
      `, [req.user.id, req.user.company_id]);
      return res.json(users.rows);
    }
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// GET /api/users/chat-contacts
router.get('/chat-contacts', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  try {
    if (req.user.role === 'admin' || req.user.role === 'super_admin') {
      const users = await pool.query('SELECT id, username, role, profile_picture, mood FROM users WHERE id != $1 AND company_id = $2 ORDER BY username', [req.user.id, req.user.company_id]);
      return res.json(users.rows);
    }
    const perms = await pool.query('SELECT can_chat FROM permissions WHERE user_id = $1', [req.user.id]);
    if (perms.rows.length > 0 && perms.rows[0].can_chat) {
      const users = await pool.query('SELECT id, username, role, profile_picture, mood FROM users WHERE id != $1 AND company_id = $2 ORDER BY username', [req.user.id, req.user.company_id]);
      return res.json(users.rows);
    }
    
    const users = await pool.query(`
      SELECT u.id, u.username, u.role, u.profile_picture, u.mood
      FROM users u
      WHERE u.id != $1 AND u.company_id = $2 AND (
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
    `, [req.user.id, req.user.company_id]);
    res.json(users.rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch contacts' });
  }
});

// GET /api/users/staff-list
router.get('/staff-list', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  try {
    const users = await pool.query(
      "SELECT id, username, role, profile_picture FROM users WHERE role = 'office_member' AND company_id = $1 ORDER BY username",
      [req.user.company_id]
    );
    res.json(users.rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch staff list' });
  }
});

// GET /api/users/transfer-targets 
router.get('/transfer-targets', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  try {
    const users = await pool.query(
      'SELECT id, username, role FROM users WHERE id != $1 AND company_id = $2 ORDER BY username',
      [req.user.id, req.user.company_id]
    );
    res.json(users.rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch transfer targets' });
  }
});

// GET /api/users/me/permissions
router.get('/me/permissions', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  if (req.user.role === 'admin' || req.user.role === 'super_admin') {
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

// GET /api/users/:id/permissions
router.get('/:id/permissions', authenticate, requireAdmin, async (req, res) => {
  const pool = req.app.get('pool');
  try {
    const target = await pool.query('SELECT company_id FROM users WHERE id = $1', [req.params.id]);
    if (target.rows.length === 0 || target.rows[0].company_id !== req.user.company_id) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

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

// PUT /api/users/:id/permissions
router.put('/:id/permissions', authenticate, requireAdmin, async (req, res) => {
  const pool = req.app.get('pool');
  const { can_chat, can_tasks, can_teams, can_report, can_create_staff, can_view_staff_tasks } = req.body;
  try {
    const target = await pool.query('SELECT company_id FROM users WHERE id = $1', [req.params.id]);
    if (target.rows.length === 0 || target.rows[0].company_id !== req.user.company_id) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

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
    res.status(500).json({ error: 'Update failed' });
  }
});

// PUT /api/users/profile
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
    if (err.code === '23505') return res.status(400).json({ error: 'Username already taken' });
    res.status(500).json({ error: 'Profile update failed' });
  }
});

// PUT /api/users/:id – admin updates a user
router.put('/:id', authenticate, requireAdmin, async (req, res) => {
  const pool = req.app.get('pool');
  const { username, email, password, role, department } = req.body;

  try {
    const fields = [];
    const values = [];
    let index = 1;

    if (username !== undefined) { fields.push(`username = $${index++}`); values.push(username); }
    if (email !== undefined) { fields.push(`email = $${index++}`); values.push(email); }
    if (role !== undefined) { fields.push(`role = $${index++}`); values.push(role); }
    if (department !== undefined) { fields.push(`department = $${index++}`); values.push(department); }
    
    if (password && password.trim() !== '') {
      const hashed = await bcrypt.hash(password, 10);
      fields.push(`password_hash = $${index++}`);
      values.push(hashed);
    }

    if (fields.length === 0) return res.status(400).json({ error: 'No fields to update' });

    values.push(req.params.id);
    values.push(req.user.company_id);
    
    const query = `UPDATE users SET ${fields.join(', ')} WHERE id = $${index} AND company_id = $${index + 1} RETURNING id, username, email, role, department`;
    const result = await pool.query(query, values);

    if (result.rows.length === 0) return res.status(404).json({ error: 'User not found or unauthorized' });
    res.json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(400).json({ error: 'Username or email already exists' });
    res.status(500).json({ error: 'Update failed' });
  }
});

// NEW: PUT /api/users/:headId/assign-members (Assigns members to a Head)
router.put('/:headId/assign-members', authenticate, requireAdmin, async (req, res) => {
  const pool = req.app.get('pool');
  const headId = req.params.headId;
  const { memberIds } = req.body; // Expects an array of member IDs e.g. [3, 5, 8]

  try {
    // 1. Verify the target is actually a "Head" in this company
    const headCheck = await pool.query('SELECT role, company_id FROM users WHERE id = $1', [headId]);
    if (headCheck.rows.length === 0 || headCheck.rows[0].company_id !== req.user.company_id) {
      return res.status(403).json({ error: 'Invalid user or unauthorized.' });
    }
    if (headCheck.rows[0].role !== 'head') {
      return res.status(400).json({ error: 'Members can only be assigned to a Head role.' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      
      // 2. Clear out any existing members assigned to this head (Reset)
      await client.query('UPDATE users SET reports_to = NULL WHERE reports_to = $1 AND company_id = $2', [headId, req.user.company_id]);

      // 3. Assign the new list of members
      if (memberIds && memberIds.length > 0) {
        await client.query(
          `UPDATE users SET reports_to = $1 WHERE id = ANY($2::int[]) AND company_id = $3 AND role = 'office_member'`,
          [headId, memberIds, req.user.company_id]
        );
      }

      await client.query('COMMIT');
      res.json({ message: 'Members assigned successfully.' });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to assign members.' });
  }
});

// DELETE /api/users/:id
router.delete('/:id', authenticate, async (req, res) => {
  const pool = req.app.get('pool');

  if (req.user.id === req.params.id) {
    return res.status(400).json({ error: 'Cannot delete yourself' });
  }

  if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
    const perms = await pool.query('SELECT can_create_staff FROM permissions WHERE user_id = $1', [req.user.id]);
    if (!perms.rows.length || !perms.rows[0].can_create_staff) {
      return res.status(403).json({ error: 'Not authorized to delete users' });
    }
  }

  const targetUser = await pool.query('SELECT role, company_id FROM users WHERE id = $1', [req.params.id]);
  if (targetUser.rows.length === 0) return res.status(404).json({ error: 'User not found' });
  
  if (targetUser.rows[0].company_id !== req.user.company_id) {
    return res.status(403).json({ error: 'Unauthorized: User belongs to a different company.' });
  }
  if (targetUser.rows[0].role === 'super_admin') {
    return res.status(403).json({ error: 'Security Violation: Cannot delete the Super Admin.' });
  }
  if (req.user.role !== 'super_admin' && targetUser.rows[0].role === 'admin') {
    return res.status(403).json({ error: 'Staff/Admins cannot delete other admin accounts.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    // Clear out reports_to if this person is a Head being deleted
    await client.query('UPDATE users SET reports_to = NULL WHERE reports_to = $1', [req.params.id]);
    
    await client.query('DELETE FROM team_members WHERE user_id = $1', [req.params.id]);
    await client.query('DELETE FROM conversation_participants WHERE user_id = $1', [req.params.id]);
    await client.query('DELETE FROM messages WHERE sender_id = $1', [req.params.id]);
    await client.query('UPDATE tasks SET assigned_to = NULL WHERE assigned_to = $1', [req.params.id]);
    await client.query('UPDATE tasks SET completed_by = NULL WHERE completed_by = $1', [req.params.id]);
    await client.query('UPDATE tasks SET created_by = NULL WHERE created_by = $1', [req.params.id]);
    await client.query('DELETE FROM permissions WHERE user_id = $1', [req.params.id]);
    
    const result = await client.query('DELETE FROM users WHERE id = $1 AND company_id = $2 RETURNING id', [req.params.id, req.user.company_id]);
    if (result.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'User not found' });
    }

    await client.query('COMMIT');
    res.json({ message: 'User deleted successfully' });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: 'Deletion failed due to database error' });
  } finally {
    client.release();
  }
});

module.exports = router;