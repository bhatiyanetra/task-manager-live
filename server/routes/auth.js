const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { authenticate } = require('../middleware/auth');

// POST /api/auth/login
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

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = jwt.sign(
      { id: user.id, role: user.role, username: user.username },
      process.env.JWT_SECRET,
      { expiresIn: '8h' }
    );

    // Return user info (without password hash)
    const { password_hash, ...safeUser } = user;
    res.json({ token, user: safeUser });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Login failed.' });
  }
});

// POST /api/auth/register (create staff account)
router.post('/register', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const { username, email, password, role } = req.body;

  // Only admins (or staff with can_create_staff) can create accounts
  if (req.user.role !== 'admin') {
    const perms = await pool.query('SELECT can_create_staff FROM permissions WHERE user_id = $1', [req.user.id]);
    if (!perms.rows.length || !perms.rows[0].can_create_staff) {
      return res.status(403).json({ error: 'Not authorized to create users.' });
    }
  }

  if (!username || !email || !password) {
    return res.status(400).json({ error: 'Username, email, and password are required.' });
  }

  try {
    const hashed = await bcrypt.hash(password, 10);
    const newRole = role === 'admin' ? 'admin' : 'staff'; // never allow creating admins from this endpoint
    const result = await pool.query(
      'INSERT INTO users (username, email, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING id, username, email, role, created_at',
      [username, email, hashed, newRole]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(400).json({ error: 'Username or email already exists.' });
    }
    console.error(err);
    res.status(500).json({ error: 'Registration failed.' });
  }
});

// The /me endpoint is defined in server.js directly; not repeated here.

module.exports = router;