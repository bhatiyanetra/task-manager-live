const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');

async function canManageTeams(pool, user) {
  if (user.role === 'admin') return true;
  const perms = await pool.query('SELECT can_teams FROM permissions WHERE user_id = $1', [user.id]);
  return perms.rows.length > 0 && perms.rows[0].can_teams;
}

router.post('/', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const io = req.app.get('io');
  
  const allowed = await canManageTeams(pool, req.user);
  if (!allowed) return res.status(403).json({ error: 'Not authorized to manage teams' });

  const { name, description, members } = req.body;
  const client = await pool.connect();
  
  try {
    await client.query('BEGIN');
    
    const result = await client.query(
      'INSERT INTO teams (name, description, created_by) VALUES ($1, $2, $3) RETURNING *',
      [name, description, req.user.id]
    );
    const teamId = result.rows[0].id;

    const convResult = await client.query(
      "INSERT INTO conversations (type, team_id) VALUES ('team', $1) RETURNING id",
      [teamId]
    );
    const convId = convResult.rows[0].id;

    await client.query(
      'INSERT INTO conversation_participants (conversation_id, user_id) VALUES ($1, $2)',
      [convId, req.user.id]
    );

    if (members && Array.isArray(members) && members.length > 0) {
      const validUsers = await client.query(
        'SELECT id FROM users WHERE id = ANY($1)',
        [members]
      );
      const validUserIds = validUsers.rows.map(u => u.id);

      if (validUserIds.length > 0) {
        // FIX: Use int[] if IDs are integers, text[] if UUIDs. I'll assume integer IDs.
        await client.query(
          `INSERT INTO team_members (team_id, user_id) 
           SELECT $1, unnest($2::int[]) 
           ON CONFLICT DO NOTHING`,
          [teamId, validUserIds]
        );

        await client.query(
          `INSERT INTO conversation_participants (conversation_id, user_id) 
           SELECT $1, unnest($2::int[]) 
           ON CONFLICT DO NOTHING`,
          [convId, validUserIds]
        );

        for (const userId of validUserIds) {
          io.to(`user_${userId}`).emit('newTeam', {
            message: `You have been added to team "${name}"`,
            teamId: teamId,
          });
        }
      }
    }

    await client.query('COMMIT');
    res.status(201).json({ team: result.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Team creation error:', err);
    res.status(500).json({ error: 'Team creation failed' });
  } finally {
    client.release();
  }
});

router.get('/', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  try {
    if (req.user.role === 'admin') {
      const teams = await pool.query('SELECT * FROM teams ORDER BY created_at DESC');
      return res.json(teams.rows);
    } else {
      const teams = await pool.query(`
        SELECT t.* FROM teams t
        JOIN team_members tm ON tm.team_id = t.id
        WHERE tm.user_id = $1
        ORDER BY t.created_at DESC
      `, [req.user.id]);
      return res.json(teams.rows);
    }
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch teams' });
  }
});

router.get('/:id', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  try {
    const team = await pool.query('SELECT * FROM teams WHERE id = $1', [req.params.id]);
    if (team.rows.length === 0) return res.status(404).json({ error: 'Team not found' });

    if (req.user.role !== 'admin') {
      const member = await pool.query(
        'SELECT 1 FROM team_members WHERE team_id = $1 AND user_id = $2',
        [req.params.id, req.user.id]
      );
      if (member.rows.length === 0) return res.status(403).json({ error: 'Access denied' });
    }

    const members = await pool.query(`
      SELECT u.id, u.username, u.email, u.role
      FROM team_members tm
      JOIN users u ON tm.user_id = u.id
      WHERE tm.team_id = $1
    `, [req.params.id]);

    res.json({ team: team.rows[0], members: members.rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch team' });
  }
});

router.put('/:id', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const allowed = await canManageTeams(pool, req.user);
  if (!allowed) return res.status(403).json({ error: 'Not authorized to manage teams' });

  const { name, description } = req.body;
  try {
    await pool.query(
      'UPDATE teams SET name = $1, description = $2 WHERE id = $3',
      [name, description, req.params.id]
    );
    res.json({ message: 'Team updated' });
  } catch (err) {
    res.status(500).json({ error: 'Update failed' });
  }
});

router.delete('/:id', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const allowed = await canManageTeams(pool, req.user);
  if (!allowed) return res.status(403).json({ error: 'Not authorized to manage teams' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('UPDATE tasks SET team_id = NULL WHERE team_id = $1', [req.params.id]);
    await client.query('DELETE FROM conversations WHERE team_id = $1', [req.params.id]);
    await client.query('DELETE FROM team_members WHERE team_id = $1', [req.params.id]);
    await client.query('DELETE FROM teams WHERE id = $1', [req.params.id]);
    await client.query('COMMIT');
    res.json({ message: 'Team deleted successfully' });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Failed to delete team' });
  } finally {
    client.release();
  }
});

router.post('/:id/members', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const io = req.app.get('io');
  const allowed = await canManageTeams(pool, req.user);
  if (!allowed) return res.status(403).json({ error: 'Not authorized to manage teams' });

  const { userId } = req.body;
  try {
    const user = await pool.query('SELECT id FROM users WHERE id = $1', [userId]);
    if (user.rows.length === 0) return res.status(404).json({ error: 'User not found' });

    await pool.query(
      'INSERT INTO team_members (team_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [req.params.id, userId]
    );

    const conv = await pool.query(
      "SELECT id FROM conversations WHERE team_id = $1 AND type = 'team'",
      [req.params.id]
    );
    
    if (conv.rows.length > 0) {
      await pool.query(
        'INSERT INTO conversation_participants (conversation_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [conv.rows[0].id, userId]
      );
    }

    const team = await pool.query('SELECT name FROM teams WHERE id = $1', [req.params.id]);
    io.to(`user_${userId}`).emit('newTeam', {
      message: `You have been added to team "${team.rows[0].name}"`,
      teamId: req.params.id
    });

    res.json({ message: 'Member added' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to add member' });
  }
});

router.delete('/:id/members/:userId', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const io = req.app.get('io');
  
  const allowed = await canManageTeams(pool, req.user);
  if (!allowed) return res.status(403).json({ error: 'Not authorized to manage teams' });

  if (String(req.params.userId) === String(req.user.id)) {
    return res.status(400).json({ error: 'You cannot remove yourself while managing the team.' });
  }

  try {
    await pool.query(
      'DELETE FROM team_members WHERE team_id = $1 AND user_id = $2',
      [req.params.id, req.params.userId]
    );

    const conv = await pool.query(
      "SELECT id FROM conversations WHERE team_id = $1 AND type = 'team'",
      [req.params.id]
    );
    
    if (conv.rows.length > 0) {
      await pool.query(
        'DELETE FROM conversation_participants WHERE conversation_id = $1 AND user_id = $2',
        [conv.rows[0].id, req.params.userId]
      );
    }

    const removedUser = await pool.query('SELECT username FROM users WHERE id = $1', [req.params.userId]);
    const team = await pool.query('SELECT name FROM teams WHERE id = $1', [req.params.id]);
    
    if (removedUser.rows.length > 0 && team.rows.length > 0) {
      io.to(`user_${req.params.userId}`).emit('removedFromTeam', {
        message: `You have been removed from team "${team.rows[0].name}".`,
        teamId: req.params.id
      });
    }

    res.json({ message: 'Member removed' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to remove member' });
  }
});

module.exports = router;