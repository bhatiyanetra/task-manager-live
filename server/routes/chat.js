const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');

async function emitDeletionUpdate(pool, io, convId, deletedMessageIds) {
  const latest = await pool.query(
    'SELECT content, file_url, sent_at FROM messages WHERE conversation_id = $1::uuid ORDER BY sent_at DESC LIMIT 1',
    [convId]
  );
  const newLastMsg = latest.rows.length > 0 ? (latest.rows[0].content?.substring(0, 30) || (latest.rows[0].file_url ? '📎 [Attachment]' : '')) : null;
  const newLastTime = latest.rows.length > 0 ? latest.rows[0].sent_at : null;

  const participants = await pool.query('SELECT user_id FROM conversation_participants WHERE conversation_id = $1::uuid', [convId]);
  const payload = { conversation_id: convId, messageId: deletedMessageIds[0], messageIds: deletedMessageIds, new_last_message: newLastMsg, new_last_time: newLastTime };

  io.to(`conv_${convId}`).emit('messageDeleted', payload);
  participants.rows.forEach(p => { io.to(`user_${p.user_id}`).emit('messageDeleted', payload); });
}

// GET /api/chat/conversations
router.get('/conversations', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  try {
    const directConvs = await pool.query(`
      SELECT c.id, c.type, c.team_id, other.username AS other_user, other.profile_picture AS other_avatar, other.mood AS other_mood, last_msg.content AS last_message, last_msg.sent_at AS last_time,
             (SELECT count(*)::int FROM messages m WHERE m.conversation_id = c.id AND m.is_read = false AND m.sender_id != $1::uuid) AS unread_count
      FROM conversations c
      JOIN conversation_participants cp ON cp.conversation_id = c.id
      LEFT JOIN LATERAL (SELECT u.username, u.profile_picture, u.mood FROM users u JOIN conversation_participants cp2 ON cp2.user_id = u.id WHERE cp2.conversation_id = c.id AND u.id != $1::uuid LIMIT 1) other ON true
      LEFT JOIN LATERAL (SELECT content, sent_at FROM messages m WHERE m.conversation_id = c.id ORDER BY m.sent_at DESC LIMIT 1) last_msg ON true
      WHERE cp.user_id = $1::uuid AND c.type = 'direct'
    `, [req.user.id]);

    const teamConvs = await pool.query(`
      SELECT c.id, c.type, t.name AS team_name, c.team_id, last_msg.content AS last_message, last_msg.sent_at AS last_time,
             (SELECT count(*)::int FROM messages m WHERE m.conversation_id = c.id AND m.is_read = false AND m.sender_id != $1::uuid) AS unread_count
      FROM conversations c
      JOIN teams t ON c.team_id = t.id
      JOIN conversation_participants cp ON cp.conversation_id = c.id
      LEFT JOIN LATERAL (SELECT content, sent_at FROM messages m WHERE m.conversation_id = c.id ORDER BY m.sent_at DESC LIMIT 1) last_msg ON true
      WHERE cp.user_id = $1::uuid AND c.type = 'team'
    `, [req.user.id]);

    res.json([...directConvs.rows, ...teamConvs.rows]);
  } catch (err) { res.status(500).json({ error: 'Failed to load conversations' }); }
});

// POST /api/chat/conversations
router.post('/conversations', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const userId = req.body.userId;
  if (!userId || typeof userId !== 'string' || userId.trim() === '') return res.status(400).json({ error: 'Invalid user to chat with' });
  if (userId === req.user.id) return res.status(400).json({ error: 'Cannot chat with yourself' });

  try {
    const targetUser = await pool.query('SELECT id FROM users WHERE id = $1::uuid', [userId]);
    if (targetUser.rows.length === 0) return res.status(404).json({ error: 'User not found' });
  } catch (err) { return res.status(400).json({ error: 'Invalid User ID format' }); }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query(`
      SELECT c.id FROM conversations c
      JOIN conversation_participants cp1 ON cp1.conversation_id = c.id AND cp1.user_id = $1::uuid
      JOIN conversation_participants cp2 ON cp2.conversation_id = c.id AND cp2.user_id = $2::uuid
      WHERE c.type = 'direct'
    `, [req.user.id, userId]);
    
    if (existing.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.json(existing.rows[0]);
    }

    const newConv = await client.query("INSERT INTO conversations (type) VALUES ('direct') RETURNING id");
    const convId = newConv.rows[0].id;
    await client.query('INSERT INTO conversation_participants (conversation_id, user_id) VALUES ($1::uuid, $2::uuid), ($1::uuid, $3::uuid)', [convId, req.user.id, userId]);
    await client.query('COMMIT');
    res.status(201).json({ id: convId });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: 'Creation failed' });
  } finally { client.release(); }
});

