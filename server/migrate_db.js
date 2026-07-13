require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

async function runMasterMigration() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    console.log('🚀 Initiating Phase 1 Database Migration...');

    // 1. Ensure the companies table exists for our New Company flow
    await client.query(`
      CREATE TABLE IF NOT EXISTS companies (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT NOW()
      );
    `);
    console.log('✅ Companies table verified.');

    // 2. The Surgical Strike: Eradicate the "owner" role permanently
    const updateRoles = await client.query(`
      UPDATE users SET role = 'super_admin' WHERE role = 'owner';
    `);
    console.log(`✅ Role normalization complete. Converted ${updateRoles.rowCount} 'owner' account(s) to 'super_admin'.`);

    // 3. Upgrade the Tasks table to support our upcoming UI features
    await client.query(`
      ALTER TABLE tasks 
      ADD COLUMN IF NOT EXISTS priority VARCHAR(20) DEFAULT 'medium',
      ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN DEFAULT FALSE;
    `);
    console.log('✅ Tasks table upgraded (priority & is_pinned added).');

    await client.query('COMMIT');
    console.log('🎉 Phase 1 Migration Successfully Completed!');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Migration Failed:', err);
  } finally {
    client.release();
    pool.end();
  }
}

runMasterMigration();