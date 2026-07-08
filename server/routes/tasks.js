const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const { calculateNextDue } = require('../utils/recurrenceHelper');

// Optimized helper – one query instead of three
async function canManageTask(pool, user, taskId) {
  if (user.role === 'admin') return true;
  const result = await pool.query(`
    SELECT t.id 
    FROM tasks t
    JOIN permissions p ON p.user_id = $1
    LEFT JOIN team_members tm ON tm.team_id = t.team_id AND tm.user_id = $1
    WHERE t.id = $2
      AND p.can_tasks = true
      AND (t.assigned_to = $1 OR tm.user_id IS NOT NULL)
  `, [user.id, taskId]);
  return result.rows.length > 0;
}

// POST /api/tasks – create a task
router.post('/', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const io = req.app.get('io');
  const {
    title, description, assigned_to, team_id, estimated_minutes, due_date,
    recurrence_type, recurrence_time, recurrence_day, recurrence_date,
    reminder_at
  } = req.body;

  if (!title) return res.status(400).json({ error: 'Title is required' });

  const isPersonalTask = (!assigned_to || assigned_to === req.user.id) && (!team_id || team_id === '');
  const isRecurring = !!recurrence_type;

  // Validate Team Assignment to prevent "Blind Team Assignment"
  if (team_id && req.user.role !== 'admin') {
    const teamCheck = await pool.query(
      'SELECT 1 FROM team_members WHERE team_id = $1 AND user_id = $2',
      [team_id, req.user.id]
    );
    if (teamCheck.rows.length === 0) {
      return res.status(403).json({ error: 'You are not authorized to assign tasks to this team.' });
    }
  }

  if (!isPersonalTask && !isRecurring && assigned_to) {
    if (req.user.role !== 'admin') {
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

    // Insert parent task
    const task = await client.query(
      `INSERT INTO tasks (title, description, assigned_to, team_id, created_by, estimated_minutes, due_date,
        is_personal, is_recurring, recurrence_type, recurrence_time, recurrence_day, recurrence_date, reminder_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       RETURNING *`,
      [
        title, description, effectiveAssignee, team_id || null, req.user.id, minutes,
        due_date || null, isPersonalTask, isRecurring, recurrence_type || null,
        recurrence_time || null, recurrence_day || null, recurrence_date || null, reminder_at || null
      ]
    );
    const parentTask = task.rows[0];

    // If recurring, create the first child instance
    if (isRecurring) {
      const nextDue = calculateNextDue(recurrence_type, recurrence_time, recurrence_day, recurrence_date, new Date());
      if (nextDue) {
        await client.query(
          `INSERT INTO tasks (title, description, assigned_to, created_by, due_date, is_personal, parent_task_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [title, description, req.user.id, req.user.id, nextDue, true, parentTask.id]
        );
      }
    }

    await client.query('COMMIT');
    
    // Send Real-Time Notifications
    if (!isRecurring && parentTask.assigned_to && parentTask.assigned_to !== req.user.id) {
      io.to(`user_${parentTask.assigned_to}`).emit('newTask', {
        message: `New task assigned: "${title}"`,
        task: parentTask,
      });
    }

    if (isPersonalTask && !isRecurring) {
      const admins = await pool.query('SELECT id FROM users WHERE role = $1', ['admin']);
      admins.rows.forEach(a => {
        io.to(`user_${a.id}`).emit('personalTaskCreated', {
          message: `ℹ️ ${req.user.username} created a personal task: "${title}"`,
          task: parentTask,
        });
      });
      const viewers = await pool.query('SELECT user_id FROM permissions WHERE can_view_staff_tasks = true');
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
    console.error(err);
    res.status(500).json({ error: 'Failed to create task' });
  } finally {
    client.release();
  }
});

// GET /api/tasks – active, non‑personal tasks
router.get('/', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  try {
    if (req.user.role === 'admin') {
      const tasks = await pool.query(`
        SELECT * FROM tasks
        WHERE status IN ('todo', 'in_progress')
          AND is_personal = false
        ORDER BY (assigned_to = $1) DESC, created_at DESC
      `, [req.user.id]);
      return res.json(tasks.rows);
    } else {
      const tasks = await pool.query(`
        SELECT DISTINCT t.*
        FROM tasks t
        LEFT JOIN team_members tm ON t.team_id = tm.team_id AND tm.user_id = $1
        WHERE (t.assigned_to = $1 OR tm.user_id IS NOT NULL)
          AND t.status IN ('todo', 'in_progress')
          AND t.is_personal = false
        ORDER BY t.created_at DESC
      `, [req.user.id]);
      return res.json(tasks.rows);
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch tasks' });
  }
});

// GET /api/tasks/me/personal – current user's personal tasks
router.get('/me/personal', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  try {
    const personalTasks = await pool.query(
      `SELECT * FROM tasks WHERE assigned_to = $1 AND team_id IS NULL AND is_recurring = false AND parent_task_id IS NULL
       ORDER BY created_at DESC`,
      [req.user.id]
    );
    
    const recurring = await pool.query(
      `SELECT p.id as parent_id, p.title, p.description, p.recurrence_type, p.recurrence_time, p.recurrence_day, p.recurrence_date,
              child.id as task_id, child.due_date, child.status, child.completed_at, child.on_time, child.completed_by, child.reminder_at
       FROM tasks p
       LEFT JOIN LATERAL (
         SELECT * FROM tasks c
         WHERE c.parent_task_id = p.id
         ORDER BY c.due_date DESC LIMIT 1
       ) child ON true
       WHERE p.assigned_to = $1 AND p.team_id IS NULL AND p.is_recurring = true
       ORDER BY p.created_at DESC`,
      [req.user.id]
    );
    
    const combined = [
      ...personalTasks.rows,
      ...recurring.rows.map(r => ({
        id: r.task_id,
        title: r.title,
        description: r.description,
        due_date: r.due_date,
        status: r.status || 'todo',
        is_recurring: true,
        parent_task_id: r.parent_id,
        recurrence_type: r.recurrence_type,
        recurrence_time: r.recurrence_time,
        recurrence_day: r.recurrence_day,
        recurrence_date: r.recurrence_date,
        reminder_at: r.reminder_at,
        completed_at: r.completed_at,
        on_time: r.on_time,
        completed_by: r.completed_by,
      }))
    ];
    res.json(combined);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch personal tasks' });
  }
});

// GET /api/tasks/completed – completed non‑personal tasks
router.get('/completed', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  if (req.user.role !== 'admin') {
    const perms = await pool.query('SELECT can_report FROM permissions WHERE user_id = $1', [req.user.id]);
    if (!perms.rows.length || !perms.rows[0].can_report) {
      return res.status(403).json({ error: 'Not authorized to view completed tasks report' });
    }
  }
  try {
    const tasks = await pool.query(`
      SELECT t.*, u.username as completed_by_username, assignee.username as assigned_to_username
      FROM tasks t
      LEFT JOIN users u ON t.completed_by = u.id
      LEFT JOIN users assignee ON t.assigned_to = assignee.id
      WHERE t.status = 'completed'
        AND t.is_personal = false
      ORDER BY t.completed_at DESC
    `);
    res.json(tasks.rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch completed tasks' });
  }
});

// GET /api/tasks/report/all – all tasks for report
router.get('/report/all', authenticate, async (req, res) => {
  const pool = req.app.get('pool');

  if (req.user.role !== 'admin') {
    const perms = await pool.query('SELECT can_report FROM permissions WHERE user_id = $1', [req.user.id]);
    if (!perms.rows.length || !perms.rows[0].can_report) {
      return res.status(403).json({ error: 'Not authorized to view report' });
    }
  }

  try {
    const tasks = await pool.query(`
      SELECT t.*, u.username as completed_by_username, assignee.username as assigned_to_username, creator.username as created_by_username
      FROM tasks t
      LEFT JOIN users u ON t.completed_by = u.id
      LEFT JOIN users assignee ON t.assigned_to = assignee.id
      LEFT JOIN users creator ON t.created_by = creator.id
      WHERE t.is_personal = false
      ORDER BY t.created_at DESC
    `);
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

  const { title, description, assigned_to, team_id, estimated_minutes, due_date, status, reminder_at } = req.body;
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
    console.error(err);
    res.status(500).json({ error: 'Task update failed' });
  }
});

// DELETE /api/tasks/:id – only admin
router.delete('/:id', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const io = req.app.get('io');
  
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Only admin can delete tasks' });
  }

  const task = await pool.query('SELECT * FROM tasks WHERE id = $1', [req.params.id]);
  if (task.rows.length === 0) return res.status(404).json({ error: 'Task not found' });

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
    console.error(err);
    res.status(500).json({ error: 'Deletion failed' });
  }
});

// PUT /api/tasks/:id/start
router.put('/:id/start', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const io = req.app.get('io');
  
  if (req.user.role !== 'staff' && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Only staff or admin can start tasks' });
  }

  const task = await pool.query('SELECT * FROM tasks WHERE id = $1', [req.params.id]);
  if (task.rows.length === 0) return res.status(404).json({ error: 'Task not found' });

  const allowed = task.rows[0].assigned_to === req.user.id || 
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
  
  if (req.user.role !== 'staff' && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Only staff or admin can complete tasks' });
  }

  const task = await pool.query('SELECT * FROM tasks WHERE id = $1', [req.params.id]);
  if (task.rows.length === 0) return res.status(404).json({ error: 'Task not found' });

  // Allow assignee or team members to complete, or admin
  const allowed = task.rows[0].assigned_to === req.user.id || 
    (task.rows[0].team_id && (await pool.query(
      'SELECT 1 FROM team_members WHERE team_id = $1 AND user_id = $2',
      [task.rows[0].team_id, req.user.id]
    )).rows.length > 0) ||
    req.user.role === 'admin';

  if (!allowed) return res.status(403).json({ error: 'Not your task or team task' });
  if (task.rows[0].status !== 'todo' && task.rows[0].status !== 'in_progress') {
    return res.status(400).json({ error: 'Task cannot be completed' });
  }

  const completedAt = new Date();
  const startedAt = task.rows[0].started_at ? new Date(task.rows[0].started_at) : completedAt;
  const actualMinutes = Math.round((completedAt - startedAt) / 60000);
  // FIX: on_time NULL if no estimated_minutes, otherwise compare
  let onTime = null;
  if (task.rows[0].estimated_minutes !== null) {
    onTime = actualMinutes <= task.rows[0].estimated_minutes;
  }

  const updated = await pool.query(
    `UPDATE tasks SET status = 'completed', completed_at = $1, on_time = $2, completed_by = $3, started_at = COALESCE(started_at, NOW()) WHERE id = $4 RETURNING *`,
    [completedAt, onTime, req.user.id, req.params.id]
  );

  // Notify creator and assignee (if different)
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

  const task = await pool.query('SELECT * FROM tasks WHERE id = $1', [req.params.id]);
  if (task.rows.length === 0) return res.status(404).json({ error: 'Task not found' });

  if (req.user.role !== 'admin' && task.rows[0].assigned_to !== req.user.id) {
    return res.status(403).json({ error: 'Only the assignee or admin can transfer this task' });
  }

  const newUser = await pool.query('SELECT id, username, role FROM users WHERE id = $1', [new_assignee_id]);
  if (newUser.rows.length === 0) {
    return res.status(400).json({ error: 'User not found' });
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

// PUT /api/tasks/:id/cancel – admin can cancel any task
router.put('/:id/cancel', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  try {
    const task = await pool.query('SELECT * FROM tasks WHERE id = $1', [req.params.id]);
    if (task.rows.length === 0) return res.status(404).json({ error: 'Task not found' });

    const t = task.rows[0];
    
    if (req.user.role !== 'admin' && t.assigned_to !== req.user.id) {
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
    console.error(err);
    res.status(500).json({ error: 'Failed to cancel task' });
  }
});

// GET /api/tasks/personal/:userId
router.get('/personal/:userId', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const { userId } = req.params;

  if (req.user.role !== 'admin') {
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
  
  if (req.user.role !== 'admin') {
    const perms = await pool.query('SELECT can_report FROM permissions WHERE user_id = $1', [req.user.id]);
    if (!perms.rows.length || !perms.rows[0].can_report) {
      return res.status(403).json({ error: 'Not authorized to view report' });
    }
  }

  try {
    const overall = await pool.query(`
      SELECT COUNT(*) FILTER (WHERE on_time = true) AS on_time,
             COUNT(*) FILTER (WHERE on_time = false) AS delayed,
             COUNT(*) AS total
      FROM tasks WHERE status = 'completed' AND is_personal = false
    `);
    const byUser = await pool.query(`
      SELECT u.username,
             COUNT(*) FILTER (WHERE t.on_time = true) AS on_time,
             COUNT(*) FILTER (WHERE t.on_time = false) AS delayed
      FROM tasks t JOIN users u ON t.assigned_to = u.id
      WHERE t.status = 'completed' AND t.assigned_to IS NOT NULL AND t.is_personal = false
      GROUP BY u.username
    `);
    res.json({ overall: overall.rows[0], byUser: byUser.rows });
  } catch (err) {
    res.status(500).json({ error: 'Report failed' });
  }
});

module.exports = router;