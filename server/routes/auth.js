const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { authenticate } = require('../middleware/auth');

// 1. POST /api/auth/login
router.post('/login', async (req, res) => {
  const pool = req.app.get('pool');
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  try {
    const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    const user = result.rows[0];
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    // FIXED: Switched back to password_hash to match your database
    const valid = await bcrypt.compare(password, user.password_hash); 
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = jwt.sign(
      { id: user.id, role: user.role, username: user.username, company_id: user.company_id },
      process.env.JWT_SECRET,
      { expiresIn: '8h' }
    );

    const { password_hash, ...safeUser } = user;
    res.json({ token, user: safeUser });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed.' });
  }
});

// 2. POST /api/auth/register-owner
router.post('/register-owner', async (req, res) => {
  const pool = req.app.get('pool');
  const { companyName, username, email, password } = req.body;

  if (!companyName || !username || !email || !password) {
    return res.status(400).json({ error: 'Company Name, username, email, and password are required.' });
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
    
    // FIXED: Switched back to password_hash here too
    const userResult = await client.query(
      'INSERT INTO users (company_id, username, email, password_hash, role) VALUES ($1, $2, $3, $4, $5) RETURNING id, username, email, role, company_id',
      [newCompanyId, username, email, hashed, 'owner']
    );

    await client.query('COMMIT');
    res.status(201).json(userResult.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      return res.status(400).json({ error: 'Email already exists.' });
    }
    console.error('Owner Registration Error:', err);
    res.status(500).json({ error: 'Registration failed.' });
  } finally {
    client.release();
  }
});

// 3. POST /api/auth/register-user
router.post('/register-user', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const { username, email, password, role } = req.body;

  if (req.user.role !== 'owner' && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Not authorized to create users. Must be an Owner or Admin.' });
  }

  if (!username || !email || !password) {
    return res.status(400).json({ error: 'Username, email, and password are required.' });
  }

  try {
    const hashed = await bcrypt.hash(password, 10);
    const newRole = (role === 'admin') ? 'admin' : 'staff'; 
    
    // FIXED: Switched back to password_hash here too
    const result = await pool.query(
      'INSERT INTO users (company_id, username, email, password_hash, role) VALUES ($1, $2, $3, $4, $5) RETURNING id, username, email, role, company_id',
      [req.user.company_id, username, email, hashed, newRole]
    );
    
    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(400).json({ error: 'Email already exists.' });
    }
    console.error('User Registration Error:', err);
    res.status(500).json({ error: 'Registration failed.' });
  }
});

module.exports = router;