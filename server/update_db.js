require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

async function updateDB() {
  try {
    console.log('Upgrading database schema for Head/Member hierarchy...');
    
    // Adds the reports_to column, linking it to the users table
    await pool.query(`
      ALTER TABLE users 
      ADD COLUMN IF NOT EXISTS reports_to INTEGER REFERENCES users(id) ON DELETE SET NULL;
    `);
    
    console.log('✅ Database upgraded successfully! The reports_to column is live.');
  } catch (err) {
    console.error('❌ Error updating database:', err);
  } finally {
    pool.end();
  }
}

updateDB();