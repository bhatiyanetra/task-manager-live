const jwt = require('jsonwebtoken');

module.exports = function (io, pool) {
  io.use((socket, next) => {
    const token = socket.handshake.auth.token;
    if (!token) return next(new Error('No token provided'));
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      socket.user = decoded;
      next();
    } catch (err) {
      return next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    console.log(`🔌 Secure socket connected: ${socket.id} (User ID: ${socket.user.id})`);
    socket.join(`user_${socket.user.id}`);

    socket.on('joinConversation', (conversationId) => {
      socket.join(`conv_${conversationId}`);
    });

    socket.on('leaveConversation', (conversationId) => {
      socket.leave(`conv_${conversationId}`);
    });

    // 1. Send Message
    socket.on('sendMessage', async (data) => {
      const { conversationId, content, replyTo, fileUrl, fileType } = data;
      const senderId = socket.user.id;
      if (!conversationId || (!content && !fileUrl)) return;

      try {
        const participant = await pool.query(
          'SELECT 1 FROM conversation_participants WHERE conversation_id = $1::uuid AND user_id = $2::uuid',
          [conversationId, senderId]
        );
        if (participant.rows.length === 0) return;

        const result = await pool.query(
          `INSERT INTO messages (conversation_id, sender_id, content, reply_to, file_url, file_type, sent_at, is_read, reactions, is_edited, is_pinned)
           VALUES ($1::uuid, $2::uuid, $3, $4::uuid, $5, $6, NOW(), FALSE, '{}'::jsonb, FALSE, FALSE)
           RETURNING *`,
          [conversationId, senderId, content || null, replyTo || null, fileUrl || null, fileType || null]
        );
        const msg = result.rows[0];

        const userRes = await pool.query('SELECT username, profile_picture FROM users WHERE id = $1::uuid', [senderId]);
        msg.sender_username = userRes.rows[0]?.username || 'Unknown';
        msg.sender_avatar = userRes.rows[0]?.profile_picture || null;
        msg.reply_preview = null;

        if (msg.reply_to) {
          const replyRes = await pool.query(
            `SELECT m.id as message_id, left(m.content, 100) as content, u.username as sender_username
             FROM messages m JOIN users u ON m.sender_id = u.id WHERE m.id = $1::uuid`,
            [msg.reply_to]
          );
          if (replyRes.rows.length > 0) msg.reply_preview = replyRes.rows[0];
        }

        // Emit to active conversation room
        io.to(`conv_${conversationId}`).emit('newMessage', msg);
        
        // Emit to all participants so they get notified even if they don't have chat open
        const allParticipants = await pool.query('SELECT user_id FROM conversation_participants WHERE conversation_id = $1::uuid', [conversationId]);
        allParticipants.rows.forEach(p => {
          io.to(`user_${p.user_id}`).emit('newMessage', msg);
        });
      } catch (err) {
        console.error('Error saving message:', err);
      }
    });

    // 2. Edit Message
    socket.on('editMessage', async ({ messageId, conversationId, newContent }) => {
      try {
        const msgCheck = await pool.query('SELECT sender_id FROM messages WHERE id = $1::uuid', [messageId]);
        if (msgCheck.rows.length === 0 || msgCheck.rows[0].sender_id !== socket.user.id) return;

        await pool.query(
          'UPDATE messages SET content = $1, is_edited = TRUE WHERE id = $2::uuid',
          [newContent, messageId]
        );

        io.to(`conv_${conversationId}`).emit('messageEdited', {
          messageId: messageId,
          newContent: newContent,
          is_edited: true
        });
      } catch (err) {
        console.error('Error editing message:', err);
      }
    });

    // 3. Forward Message
    socket.on('forwardMessage', async ({ message, targetConvIds }) => {
      const senderId = socket.user.id;
      if (!message || !targetConvIds || !Array.isArray(targetConvIds)) return;

      try {
        for (const convId of targetConvIds) {
          const part = await pool.query(
            'SELECT 1 FROM conversation_participants WHERE conversation_id = $1::uuid AND user_id = $2::uuid',
            [convId, senderId]
          );
          if (part.rows.length === 0) continue;

          const insert = await pool.query(
            `INSERT INTO messages (conversation_id, sender_id, content, file_url, file_type, sent_at, is_read, reactions, is_edited, is_pinned)
             VALUES ($1::uuid, $2::uuid, $3, $4, $5, NOW(), FALSE, '{}'::jsonb, FALSE, FALSE)
             RETURNING *`,
            [convId, senderId, message.content || null, message.file_url || null, message.file_type || null]
          );
          
          const msg = insert.rows[0];
          const userRes = await pool.query('SELECT username FROM users WHERE id = $1::uuid', [senderId]);
          msg.sender_username = userRes.rows[0]?.username || 'Unknown';

          io.to(`conv_${convId}`).emit('newMessage', msg);
        }
      } catch (err) {
        console.error('Forward error:', err);
      }
    });

    // 4. Mark as Read
    socket.on('markAsRead', async ({ conversationId, messageIds }) => {
      try {
        await pool.query(
          'UPDATE messages SET is_read = TRUE WHERE id = ANY($1::uuid[]) AND sender_id != $2::uuid',
          [messageIds, socket.user.id]
        );
        io.to(`conv_${conversationId}`).emit('messagesRead', { conversationId, messageIds });
      } catch (err) {
        console.error('Error marking as read:', err);
      }
    });

    // 5. Toggle Reactions
    socket.on('toggleReaction', async ({ messageId, conversationId, emoji }) => {
      try {
        const msgRes = await pool.query('SELECT reactions FROM messages WHERE id = $1::uuid', [messageId]);
        if (msgRes.rows.length === 0) return;
        
        let reactions = msgRes.rows[0].reactions || {};
        const userIdStr = String(socket.user.id);

        if (reactions[userIdStr] === emoji) delete reactions[userIdStr];
        else reactions[userIdStr] = emoji;

        await pool.query('UPDATE messages SET reactions = $1 WHERE id = $2::uuid', [reactions, messageId]);
        io.to(`conv_${conversationId}`).emit('reactionUpdated', { messageId, reactions });
      } catch (err) {
        console.error('Error toggling reaction:', err);
      }
    });

    // 6. Typing Indicators (NEW)
    socket.on('typing', ({ conversationId, isTyping }) => {
      socket.to(`conv_${conversationId}`).emit('userTyping', {
        userId: socket.user.id,
        username: socket.user.username,
        conversationId,
        isTyping
      });
    });

    // 7. Toggle Pin Message (NEW)
    socket.on('togglePin', async ({ messageId, conversationId, isPinned }) => {
      try {
        await pool.query('UPDATE messages SET is_pinned = $1 WHERE id = $2::uuid', [isPinned, messageId]);
        io.to(`conv_${conversationId}`).emit('messagePinned', { messageId, isPinned });
      } catch (err) {
        console.error('Error pinning message:', err);
      }
    });

    socket.on('disconnect', () => {
      console.log(`❌ Socket disconnected: ${socket.id}`);
    });
  });
};