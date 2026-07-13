const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const { calculateNextDue } = require('../utils/recurrenceHelper');

// Optimized helper – strict company isolation included
async function canManageTask(pool, user, taskId) {
  if (user.role === 'admin' || user.role === 'super_admin') {
    const check = await pool.query(
      `SELECT t.id FROM tasks t JOIN users u ON t.created_by = u.id WHERE t.id = $1 AND u.company_id = $2`, 
      [taskId, user.company_id]
    );
    return check.rows.length > 0;
  }
  
  const result = await pool.query(`
    SELECT t.id 
    FROM tasks t
    JOIN users u ON t.created_by = u.id
    JOIN permissions p ON p.user_id = $1
    LEFT JOIN team_members tm ON tm.team_id = t.team_id AND tm.user_id = $1
    WHERE t.id = $2
      AND u.company_id = $3
      AND p.can_tasks = true
      AND (t.assigned_to = $1 OR tm.user_id IS NOT NULL)
  `, [user.id, taskId, user.company_id]);
  return result.rows.length > 0;
}

// POST /api/tasks – create a task
router.post('/', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const io = req.app.get('io');
  const {
    title, description, assigned_to, team_id, estimated_minutes, due_date,
    recurrence_type, recurrence_time, recurrence_day, recurrence_date,
    reminder_at, priority, is_pinned
  } = req.body;

  if (!title) return res.status(400).json({ error: 'Title is required' });

  const isPersonalTask = (!assigned_to || assigned_to === req.user.id) && (!team_id || team_id === '');
  const isRecurring = !!recurrence_type;

  const isAdminOrSuper = (req.user.role === 'admin' || req.user.role === 'super_admin');

  if (team_id && !isAdminOrSuper) {
    const teamCheck = await pool.query(
      'SELECT 1 FROM team_members WHERE team_id = $1 AND user_id = $2',
      [team_id, req.user.id]
    );
    if (teamCheck.rows.length === 0) {
      return res.status(403).json({ error: 'You are not authorized to assign tasks to this team.' });
    }
  }

  if (!isPersonalTask && !isRecurring && assigned_to) {
    if (!isAdminOrSuper) {
      const perms = await pool.query('SELECT can_tasks FROM permissions WHERE user_id = $1', [req.user.id]);
      if (!perms.rows.length || !perms.rows[0].can_tasks) {
        return res.status(403).json({ error: 'Not authorized to create tasks for others' });
      }
    }
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let effectiveAssignee = null;
    if (assigned_to && assigned_to !== '') {
      effectiveAssignee = assigned_to;
    } else if (isPersonalTask) {
      effectiveAssignee = req.user.id;
    }

    const minutes = estimated_minutes !== undefined ? estimated_minutes : null;

    const task = await client.query(
      `INSERT INTO tasks (title, description, assigned_to, team_id, created_by, estimated_minutes, due_date,
        is_personal, is_recurring, recurrence_type, recurrence_time, recurrence_day, recurrence_date, reminder_at, priority, is_pinned)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       RETURNING *`,
      [
        title, description, effectiveAssignee, team_id || null, req.user.id, minutes,
        due_date || null, isPersonalTask, isRecurring, recurrence_type || null,
        recurrence_time || null, recurrence_day || null, recurrence_date || null, reminder_at || null, priority || 'medium', is_pinned || false
      ]
    );
    const parentTask = task.rows[0];

    if (isRecurring) {
      const nextDue = calculateNextDue(recurrence_type, recurrence_time, recurrence_day, recurrence_date, new Date());
      if (nextDue) {
        await client.query(
          `INSERT INTO tasks (title, description, assigned_to, created_by, due_date, is_personal, parent_task_id, priority, is_pinned)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [title, description, req.user.id, req.user.id, nextDue, true, parentTask.id, priority || 'medium', is_pinned || false]
        );
      }
    }

    await client.query('COMMIT');
    
    // Real-Time Notifications scoped to company
    if (!isRecurring && parentTask.assigned_to && parentTask.assigned_to !== req.user.id) {
      io.to(`user_${parentTask.assigned_to}`).emit('newTask', {
        message: `New task assigned: "${title}"`,
        task: parentTask,
      });
    }

    if (isPersonalTask && !isRecurring) {
      const leadership = await pool.query(
        "SELECT id FROM users WHERE role IN ('admin', 'super_admin') AND company_id = $1", 
        [req.user.company_id]
      );
      leadership.rows.forEach(l => {
        io.to(`user_${l.id}`).emit('personalTaskCreated', {
          message: `ℹ️ ${req.user.username} created a personal task: "${title}"`,
          task: parentTask,
        });
      });
      
      const viewers = await pool.query(
        `SELECT p.user_id FROM permissions p JOIN users u ON p.user_id = u.id 
         WHERE p.can_view_staff_tasks = true AND u.company_id = $1`, 
        [req.user.company_id]
      );
      viewers.rows.forEach(v => {
        if (v.user_id !== req.user.id) {
          io.to(`user_${v.user_id}`).emit('personalTaskCreated', {
            message: `ℹ️ ${req.user.username} created a personal task: "${title}"`,
            task: parentTask,
          });
        }
      });
    }

    if (team_id) {
      const members = await pool.query('SELECT user_id FROM team_members WHERE team_id = $1', [team_id]);
      members.rows.forEach(m => {
        io.to(`user_${m.user_id}`).emit('newTask', {
          message: `New team task: "${title}"`,
          task: parentTask,
        });
      });
    }

    res.status(201).json(parentTask);
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: 'Failed to create task' });
  } finally {
    client.release();
  }
});

// GET /api/tasks – active, non‑personal tasks
router.get('/', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  try {
    if (req.user.role === 'admin' || req.user.role === 'super_admin') {
      const tasks = await pool.query(`
        SELECT t.* FROM tasks t
        JOIN users u ON t.created_by = u.id
        WHERE t.status IN ('todo', 'in_progress')
          AND t.is_personal = false
          AND u.company_id = $2
        ORDER BY t.is_pinned DESC, (t.assigned_to = $1) DESC, t.created_at DESC
      `, [req.user.id, req.user.company_id]);
      return res.json(tasks.rows);
    } else {
      const tasks = await pool.query(`
        SELECT DISTINCT t.*
        FROM tasks t
        JOIN users u ON t.created_by = u.id
        LEFT JOIN team_members tm ON t.team_id = tm.team_id AND tm.user_id = $1
        WHERE u.company_id = $2 
          AND (t.assigned_to = $1 OR tm.user_id IS NOT NULL)
          AND t.status IN ('todo', 'in_progress')
          AND t.is_personal = false
        ORDER BY t.is_pinned DESC, t.created_at DESC
      `, [req.user.id, req.user.company_id]);
      return res.json(tasks.rows);
    }
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch tasks' });
  }
});

// GET /api/tasks/me/personal – current user's personal tasks
router.get('/me/personal', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  try {
    const personalTasks = await pool.query(
      `SELECT * FROM tasks WHERE assigned_to = $1 AND team_id IS NULL AND is_recurring = false AND parent_task_id IS NULL
       ORDER BY is_pinned DESC, created_at DESC`,
      [req.user.id]
    );
    
    const recurring = await pool.query(
      `SELECT p.id as parent_id, p.title, p.description, p.recurrence_type, p.recurrence_time, p.recurrence_day, p.recurrence_date, p.priority, p.is_pinned,
              child.id as task_id, child.due_date, child.status, child.completed_at, child.on_time, child.completed_by, child.reminder_at
       FROM tasks p
       LEFT JOIN LATERAL (
         SELECT * FROM tasks c
         WHERE c.parent_task_id = p.id
         ORDER BY c.due_date DESC LIMIT 1
       ) child ON true
       WHERE p.assigned_to = $1 AND p.team_id IS NULL AND p.is_recurring = true
       ORDER BY p.is_pinned DESC, p.created_at DESC`,
      [req.user.id]
    );
    
    const combined = [
      ...personalTasks.rows,
      ...recurring.rows.map(r => ({
        id: r.task_id, title: r.title, description: r.description, due_date: r.due_date,
        status: r.status || 'todo', is_recurring: true, parent_task_id: r.parent_id,
        recurrence_type: r.recurrence_type, recurrence_time: r.recurrence_time,
        recurrence_day: r.recurrence_day, recurrence_date: r.recurrence_date, priority: r.priority, is_pinned: r.is_pinned,
        reminder_at: r.reminder_at, completed_at: r.completed_at, on_time: r.on_time, completed_by: r.completed_by,
      }))
    ];
    res.json(combined);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch personal tasks' });
  }
});

// GET /api/tasks/completed – completed non‑personal tasks
router.get('/completed', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
    const perms = await pool.query('SELECT can_report FROM permissions WHERE user_id = $1', [req.user.id]);
    if (!perms.rows.length || !perms.rows[0].can_report) {
      return res.status(403).json({ error: 'Not authorized to view completed tasks report' });
    }
  }
  try {
    const tasks = await pool.query(`
      SELECT t.*, u.username as completed_by_username, assignee.username as assigned_to_username
      FROM tasks t
      JOIN users creator ON t.created_by = creator.id
      LEFT JOIN users u ON t.completed_by = u.id
      LEFT JOIN users assignee ON t.assigned_to = assignee.id
      WHERE t.status = 'completed'
        AND t.is_personal = false
        AND creator.company_id = $1
      ORDER BY t.completed_at DESC
    `, [req.user.company_id]);
    res.json(tasks.rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch completed tasks' });
  }
});

// GET /api/tasks/report/all – all tasks for report
router.get('/report/all', authenticate, async (req, res) => {
  const pool = req.app.get('pool');

  if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
    const perms = await pool.query('SELECT can_report FROM permissions WHERE user_id = $1', [req.user.id]);
    if (!perms.rows.length || !perms.rows[0].can_report) {
      return res.status(403).json({ error: 'Not authorized to view report' });
    }
  }

  try {
    const tasks = await pool.query(`
      SELECT t.*, u.username as completed_by_username, assignee.username as assigned_to_username, creator.username as created_by_username
      FROM tasks t
      JOIN users creator ON t.created_by = creator.id
      LEFT JOIN users u ON t.completed_by = u.id
      LEFT JOIN users assignee ON t.assigned_to = assignee.id
      WHERE t.is_personal = false
        AND creator.company_id = $1
      ORDER BY t.created_at DESC
    `, [req.user.company_id]);
    res.json(tasks.rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch report tasks' });
  }
});

// PUT /api/tasks/:id – update task
router.put('/:id', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const io = req.app.get('io');
  
  const allowed = await canManageTask(pool, req.user, req.params.id);
  if (!allowed) return res.status(403).json({ error: 'Not authorized to manage this task' });

  const { title, description, assigned_to, team_id, estimated_minutes, due_date, status, reminder_at, priority, is_pinned } = req.body;
  try {
    const fields = [];
    const values = [];
    let index = 1;

    if (title !== undefined) { fields.push(`title = $${index++}`); values.push(title); }
    if (description !== undefined) { fields.push(`description = $${index++}`); values.push(description); }
    if (assigned_to !== undefined) { fields.push(`assigned_to = $${index++}`); values.push(assigned_to); }
    if (team_id !== undefined) { fields.push(`team_id = $${index++}`); values.push(team_id); }
    if (estimated_minutes !== undefined) { fields.push(`estimated_minutes = $${index++}`); values.push(estimated_minutes); }
    if (due_date !== undefined) { fields.push(`due_date = $${index++}`); values.push(due_date); }
    if (status !== undefined) { fields.push(`status = $${index++}`); values.push(status); }
    if (reminder_at !== undefined) { fields.push(`reminder_at = $${index++}`); values.push(reminder_at); }
    if (priority !== undefined) { fields.push(`priority = $${index++}`); values.push(priority); }
    if (is_pinned !== undefined) { fields.push(`is_pinned = $${index++}`); values.push(is_pinned); }

    if (fields.length === 0) return res.status(400).json({ error: 'No fields to update' });

    values.push(req.params.id);
    const query = `UPDATE tasks SET ${fields.join(', ')} WHERE id = $${index} RETURNING *`;
    const result = await pool.query(query, values);
    
    if (result.rows.length === 0) return res.status(404).json({ error: 'Task not found' });

    const updatedTask = result.rows[0];

    if (updatedTask.created_by && updatedTask.created_by !== req.user.id) {
      io.to(`user_${updatedTask.created_by}`).emit('taskUpdate', {
        message: `✏️ Task "${updatedTask.title}" was edited by ${req.user.username}`,
        task: updatedTask,
      });
    }
    if (updatedTask.assigned_to && updatedTask.assigned_to !== req.user.id) {
      io.to(`user_${updatedTask.assigned_to}`).emit('taskUpdate', {
        message: `✏️ Task "${updatedTask.title}" assigned to you was edited by ${req.user.username}`,
        task: updatedTask,
      });
    }

    res.json(updatedTask);
  } catch (err) {
    res.status(500).json({ error: 'Task update failed' });
  }
});

// DELETE /api/tasks/:id – admin or super_admin
router.delete('/:id', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const io = req.app.get('io');
  
  if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
    return res.status(403).json({ error: 'Only admin can delete tasks' });
  }

  const task = await pool.query(
    'SELECT t.*, u.company_id FROM tasks t JOIN users u ON t.created_by = u.id WHERE t.id = $1', 
    [req.params.id]
  );
  if (task.rows.length === 0 || task.rows[0].company_id !== req.user.company_id) {
    return res.status(404).json({ error: 'Task not found' });
  }

  try {
    await pool.query('DELETE FROM tasks WHERE id = $1', [req.params.id]);

    if (task.rows[0].created_by && task.rows[0].created_by !== req.user.id) {
      io.to(`user_${task.rows[0].created_by}`).emit('taskUpdate', {
        message: `🗑️ Task "${task.rows[0].title}" was deleted by ${req.user.username}`,
        taskId: req.params.id
      });
    }
    if (task.rows[0].assigned_to && task.rows[0].assigned_to !== req.user.id) {
      io.to(`user_${task.rows[0].assigned_to}`).emit('taskUpdate', {
        message: `🗑️ Task "${task.rows[0].title}" assigned to you was deleted by ${req.user.username}`,
        taskId: req.params.id
      });
    }

    res.json({ message: 'Task deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Deletion failed' });
  }
});

// PUT /api/tasks/:id/start
router.put('/:id/start', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const io = req.app.get('io');
  
  const task = await pool.query(
    'SELECT t.*, u.company_id FROM tasks t JOIN users u ON t.created_by = u.id WHERE t.id = $1', 
    [req.params.id]
  );
  if (task.rows.length === 0 || task.rows[0].company_id !== req.user.company_id) {
    return res.status(404).json({ error: 'Task not found' });
  }

  const isAdminOrSuper = (req.user.role === 'admin' || req.user.role === 'super_admin');
  const allowed = isAdminOrSuper || task.rows[0].assigned_to === req.user.id || 
    (task.rows[0].team_id && (await pool.query(
      'SELECT 1 FROM team_members WHERE team_id = $1 AND user_id = $2',
      [task.rows[0].team_id, req.user.id]
    )).rows.length > 0);

  if (!allowed) return res.status(403).json({ error: 'Not your task or team task' });
  if (task.rows[0].status !== 'todo') return res.status(400).json({ error: 'Task already started or completed' });

  const updated = await pool.query(
    `UPDATE tasks SET status = 'in_progress', started_at = NOW() WHERE id = $1 RETURNING *`,
    [req.params.id]
  );

  io.to(`user_${task.rows[0].created_by}`).emit('taskUpdate', {
    message: `Task "${task.rows[0].title}" started by ${req.user.username}`,
    task: updated.rows[0],
  });

  res.json(updated.rows[0]);
});

// PUT /api/tasks/:id/complete
router.put('/:id/complete', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const io = req.app.get('io');
  
  const task = await pool.query(
    'SELECT t.*, u.company_id FROM tasks t JOIN users u ON t.created_by = u.id WHERE t.id = $1', 
    [req.params.id]
  );
  if (task.rows.length === 0 || task.rows[0].company_id !== req.user.company_id) {
    return res.status(404).json({ error: 'Task not found' });
  }

  const isAdminOrSuper = (req.user.role === 'admin' || req.user.role === 'super_admin');
  const allowed = isAdminOrSuper || task.rows[0].assigned_to === req.user.id || 
    (task.rows[0].team_id && (await pool.query(
      'SELECT 1 FROM team_members WHERE team_id = $1 AND user_id = $2',
      [task.rows[0].team_id, req.user.id]
    )).rows.length > 0);

  if (!allowed) return res.status(403).json({ error: 'Not your task or team task' });
  if (task.rows[0].status !== 'todo' && task.rows[0].status !== 'in_progress') {
    return res.status(400).json({ error: 'Task cannot be completed' });
  }

  const completedAt = new Date();
  const startedAt = task.rows[0].started_at ? new Date(task.rows[0].started_at) : completedAt;
  const actualMinutes = Math.round((completedAt - startedAt) / 60000);
  let onTime = null;
  if (task.rows[0].estimated_minutes !== null) {
    onTime = actualMinutes <= task.rows[0].estimated_minutes;
  }

  const updated = await pool.query(
    `UPDATE tasks SET status = 'completed', completed_at = $1, on_time = $2, completed_by = $3, started_at = COALESCE(started_at, NOW()) WHERE id = $4 RETURNING *`,
    [completedAt, onTime, req.user.id, req.params.id]
  );

  if (task.rows[0].created_by && task.rows[0].created_by !== req.user.id) {
    io.to(`user_${task.rows[0].created_by}`).emit('taskUpdate', {
      message: `Task "${task.rows[0].title}" completed by ${req.user.username}`,
      task: updated.rows[0],
    });
  }
  if (task.rows[0].assigned_to && task.rows[0].assigned_to !== req.user.id) {
    io.to(`user_${task.rows[0].assigned_to}`).emit('taskUpdate', {
      message: `Task "${task.rows[0].title}" was completed by ${req.user.username}`,
      task: updated.rows[0],
    });
  }

  res.json(updated.rows[0]);
});

// PUT /api/tasks/:id/transfer
router.put('/:id/transfer', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const io = req.app.get('io');
  const { new_assignee_id } = req.body;

  if (!new_assignee_id) return res.status(400).json({ error: 'Missing new_assignee_id' });

  const task = await pool.query(
    'SELECT t.*, u.company_id FROM tasks t JOIN users u ON t.created_by = u.id WHERE t.id = $1', 
    [req.params.id]
  );
  if (task.rows.length === 0 || task.rows[0].company_id !== req.user.company_id) {
    return res.status(404).json({ error: 'Task not found' });
  }

  const isAdminOrSuper = (req.user.role === 'admin' || req.user.role === 'super_admin');
  if (!isAdminOrSuper && task.rows[0].assigned_to !== req.user.id) {
    return res.status(403).json({ error: 'Only the assignee or admin can transfer this task' });
  }

  const newUser = await pool.query('SELECT id, username, company_id FROM users WHERE id = $1', [new_assignee_id]);
  if (newUser.rows.length === 0 || newUser.rows[0].company_id !== req.user.company_id) {
    return res.status(400).json({ error: 'Target user not found in your company' });
  }

  const updated = await pool.query(
    `UPDATE tasks SET assigned_to = $1, status = 'todo', started_at = NULL, completed_at = NULL, completed_by = NULL WHERE id = $2 RETURNING *`,
    [new_assignee_id, req.params.id]
  );

  io.to(`user_${new_assignee_id}`).emit('newTask', {
    message: `Task "${task.rows[0].title}" transferred to you by ${req.user.username}`,
    task: updated.rows[0],
  });

  if (task.rows[0].created_by) {
    io.to(`user_${task.rows[0].created_by}`).emit('taskUpdate', {
      message: `Task "${task.rows[0].title}" transferred to ${newUser.rows[0].username} by ${req.user.username}`,
      task: updated.rows[0],
    });
  }

  res.json(updated.rows[0]);
});

// PUT /api/tasks/:id/cancel
router.put('/:id/cancel', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  try {
    const task = await pool.query(
      'SELECT t.*, u.company_id FROM tasks t JOIN users u ON t.created_by = u.id WHERE t.id = $1', 
      [req.params.id]
    );
    if (task.rows.length === 0 || task.rows[0].company_id !== req.user.company_id) {
      return res.status(404).json({ error: 'Task not found' });
    }

    const t = task.rows[0];
    const isAdminOrSuper = (req.user.role === 'admin' || req.user.role === 'super_admin');
    
    if (!isAdminOrSuper && t.assigned_to !== req.user.id) {
      return res.status(403).json({ error: 'You can only cancel tasks assigned to you' });
    }
    
    if (t.status === 'cancelled' || t.status === 'completed') {
      return res.status(400).json({ error: 'Task is already cancelled or completed' });
    }

    const updated = await pool.query(
      `UPDATE tasks SET status = 'cancelled', cancelled_by = $1, cancelled_at = NOW() WHERE id = $2 RETURNING *`,
      [req.user.id, req.params.id]
    );
    res.json(updated.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to cancel task' });
  }
});

// GET /api/tasks/personal/:userId
router.get('/personal/:userId', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const { userId } = req.params;

  const targetUser = await pool.query('SELECT company_id FROM users WHERE id = $1', [userId]);
  if (targetUser.rows.length === 0 || targetUser.rows[0].company_id !== req.user.company_id) {
    return res.status(403).json({ error: 'Unauthorized' });
  }

  if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
    const perms = await pool.query('SELECT can_view_staff_tasks FROM permissions WHERE user_id = $1', [req.user.id]);
    if (!perms.rows.length || !perms.rows[0].can_view_staff_tasks) {
      return res.status(403).json({ error: 'Not authorized to view staff tasks' });
    }
  }

  try {
    const tasks = await pool.query(
      `SELECT t.*, creator.username as created_by_username 
       FROM tasks t 
       LEFT JOIN users creator ON t.created_by = creator.id 
       WHERE t.assigned_to = $1 AND t.is_personal = true 
       ORDER BY t.created_at DESC`,
      [userId]
    );
    res.json(tasks.rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch personal tasks' });
  }
});

// GET /api/tasks/report
router.get('/report', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  
  if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
    const perms = await pool.query('SELECT can_report FROM permissions WHERE user_id = $1', [req.user.id]);
    if (!perms.rows.length || !perms.rows[0].can_report) {
      return res.status(403).json({ error: 'Not authorized to view report' });
    }
  }

  try {
    const overall = await pool.query(`
      SELECT COUNT(*) FILTER (WHERE t.on_time = true) AS on_time,
             COUNT(*) FILTER (WHERE t.on_time = false) AS delayed,
             COUNT(*) AS total
      FROM tasks t
      JOIN users u ON t.created_by = u.id
      WHERE t.status = 'completed' AND t.is_personal = false AND u.company_id = $1
    `, [req.user.company_id]);
    
    const byUser = await pool.query(`
      SELECT u.username,
             COUNT(*) FILTER (WHERE t.on_time = true) AS on_time,
             COUNT(*) FILTER (WHERE t.on_time = false) AS delayed
      FROM tasks t 
      JOIN users creator ON t.created_by = creator.id
      JOIN users u ON t.assigned_to = u.id
      WHERE t.status = 'completed' AND t.assigned_to IS NOT NULL AND t.is_personal = false AND creator.company_id = $1
      GROUP BY u.username
    `, [req.user.company_id]);
    
    res.json({ overall: overall.rows[0], byUser: byUser.rows });
  } catch (err) {
    res.status(500).json({ error: 'Report failed' });
  }
});

module.exports = router;