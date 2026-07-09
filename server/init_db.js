require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false // Required for Neon cloud
  }
});

const createTables = async () => {
  try {
    // ⚠️ DROP EXISTING TABLES: Safe right now because your DB is empty!
    // This wipes the old architecture so we can build the new SaaS structure cleanly.
    await pool.query(`
      DROP TABLE IF EXISTS team_members CASCADE;
      DROP TABLE IF EXISTS tasks CASCADE;
      DROP TABLE IF EXISTS teams CASCADE;
      DROP TABLE IF EXISTS users CASCADE;
      DROP TABLE IF EXISTS companies CASCADE;

      -- 1. Create Companies Table (Must be created first!)
      CREATE TABLE companies (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      -- 2. Create Users Table (Now strictly linked to a company)
      CREATE TABLE users (
        id SERIAL PRIMARY KEY,
        company_id INTEGER REFERENCES companies(id) ON DELETE CASCADE,
        username VARCHAR(255) NOT NULL,
        email VARCHAR(255) UNIQUE NOT NULL,
        password VARCHAR(255) NOT NULL,
        role VARCHAR(50) DEFAULT 'staff',
        profile_picture VARCHAR(255),
        mood VARCHAR(50),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      -- 3. Create Teams Table (Linked to company)
      CREATE TABLE teams (
        id SERIAL PRIMARY KEY,
        company_id INTEGER REFERENCES companies(id) ON DELETE CASCADE,
        name VARCHAR(255) NOT NULL,
        created_by INTEGER REFERENCES users(id),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      -- 4. Create Team Members Table
      CREATE TABLE team_members (
        team_id INTEGER REFERENCES teams(id) ON DELETE CASCADE,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        PRIMARY KEY (team_id, user_id)
      );

      -- 5. Create Tasks Table (Linked to company for strict privacy)
      CREATE TABLE tasks (
        id SERIAL PRIMARY KEY,
        company_id INTEGER REFERENCES companies(id) ON DELETE CASCADE,
        title VARCHAR(255) NOT NULL,
        description TEXT,
        assigned_to INTEGER REFERENCES users(id),
        created_by INTEGER REFERENCES users(id),
        due_date TIMESTAMP,
        is_personal BOOLEAN DEFAULT false,
        parent_task_id INTEGER REFERENCES tasks(id),
        status VARCHAR(50) DEFAULT 'pending',
        last_reminder_sent TIMESTAMP,
        reminder_sent BOOLEAN DEFAULT false,
        reminder_at TIMESTAMP,
        is_recurring BOOLEAN DEFAULT false,
        recurrence_type VARCHAR(50) CHECK (recurrence_type IN ('none', 'daily', 'weekly', 'monthly', 'yearly')),
        recurrence_time VARCHAR(50),
        recurrence_day VARCHAR(50),
        recurrence_date TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    
    console.log('✅ All SaaS database tables created successfully in Neon!');
    process.exit(0);
  } catch (err) {
    console.error('❌ Error creating tables:', err);
    process.exit(1);
  }
};

createTables();