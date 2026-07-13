require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

async function updateTasksDB() {
  try {
    console.log('Upgrading tasks table for Priority and Pinned features...');
    
    await pool.query(`
      ALTER TABLE tasks 
      ADD COLUMN IF NOT EXISTS priority VARCHAR(20) DEFAULT 'medium',
      ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN DEFAULT false;
    `);
    
    console.log('✅ Tasks table upgraded successfully! priority and is_pinned are live.');
  } catch (err) {
    console.error('❌ Error updating database:', err);
  } finally {
    pool.end();
  }
}

updateTasksDB();