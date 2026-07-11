const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { authenticate } = require('../middleware/auth');

// 🔴 THE DATABASE UPGRADER (Run this to add the 'department' column!)
router.get('/fix-db', async (req, res) => {
  const pool = req.app.get('pool');
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS companies (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    
    await pool.query(`
      ALTER TABLE users 
      ADD COLUMN IF NOT EXISTS company_id INTEGER REFERENCES companies(id),
      ADD COLUMN IF NOT EXISTS password_hash VARCHAR(255),
      ADD COLUMN IF NOT EXISTS role VARCHAR(50) DEFAULT 'office_member',
      ADD COLUMN IF NOT EXISTS department VARCHAR(255);
    `);

    // Safely migrate any old "staff" users to "office_member" to prevent bugs
    await pool.query(`UPDATE users SET role = 'office_member' WHERE role = 'staff'`);
    
    res.status(200).send("✅ HIERARCHY UPGRADED! The 'department' column is added and roles are set.");
  } catch (err) {
    console.error(err);
    res.status(500).send(`❌ DB Fix Failed: ${err.message}`);
  }
});

// 1. POST /api/auth/login
router.post('/login', async (req, res) => {
  const pool = req.app.get('pool');
  const { email, password } = req.body;
  
  if (!email || !password) return res.status(400).json({ error: 'Email and password required.' });

  try {
    const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    const user = result.rows[0];
    if (!user) return res.status(401).json({ error: 'Invalid email or password.' });

    const dbPassword = user.password || user.password_hash;
    if (!dbPassword) return res.status(500).json({ error: 'Account error: No password in DB.' });

    const valid = await bcrypt.compare(password, dbPassword); 
    if (!valid) return res.status(401).json({ error: 'Invalid email or password.' });

    const secret = process.env.JWT_SECRET || 'emergency_fallback_secret_key_2026';
    const token = jwt.sign(
      { id: user.id, role: user.role, username: user.username, company_id: user.company_id, department: user.department },
      secret,
      { expiresIn: '8h' }
    );

    delete user.password;
    delete user.password_hash;
    res.json({ token, user });
  } catch (err) {
    res.status(500).json({ error: `Login Crash: ${err.message}` });
  }
});

// 2. POST /api/auth/register-owner
router.post('/register-owner', async (req, res) => {
  const pool = req.app.get('pool');
  const { companyName, username, email, password } = req.body;

  if (!companyName || !username || !email || !password) {
    return res.status(400).json({ error: 'All fields are required.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const companyResult = await client.query(
      'INSERT INTO companies (name) VALUES ($1) RETURNING id',
      [companyName]
    );
    const newCompanyId = companyResult.rows[0].id;

    const hashed = await bcrypt.hash(password, 10);
    
    // Assigns 'owner' role and default 'Executive' department
    const userResult = await client.query(
      'INSERT INTO users (company_id, username, email, password, role, department) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, username, email, role, department, company_id',
      [newCompanyId, username, email, hashed, 'owner', 'Executive']
    );

    await client.query('COMMIT');
    res.status(201).json(userResult.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') return res.status(400).json({ error: 'Email already exists.' });
    res.status(500).json({ error: `DB Crash: ${err.message}` });
  } finally {
    client.release();
  }
});

// 3. POST /api/auth/register-user
router.post('/register-user', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const { username, email, password, role, department } = req.body; // <--- Department added here

  if (req.user.role !== 'owner' && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Must be Owner or Admin to create users.' });
  }

  if (!username || !email || !password) {
    return res.status(400).json({ error: 'Username, email, and password are required.' });
  }

  try {
    const hashed = await bcrypt.hash(password, 10);
    
    // Exact mapping for your new hierarchy
    let newRole = 'office_member';
    if (role === 'admin') newRole = 'admin';
    if (role === 'head') newRole = 'head';

    const finalDepartment = (newRole === 'head') ? (department || 'General') : (department || null);

    const result = await pool.query(
      'INSERT INTO users (company_id, username, email, password, role, department) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, username, email, role, department, company_id',
      [req.user.company_id, username, email, hashed, newRole, finalDepartment]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(400).json({ error: 'Email already exists.' });
    res.status(500).json({ error: `Registration Crash: ${err.message}` });
  }
});

module.exports = router;