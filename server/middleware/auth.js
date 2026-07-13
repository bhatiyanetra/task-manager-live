const jwt = require('jsonwebtoken');

const authenticate = (req, res, next) => {
  const authHeader = req.header('Authorization');
  if (!authHeader) {
    return res.status(401).json({ error: 'Access denied. No token provided.' });
  }

  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer') {
    return res.status(401).json({ error: 'Malformed authorization header. Expected Bearer <token>.' });
  }

  const token = parts[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded; // Contains id, role, company_id, etc.
    next();
  } catch (error) {
    // Invalid or expired token
    res.status(401).json({ error: 'Invalid or expired token.' });
  }
};

// Middleware to check if the user is an Admin OR Super Admin
const requireAdmin = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Not authenticated.' });
  }
  // Allow both standard Admins and the Super Admin
  if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
    return res.status(403).json({ error: 'Admin resources access denied.' });
  }
  next();
};

// NEW: Strict middleware for Super Admin ONLY (Top of the hierarchy)
const requireSuperAdmin = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Not authenticated.' });
  }
  if (req.user.role !== 'super_admin') {
    return res.status(403).json({ error: 'Super Admin resources access denied. Only the workspace founder can perform this action.' });
  }
  next();
};

module.exports = { authenticate, requireAdmin, requireSuperAdmin };