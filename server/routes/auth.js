const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

// POST /api/auth/register (For New Company Creation)
router.post('/register', async (req, res) => {
  const pool = req.app.get('pool');
  const { company_name, email, password } = req.body;

  // Enforce strict validation
  if (!company_name || !email || !password) {
    return res.status(400).json({ error: 'Company Name, Email, and Password are required.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. Ensure email doesn't already exist
    const existing = await client.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'This email is already registered.' });
    }

    // 2. Create the new Company
    const compRes = await client.query(
      'INSERT INTO companies (name) VALUES ($1) RETURNING id',
      [company_name.trim()]
    );
    const newCompanyId = compRes.rows[0].id;

    // 3. Auto-generate the username and hash the password
    const generatedUsername = `${company_name.trim()} Admin`;
    const hashedPassword = await bcrypt.hash(password, 10);

    // 4. Create the Super Admin user linked to the new company
    const userRes = await client.query(
      `INSERT INTO users (username, email, password, role, company_id) 
       VALUES ($1, $2, $3, 'super_admin', $4) 
       RETURNING id, username, email, role, company_id`,
      [generatedUsername, email, hashedPassword, newCompanyId]
    );

    await client.query('COMMIT');

    const user = userRes.rows[0];
    const token = jwt.sign(
      { userId: user.id, role: user.role, company_id: user.company_id },
      process.env.JWT_SECRET || 'secret',
      { expiresIn: '7d' }
    );

    res.status(201).json({ user, token });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Registration Backend Error:', err);
    res.status(500).json({ error: 'Server error during registration.' });
  } finally {
    client.release();
  }
});

// POST /api/auth/login (Standard Login)
router.post('/login', async (req, res) => {
  const pool = req.app.get('pool');
  const { email, password } = req.body;
  
  if (!email || !password) return res.status(400).json({ error: 'Email and password required.' });

  try {
    const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    if (result.rows.length === 0) return res.status(400).json({ error: 'Invalid credentials.' });

    const user = result.rows[0];
    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return res.status(400).json({ error: 'Invalid credentials.' });

    const token = jwt.sign(
      { userId: user.id, role: user.role, company_id: user.company_id },
      process.env.JWT_SECRET || 'secret',
      { expiresIn: '7d' }
    );

    delete user.password; // Never send password back
    res.json({ user, token });
  } catch (err) {
    console.error('Login Backend Error:', err);
    res.status(500).json({ error: 'Server error during login.' });
  }
});

module.exports = router;