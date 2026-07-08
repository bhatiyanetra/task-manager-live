require('dotenv').config();
const { Pool } = require('pg'); 

// This now points to your cloud environment variable and requires secure SSL
const pool = new Pool({ 
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false
  }
}); 

pool.query("ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_recurrence_type_check; ALTER TABLE tasks ADD CONSTRAINT tasks_recurrence_type_check CHECK (recurrence_type IN ('none', 'daily', 'weekly', 'monthly', 'yearly'));")
.then(() => { 
  console.log('✅ Cloud database successfully updated!'); 
  process.exit(0); 
})
.catch((err) => {
  console.error('❌ Error updating database:', err);
  process.exit(1);
});