const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { authenticate } = require('../middleware/auth');

// 1. POST /api/auth/login (For both Owners and Users)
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

    const valid = await bcrypt.compare(password, user.password); // Updated to match DB schema
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    // 🔴 SaaS UPGRADE: We are now attaching the company_id to their secure token!
    const token = jwt.sign(
      { id: user.id, role: user.role, username: user.username, company_id: user.company_id },
      process.env.JWT_SECRET,
      { expiresIn: '8h' }
    );

    // Return user info securely (without the password)
    const { password: userPassword, ...safeUser } = user;
    res.json({ token, user: safeUser });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Login failed.' });
  }
});

// 2. POST /api/auth/register-owner (Creates a new Company Workspace)
router.post('/register-owner', async (req, res) => {
  const pool = req.app.get('pool');
  const { companyName, username, email, password } = req.body;

  if (!companyName || !username || !email || !password) {
    return res.status(400).json({ error: 'Company Name, username, email, and password are required.' });
  }

  const client = await pool.connect();
  try {
    // 🔴 SaaS UPGRADE: We use a "Transaction" to guarantee both the Company AND User are created together.
    await client.query('BEGIN');

    // Step 1: Create the Company
    const companyResult = await client.query(
      'INSERT INTO companies (name) VALUES ($1) RETURNING id',
      [companyName]
    );
    const newCompanyId = companyResult.rows[0].id;

    // Step 2: Create the Owner linked to that Company
    const hashed = await bcrypt.hash(password, 10);
    const userResult = await client.query(
      'INSERT INTO users (company_id, username, email, password, role) VALUES ($1, $2, $3, $4, $5) RETURNING id, username, email, role, company_id',
      [newCompanyId, username, email, hashed, 'owner']
    );

    await client.query('COMMIT');
    res.status(201).json(userResult.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK'); // If anything fails, undo everything to prevent broken data
    if (err.code === '23505') {
      return res.status(400).json({ error: 'Email already exists.' });
    }
    console.error('Owner Registration Error:', err);
    res.status(500).json({ error: 'Registration failed.' });
  } finally {
    client.release();
  }
});

// 3. POST /api/auth/register-user (Owner/Admin creates new staff)
router.post('/register-user', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const { username, email, password, role } = req.body;

  // 🔴 SaaS UPGRADE: Only Owners and Admins can create new employees!
  if (req.user.role !== 'owner' && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Not authorized to create users. Must be an Owner or Admin.' });
  }

  if (!username || !email || !password) {
    return res.status(400).json({ error: 'Username, email, and password are required.' });
  }

  try {
    const hashed = await bcrypt.hash(password, 10);
    
    // Safety check: Don't let them accidentally create another owner
    const newRole = (role === 'admin') ? 'admin' : 'staff'; 
    
    // 🔴 SaaS UPGRADE: Secretly grab the creator's company_id and force it onto the new user
    const result = await pool.query(
      'INSERT INTO users (company_id, username, email, password, role) VALUES ($1, $2, $3, $4, $5) RETURNING id, username, email, role, company_id',
      [req.user.company_id, username, email, hashed, newRole]
    );
    
    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(400).json({ error: 'Email already exists.' });
    }
    console.error(err);
    res.status(500).json({ error: 'Registration failed.' });
  }
});

module.exports = router;