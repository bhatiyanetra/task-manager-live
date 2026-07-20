const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');          // ✅ matches your package.json
const jwt = require('jsonwebtoken');
const { authenticate } = require('../middleware/auth');

// POST /api/auth/register-owner  (New Company – no username field)
router.post('/register-owner', async (req, res) => {
  const pool = req.app.get('pool');
  const { company_name, email, password } = req.body;

  if (!company_name || !email || !password) {
    return res.status(400).json({ error: 'Company Name, Email, and Password are required.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Check for existing email
    const existing = await client.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Email already registered.' });
    }

    // Create the company
    const compRes = await client.query(
      'INSERT INTO companies (name) VALUES ($1) RETURNING id',
      [company_name.trim()]
    );
    const newCompanyId = compRes.rows[0].id;

    // Auto-generate username
    const generatedUsername = `${company_name.trim()} Admin`;
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create the super_admin user
    const userRes = await client.query(
      `INSERT INTO users (username, email, password, role, company_id)
       VALUES ($1, $2, $3, 'super_admin', $4)
       RETURNING id, username, email, role, company_id`,
      [generatedUsername, email, hashedPassword, newCompanyId]
    );

    await client.query('COMMIT');

    const user = userRes.rows[0];
    const token = jwt.sign(
      { id: user.id, role: user.role, company_id: user.company_id },
      process.env.JWT_SECRET || 'emergency_fallback_secret_key_2026',
      { expiresIn: '7d' }
    );

    res.status(201).json({ user, token });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('register-owner error:', err);
    res.status(500).json({ error: 'Server error during registration.' });
  } finally {
    client.release();
  }
});

// POST /api/auth/register-user  (Admin creates staff)
router.post('/register-user', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const { username, email, password, role } = req.body;

  // Only admin / super_admin can create users
  if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
    return res.status(403).json({ error: 'Not authorized.' });
  }

  if (!username || !email || !password) {
    return res.status(400).json({ error: 'Username, email, and password are required.' });
  }

  try {
    const existing = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      return res.status(400).json({ error: 'Email already registered.' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const newRole = role === 'admin' ? 'admin' : role === 'head' ? 'head' : 'member';

    const result = await pool.query(
      `INSERT INTO users (company_id, username, email, password, role)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, username, email, role, company_id`,
      [req.user.company_id, username, email, hashedPassword, newRole]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('register-user error:', err);
    if (err.code === '23505') return res.status(400).json({ error: 'Email already exists.' });
    res.status(500).json({ error: 'Server error.' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const pool = req.app.get('pool');
  const { email, password } = req.body;

  if (!email || !password) return res.status(400).json({ error: 'Email and password required.' });

  try {
    const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    if (result.rows.length === 0) return res.status(401).json({ error: 'Invalid credentials.' });

    const user = result.rows[0];
    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return res.status(401).json({ error: 'Invalid credentials.' });

    const token = jwt.sign(
      { id: user.id, role: user.role, company_id: user.company_id },
      process.env.JWT_SECRET || 'emergency_fallback_secret_key_2026',
      { expiresIn: '7d' }
    );

    delete user.password;
    res.json({ user, token });
  } catch (err) {
    console.error('login error:', err);
    res.status(500).json({ error: 'Server error during login.' });
  }
});

module.exports = router;