// GET /api/chat/conversations/:id/messages
router.get('/conversations/:id/messages', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const { id } = req.params;
  const limit = parseInt(req.query.limit) || 50;
  const offset = parseInt(req.query.offset) || 0;

  try {
    const part = await pool.query('SELECT 1 FROM conversation_participants WHERE conversation_id = $1::uuid AND user_id = $2::uuid', [id, req.user.id]);
    if (part.rows.length === 0) return res.status(403).json({ error: 'Not a participant' });

    // FIX: Added is_pinned
    const msgs = await pool.query(
      `SELECT m.id, m.content, m.sent_at, m.sender_id, m.file_url, m.file_type, m.reply_to, m.is_read, m.reactions, m.is_edited, m.is_pinned,
              u.username AS sender_username, u.profile_picture AS sender_avatar,
              (SELECT json_build_object('message_id', rm.id, 'content', left(rm.content, 100), 'sender_username', ru.username) 
               FROM messages rm JOIN users ru ON ru.id = rm.sender_id WHERE rm.id = m.reply_to) AS reply_preview
       FROM messages m JOIN users u ON m.sender_id = u.id
       WHERE m.conversation_id = $1::uuid 
       ORDER BY m.sent_at DESC
       LIMIT $2 OFFSET $3`,
      [id, limit, offset]
    );
    res.json(msgs.rows.reverse());
  } catch (err) { res.status(500).json({ error: 'Failed to get messages' }); }
});

// NEW: GET /api/chat/search (Global Message Search)
router.get('/search', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const { q } = req.query;
  if (!q || q.length < 2) return res.json([]);

  try {
    const msgs = await pool.query(
      `SELECT m.id, m.content, m.sent_at, m.conversation_id, u.username AS sender_username,
              c.type, t.name as team_name,
              (SELECT u2.username FROM conversation_participants cp 
               JOIN users u2 ON u2.id = cp.user_id 
               WHERE cp.conversation_id = c.id AND u2.id != $1::uuid LIMIT 1) as other_user
       FROM messages m 
       JOIN users u ON m.sender_id = u.id
       JOIN conversation_participants my_cp ON my_cp.conversation_id = m.conversation_id AND my_cp.user_id = $1::uuid
       JOIN conversations c ON c.id = m.conversation_id
       LEFT JOIN teams t ON c.team_id = t.id
       WHERE m.content ILIKE $2
       ORDER BY m.sent_at DESC LIMIT 20`,
      [req.user.id, `%${q}%`]
    );
    res.json(msgs.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Search failed' });
  }
});

// Batch delete messages
router.delete('/messages/batch', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const io    = req.app.get('io');
  const { messageIds } = req.body;
  if (!Array.isArray(messageIds) || messageIds.length === 0) return res.status(400).json({ error: 'No message IDs provided' });

  try {
    const isAdmin = req.user.role === 'admin';
    const validMsgs = await pool.query(
      `SELECT id, conversation_id FROM messages WHERE id = ANY($1::uuid[]) AND (sender_id = $2::uuid OR $3 = true)`,
      [messageIds, req.user.id, isAdmin]
    );
    if (validMsgs.rows.length === 0) return res.json({ deleted: [] });

    const validIds = validMsgs.rows.map(m => m.id);
    await pool.query('DELETE FROM messages WHERE id = ANY($1::uuid[])', [validIds]);

    const convMap = new Map();
    for (const msg of validMsgs.rows) {
      if (!convMap.has(msg.conversation_id)) convMap.set(msg.conversation_id, []);
      convMap.get(msg.conversation_id).push(msg.id);
    }
    for (const [convId, ids] of convMap.entries()) { await emitDeletionUpdate(pool, io, convId, ids); }
    res.json({ deleted: validIds });
  } catch (err) { res.status(500).json({ error: 'Batch deletion failed' }); }
});

// Single message delete
router.delete('/messages/:id', authenticate, async (req, res) => {
  const pool = req.app.get('pool');
  const io = req.app.get('io');
  try {
    const msg = await pool.query('SELECT * FROM messages WHERE id = $1::uuid', [req.params.id]);
    if (msg.rows.length === 0) return res.status(404).json({ error: 'Message not found' });
    if (msg.rows[0].sender_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Not authorized' });

    const convId = msg.rows[0].conversation_id;
    await pool.query('DELETE FROM messages WHERE id = $1::uuid', [req.params.id]);
    await emitDeletionUpdate(pool, io, convId, [req.params.id]);
    res.json({ message: 'Message deleted' });
  } catch (err) { res.status(500).json({ error: 'Failed to delete message' }); }
});

module.exports = router;