require('dotenv').config();
const express = require('express');
const https = require('https');
const http = require('http');
const fs = require('fs');
const socketIo = require('socket.io');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const path = require('path');
const { Pool } = require('pg');
const { authenticate } = require('./middleware/auth');
const startOverdueTaskScheduler = require('./scheduler');

const app = express();

// --- SSL / HTTP Fallback Setup ---
let server;
try {
  const options = {
    key: fs.readFileSync(path.join(__dirname, '192.168.1.4+3-key.pem')),
    cert: fs.readFileSync(path.join(__dirname, '192.168.1.4+3.pem'))
  };
  // FIX: remove 'const' so the outer 'server' gets assigned
  server = https.createServer(options, app);
  console.log('🔒 HTTPS certificates found. Starting secure server.');
} catch (err) {
  console.log('⚠️ HTTPS certificates not found. Falling back to standard HTTP.');
  server = http.createServer(app);
}

const io = socketIo(server, { 
  cors: { origin: process.env.CLIENT_ORIGIN || '*' },
  pingTimeout: 60000,
  pingInterval: 25000,
});
const pool = new Pool({ 
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false // Required by Neon for secure cloud connections
  }
});

app.use(cors());
app.use(express.json());
app.set('pool', pool);
app.set('io', io);

// ---------- Rate Limiting ----------
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20, // limit each IP to 20 login attempts per window
  message: { error: 'Too many login attempts. Please try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);

// ---------- Routes ----------
app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/tasks', require('./routes/tasks'));
app.use('/api/teams', require('./routes/teams'));
app.use('/api/chat', require('./routes/chat'));
app.use('/api/upload', require('./routes/upload'));

// ---------- Special /me route (only one definition) ----------
app.get('/api/auth/me', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  try {
    const user = await pool.query(
      'SELECT id, username, email, role, profile_picture, mood, created_at FROM users WHERE id = $1',
      [req.user.id]
    );
    if (user.rows.length === 0) return res.status(404).json({ error: 'User not found' });
    res.json(user.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to get user' });
  }
});

// ---------- Socket.io ----------
require('./socketHandler')(io, pool);

// ---------- Serve uploaded files ----------
const uploadsPath = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsPath)) {
  fs.mkdirSync(uploadsPath, { recursive: true });
}
app.use('/uploads', express.static(uploadsPath));

// ---------- Serve React frontend ----------
app.use(express.static(path.join(__dirname, '../client/build')));
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../client/build', 'index.html'));
});

// ---------- Helper: calculate next due (moved to a shared module) ----------
// Now imported from ./utils/recurrenceHelper
const { calculateNextDue } = require('./utils/recurrenceHelper');

const PORT = process.env.PORT || 4000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Server running on port ${PORT}`);

  // Overdue task alerts (from scheduler.js)
  startOverdueTaskScheduler(pool, io);

  // ===== Due‑soon reminders (every 5 minutes) =====
  setInterval(async () => {
    try {
      const dueSoon = await pool.query(`
        SELECT id, title, assigned_to, due_date, created_by
        FROM tasks
        WHERE due_date IS NOT NULL
          AND due_date - INTERVAL '3 hours' <= NOW()
          AND due_date > NOW()
          AND status NOT IN ('completed', 'cancelled')
          AND (last_reminder_sent IS NULL OR last_reminder_sent < NOW() - INTERVAL '24 hours')
      `);

      const taskIdsToUpdate = [];

      for (const task of dueSoon.rows) {
        io.to(`user_${task.assigned_to}`).emit('taskReminder', {
          message: `⏰ Task "${task.title}" is due in less than 3 hours (${new Date(task.due_date).toLocaleString()}).`,
          taskId: task.id
        });
        if (task.created_by) {
          io.to(`user_${task.created_by}`).emit('taskReminder', {
            message: `⏰ Task "${task.title}" assigned by you is due in less than 3 hours.`,
            taskId: task.id
          });
        }
        taskIdsToUpdate.push(task.id);
      }

      if (taskIdsToUpdate.length > 0) {
        await pool.query('UPDATE tasks SET last_reminder_sent = NOW() WHERE id = ANY($1)', [taskIdsToUpdate]);
      }
    } catch (err) {
      console.error('Due‑soon reminder error:', err);
    }
  }, 5 * 60 * 1000);

  // ===== User‑set reminders (every 1 minute) =====
  setInterval(async () => {
    try {
      const now = new Date();
      const result = await pool.query(
        `UPDATE tasks SET reminder_sent = true
         WHERE reminder_at <= $1 AND reminder_sent = false
         AND status NOT IN ('completed', 'cancelled')
         RETURNING id, title, assigned_to`,
        [now]
      );
      for (const task of result.rows) {
        if (task.assigned_to) {
          io.to(`user_${task.assigned_to}`).emit('taskReminder', {
            message: `⏰ Reminder: "${task.title}"`,
            taskId: task.id,
            playAlarm: true,
          });
        }
      }
    } catch (err) {
      console.error('Reminder checker error:', err);
    }
  }, 60 * 1000);

  // ===== Recurring task generator (every 1 minute) =====
  setInterval(async () => {
    try {
      const parents = await pool.query(`
        SELECT p.*,
               (SELECT due_date FROM tasks c WHERE c.parent_task_id = p.id ORDER BY c.due_date DESC LIMIT 1) as last_due
        FROM tasks p
        WHERE p.is_recurring = true
          AND (NOT EXISTS (SELECT 1 FROM tasks c WHERE c.parent_task_id = p.id)
               OR (SELECT due_date FROM tasks c WHERE c.parent_task_id = p.id ORDER BY c.due_date DESC LIMIT 1) <= NOW())
      `);

      for (const parent of parents.rows) {
        const nextDue = calculateNextDue(
          parent.recurrence_type,
          parent.recurrence_time,
          parent.recurrence_day,
          parent.recurrence_date,
          new Date()
        );
        if (nextDue) {
          await pool.query(
            `INSERT INTO tasks (title, description, assigned_to, created_by, due_date, is_personal, parent_task_id)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [parent.title, parent.description, parent.assigned_to, parent.created_by, nextDue, true, parent.id]
          );
          io.to(`user_${parent.assigned_to}`).emit('newTask', {
            message: `🔁 New recurring task: "${parent.title}"`,
            task: { id: parent.id, title: parent.title, due_date: nextDue }
          });
        }
      }
    } catch (err) {
      console.error('Recurring task generator error:', err);
    }
  }, 60 * 1000);
});