const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { authenticate } = require('../middleware/auth');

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
      { id: user.id, role: user.role, username: user.username, company_id: user.company_id },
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
    
    // FIXED: Inserting directly into the strictly required "password" column
    const userResult = await client.query(
      'INSERT INTO users (company_id, username, email, password, role) VALUES ($1, $2, $3, $4, $5) RETURNING id, username, email, role, company_id',
      [newCompanyId, username, email, hashed, 'owner']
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
  const { username, email, password, role } = req.body;

  if (req.user.role !== 'owner' && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Must be Owner or Admin.' });
  }

  try {
    const hashed = await bcrypt.hash(password, 10);
    const newRole = (role === 'admin') ? 'admin' : 'staff'; 
    
    // FIXED: Inserting directly into the strictly required "password" column
    const result = await pool.query(
      'INSERT INTO users (company_id, username, email, password, role) VALUES ($1, $2, $3, $4, $5) RETURNING id, username, email, role, company_id',
      [req.user.company_id, username, email, hashed, newRole]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(400).json({ error: 'Email already exists.' });
    res.status(500).json({ error: `Registration Crash: ${err.message}` });
  }
});

module.exports = router;