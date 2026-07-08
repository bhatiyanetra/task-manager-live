require('dotenv').config();
const { Pool } = require('pg');
const bcrypt = require('bcrypt');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function createAdmins() {
  const admins = [
    { username: 'heet', email: 'heet@gmail.com', password: 'heet123' },
    { username: 'twinkal', email: 'twinkal@gmail.com', password: 'twinkal123' },
    { username: 'neel', email: 'neel@gmail.com', password: 'neel123' }
  ];

  for (const admin of admins) {
    try {
      const hashed = await bcrypt.hash(admin.password, 10);
      const res = await pool.query(
        'INSERT INTO users (username, email, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING id',
        [admin.username, admin.email, hashed, 'admin']
      );
      console.log(`Created admin ${admin.username} with id ${res.rows[0].id}`);
    } catch (err) {
      console.error(`❌ Failed to create ${admin.username}:`, err.message);
      if (err.code === '23505') {
        console.log(`   -> A user with that email or username already exists.`);
      }
    }
  }

  pool.end();
}

createAdmins();