const cron = require('node-cron');

function startOverdueTaskScheduler(pool, io) {
  // Run at 10:00, 14:00, 17:00 every day
  cron.schedule('0 10,14,17 * * *', async () => {
    console.log('🔔 Checking for overdue tasks...');
    try {
      // FIX: Changed to an UPDATE query to prevent notification spam
      // FIX: Only returning the exact columns needed to save memory
      const overdueTasks = await pool.query(`
        UPDATE tasks
        SET overdue_alert_sent = true
        WHERE status IN ('todo', 'in_progress')
          AND overdue_alert_sent = false
          AND (
            (due_date IS NOT NULL AND due_date < NOW())
            OR
            (due_date IS NULL AND created_at < NOW() - INTERVAL '3 days')
          )
        RETURNING id, title, due_date, assigned_to
      `);

      for (const task of overdueTasks.rows) {
        if (task.assigned_to) {
          io.to(`user_${task.assigned_to}`).emit('overdueAlert', {
            taskId: task.id,
            title: task.title,
            due_date: task.due_date,
            message: `⚠️ Task "${task.title}" is overdue!`
          });
        }
      }
    } catch (err) {
      console.error('Overdue task scheduler error:', err);
    }
  }, {
    timezone: 'Asia/Kolkata' 
  });

  console.log('✅ Overdue task scheduler started (10:00, 14:00, 17:00)');
}

module.exports = startOverdueTaskScheduler;