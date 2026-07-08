require('dotenv').config();
const { Pool } = require('pg');
const bcrypt = require('bcrypt');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function createAdmin() {
  const passwordHash = await bcrypt.hash('admin123', 10);
  await pool.query(
    'INSERT INTO users (username, email, password_hash, role) VALUES ($1,$2,$3,$4)',
    ['Admin', 'admin@example.com', passwordHash, 'admin']
  );
  console.log('Admin user created: admin@example.com / admin123');
  pool.end();
}

createAdmin().catch(console.error);