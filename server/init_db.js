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
    await pool.query(`
      -- Create Users Table
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        username VARCHAR(255) NOT NULL,
        email VARCHAR(255) UNIQUE NOT NULL,
        password VARCHAR(255) NOT NULL,
        role VARCHAR(50) DEFAULT 'user',
        profile_picture VARCHAR(255),
        mood VARCHAR(50),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      -- Create Teams Table
      CREATE TABLE IF NOT EXISTS teams (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        created_by INTEGER REFERENCES users(id),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      -- Create Team Members Table (Links users to teams)
      CREATE TABLE IF NOT EXISTS team_members (
        team_id INTEGER REFERENCES teams(id) ON DELETE CASCADE,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        PRIMARY KEY (team_id, user_id)
      );

      -- Create Tasks Table
      CREATE TABLE IF NOT EXISTS tasks (
        id SERIAL PRIMARY KEY,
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
    console.log('✅ All database tables created successfully in Neon!');
    process.exit(0);
  } catch (err) {
    console.error('❌ Error creating tables:', err);
    process.exit(1);
  }
};

createTables();