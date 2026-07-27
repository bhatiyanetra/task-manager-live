import { useState, useEffect, useRef, useCallback } from 'react';
import { toast } from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';
import API from '../api';
import socket from '../socket';

export default function Chat({
  conversations,
  setConversations,
  contacts,
  unreadCounts,
  setUnreadCounts,
  processedIdsRef,
  activeConvRef,
}) {
  const { user } = useAuth();

  // ---------- State ----------
  const [activeConversation, setActiveConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [typingUsers, setTypingUsers] = useState({});
  const [showSidebar, setShowSidebar] = useState(true);         // Mobile toggle
  const [showReactionPicker, setShowReactionPicker] = useState(null); // { messageId }
  const [editingMessage, setEditingMessage] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [forwardMessage, setForwardMessage] = useState(null);
  const [dragOver, setDragOver] = useState(false);

  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const typingTimeoutRef = useRef(null);

  // ---------- Load messages for active conversation ----------
  useEffect(() => {
    if (!activeConversation) return;
    activeConvRef.current = activeConversation.id;

    API.get(`/chat/conversations/${activeConversation.id}/messages`)
      .then(res => setMessages(res.data))
      .catch(() => toast.error('Failed to load messages'));

    // Clear unread count for this conversation
    setUnreadCounts(prev => ({ ...prev, [activeConversation.id]: 0 }));
  }, [activeConversation]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Socket.io listeners ----------
  useEffect(() => {
    const handleNewMessage = (msg) => {
      // Prevent duplicate processing
      if (processedIdsRef.current.has(msg.id)) return;
      processedIdsRef.current.add(msg.id);

      const convId = String(msg.conversation_id);

      // If message belongs to current active conversation, add it instantly
      if (convId === String(activeConvRef.current)) {
        setMessages(prev => {
          if (prev.some(m => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
        // Scroll to bottom
        setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
      }

      // Update conversation list preview
      setConversations(prev =>
        prev.map(c =>
          String(c.id) === convId
            ? { ...c, last_message: msg.content?.substring(0, 40) || (msg.fileUrl ? '📎 File' : ''), last_time: msg.sent_at }
            : c
        )
      );

      // Increment unread count if conversation is not active
      if (msg.sender_id !== user?.id && convId !== String(activeConvRef.current)) {
        setUnreadCounts(prev => ({ ...prev, [convId]: (prev[convId] || 0) + 1 }));
      }
    };

    const handleMessageDeleted = (data) => {
      setMessages(prev => prev.filter(m => m.id !== data.message.id));
      // Refresh conversation list
      API.get('/chat/conversations').then(res => setConversations(res.data)).catch(() => {});
    };

    const handleMessageEdited = (data) => {
      setMessages(prev =>
        prev.map(m => (m.id === data.message.id ? { ...m, content: data.message.content, edited: true } : m))
      );
    };

    const handleTyping = (data) => {
      if (String(data.conversationId) === String(activeConversation?.id)) {
        setTypingUsers(prev => ({ ...prev, [data.userId]: data.username }));
        clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = setTimeout(() => {
          setTypingUsers(prev => {
            const next = { ...prev };
            delete next[data.userId];
            return next;
          });
        }, 3000);
      }
    };

    socket.on('newMessage', handleNewMessage);
    socket.on('messageDeleted', handleMessageDeleted);
    socket.on('messageEdited', handleMessageEdited);
    socket.on('typing', handleTyping);

    return () => {
      socket.off('newMessage', handleNewMessage);
      socket.off('messageDeleted', handleMessageDeleted);
      socket.off('messageEdited', handleMessageEdited);
      socket.off('typing', handleTyping);
    };
  }, [user, activeConversation]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Scroll to bottom on new messages ----------
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // ---------- Send text message ----------
  const sendMessage = useCallback(async () => {
    if (!input.trim() && !dragOver) return;
    if (!activeConversation) return toast.error('Select a conversation first');

    const text = input.trim();
    setInput('');

    try {
      const res = await API.post(`/chat/conversations/${activeConversation.id}/messages`, {
        content: text,
        sender_id: user.id,
      });
      socket.emit('sendMessage', {
        ...res.data,
        conversation_id: activeConversation.id,
      });
    } catch (err) {
      toast.error('Failed to send message');
    }
  }, [input, activeConversation, user, dragOver]);

  // ---------- File upload ----------
  const handleFileUpload = useCallback(async (file) => {
    if (!file) return;
    if (!activeConversation) return toast.error('Select a conversation first');

    const formData = new FormData();
    formData.append('file', file);

    try {
      const { data } = await API.post('/upload', formData);
      const fileUrl = data.imageUrl;                      // ✅ Fixed: matches backend
      const fileType = data.resource_type || 'image';

      const res = await API.post(`/chat/conversations/${activeConversation.id}/messages`, {
        content: '',
        file_url: fileUrl,
        file_type: fileType,
        sender_id: user.id,
      });

      socket.emit('sendMessage', {
        ...res.data,
        conversation_id: activeConversation.id,
      });
    } catch (err) {
      toast.error('File upload failed');
    }
  }, [activeConversation, user]);

  // ---------- Typing indicator ----------
  const handleTyping = useCallback(() => {
    if (!activeConversation) return;
    socket.emit('typing', {
      conversationId: activeConversation.id,
      userId: user.id,
      username: user.username,
    });
  }, [activeConversation, user]);

  // ---------- Delete message ----------
  const deleteMessage = async (messageId) => {
    try {
      await API.delete(`/chat/messages/${messageId}`);
      socket.emit('deleteMessage', { messageId, conversation_id: activeConversation.id });
    } catch (err) {
      toast.error('Failed to delete message');
    }
  };

  // ---------- Edit message ----------
  const editMessage = async (messageId, newContent) => {
    try {
      const res = await API.put(`/chat/messages/${messageId}`, { content: newContent });
      socket.emit('editMessage', { message: res.data, conversation_id: activeConversation.id });
      setEditingMessage(null);
    } catch (err) {
      toast.error('Failed to edit message');
    }
  };

  // ---------- Reactions ----------
  const addReaction = async (messageId, reaction) => {
    try {
      await API.post(`/chat/messages/${messageId}/reactions`, { reaction, user_id: user.id });
      setShowReactionPicker(null);
      // Optimistic UI update could be added here; refetch for simplicity
      API.get(`/chat/conversations/${activeConversation.id}/messages`).then(res => setMessages(res.data));
    } catch (err) {
      toast.error('Failed to add reaction');
    }
  };

  // ---------- Forward message ----------
  const forwardMessageTo = async (targetConversationId) => {
    if (!forwardMessage) return;
    try {
      await API.post(`/chat/conversations/${targetConversationId}/messages`, {
        content: forwardMessage.content,
        file_url: forwardMessage.file_url,
        file_type: forwardMessage.file_type,
        sender_id: user.id,
        forwarded: true,
      });
      setForwardMessage(null);
      toast.success('Message forwarded');
    } catch (err) {
      toast.error('Forward failed');
    }
  };

  // ---------- Drag & Drop ----------
  const onDrop = useCallback((e) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFileUpload(file);
  }, [handleFileUpload]);

  // ---------- Render ----------
  // The backend already resolves the display name per-conversation
  // (other_user for direct chats, team_name for team chats) - there's no
  // participant_id field to look up against `contacts`.
  const getConvLabel = (conv) => conv?.type === 'team' ? (conv.team_name || 'Team') : (conv?.other_user || 'Unknown');
  const getConvAvatarLetter = (conv) => getConvLabel(conv)?.charAt(0)?.toUpperCase() || '?';
  const visibleConversations = conversations.filter(c => getConvLabel(c).toLowerCase().includes(searchQuery.toLowerCase()));

  return (
    <div className="flex h-full max-h-[calc(100vh-120px)] glass rounded-3xl overflow-hidden border border-white/[0.05] shadow-2xl">
      {/* ---------- Sidebar ---------- */}
      <div className={`${showSidebar ? 'flex' : 'hidden'} md:flex flex-col w-full md:w-80 flex-shrink-0 border-r border-white/[0.05] bg-[#0a0d14]`}>
        {/* Search */}
        <div className="p-4 border-b border-white/[0.05]">
          <div className="flex items-center gap-2">
            <button onClick={() => setShowSearch(!showSearch)} className="p-2 rounded-xl glass-hover">
              <svg className="w-5 h-5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
            </button>
            {showSearch && (
              <input
                autoFocus
                placeholder="Search conversations..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="flex-1 glass-input h-10 text-sm"
              />
            )}
          </div>
        </div>

        {/* Conversation list */}
        <div className="flex-1 overflow-y-auto custom-scrollbar">
          {visibleConversations.map(conv => {
            const isActive = activeConversation?.id === conv.id;
            const unread = unreadCounts[conv.id] || 0;
            const label = getConvLabel(conv);
            return (
              <button
                key={conv.id}
                onClick={() => { setActiveConversation(conv); setShowSidebar(false); }}
                className={`w-full flex items-center gap-3 px-4 py-4 text-left transition-all ${isActive ? 'bg-indigo-500/10 border-l-[3px] border-l-indigo-500' : 'glass-hover border-l-[3px] border-l-transparent'}`}
              >
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-indigo-500 to-purple-500 flex items-center justify-center text-white font-bold text-sm">
                  {getConvAvatarLetter(conv)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between items-baseline">
                    <span className="text-sm font-bold text-white truncate">{label}</span>
                    <span className="text-[10px] text-gray-500">{conv.last_time ? new Date(conv.last_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-xs text-gray-400 truncate">{conv.last_message || 'No messages yet'}</span>
                    {unread > 0 && (
                      <span className="w-5 h-5 flex items-center justify-center bg-rose-500 text-white text-[10px] font-bold rounded-full ml-1">{unread > 99 ? '99+' : unread}</span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Mobile sidebar toggle */}
        <button
          onClick={() => setShowSidebar(false)}
          className="md:hidden p-3 border-t border-white/[0.05] text-gray-400 text-sm font-bold"
        >
          Close contacts
        </button>
      </div>

      {/* ---------- Main Chat Area ---------- */}
      <div className={`${!showSidebar ? 'flex' : 'hidden'} md:flex flex-1 flex-col bg-[#0a0d14]`}>
        {activeConversation ? (
          <>
            {/* Header */}
            <div className="flex items-center gap-3 px-5 py-4 border-b border-white/[0.05]">
              <button onClick={() => setShowSidebar(true)} className="md:hidden p-1 rounded-lg glass-hover">
                <svg className="w-5 h-5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
              </button>
              <div className="w-9 h-9 rounded-full bg-indigo-500/20 flex items-center justify-center text-sm font-bold text-white">
                {getConvAvatarLetter(activeConversation)}
              </div>
              <div className="flex-1">
                <h3 className="text-sm font-bold text-white">{getConvLabel(activeConversation)}</h3>
                {Object.values(typingUsers).length > 0 && (
                  <p className="text-xs text-emerald-400 animate-pulse">
                    {Object.values(typingUsers).join(', ')} typing...
                  </p>
                )}
              </div>
            </div>

            {/* Messages */}
            <div
              className="flex-1 overflow-y-auto custom-scrollbar p-5 space-y-4"
              onDragOver={e => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={onDrop}
            >
              {dragOver && (
                <div className="absolute inset-0 bg-indigo-500/10 border-2 border-dashed border-indigo-500 rounded-3xl flex items-center justify-center z-10">
                  <p className="text-2xl text-indigo-400 font-bold">Drop file to send</p>
                </div>
              )}
              {messages.map(msg => (
                <div key={msg.id} className={`flex ${msg.sender_id === user.id ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[75%] rounded-2xl p-4 ${msg.sender_id === user.id ? 'bg-indigo-500/20 border border-indigo-500/30' : 'glass'}`}>
                    {/* File attachment */}
                    {msg.file_url && (
                      <div className="mb-2">
                        {msg.file_type === 'image' ? (
                          <img src={msg.file_url} alt="" className="max-w-full rounded-xl max-h-60 object-cover" />
                        ) : (
                          <a href={msg.file_url} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-indigo-400 underline text-sm">
                            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                            {msg.file_type === 'raw' ? 'Download File' : 'View Attachment'}
                          </a>
                        )}
                      </div>
                    )}
                    {/* Text content */}
                    {msg.content && (
                      <>
                        {editingMessage?.id === msg.id ? (
                          <div className="flex gap-2">
                            <input
                              autoFocus
                              defaultValue={msg.content}
                              onKeyDown={e => {
                                if (e.key === 'Enter') editMessage(msg.id, e.target.value);
                                if (e.key === 'Escape') setEditingMessage(null);
                              }}
                              className="flex-1 glass-input h-9 text-sm"
                            />
                            <button onClick={() => setEditingMessage(null)} className="text-gray-400 text-sm">Cancel</button>
                          </div>
                        ) : (
                          <p className="text-sm text-gray-100">{msg.content}</p>
                        )}
                      </>
                    )}
                    {/* Reactions */}
                    {msg.reactions?.length > 0 && (
                      <div className="flex gap-1 mt-1">
                        {msg.reactions.map((r, i) => (
                          <span key={i} className="text-xs bg-white/[0.05] px-1.5 py-0.5 rounded-full">{r.reaction}</span>
                        ))}
                      </div>
                    )}
                    {/* Timestamp & Actions */}
                    <div className="flex items-center justify-between mt-2">
                      <span className="text-[10px] text-gray-500">{new Date(msg.sent_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button onClick={() => setShowReactionPicker(msg.id)} className="text-gray-500 hover:text-white text-xs">😀</button>
                        {msg.sender_id === user.id && (
                          <>
                            <button onClick={() => setEditingMessage(msg)} className="text-gray-500 hover:text-white text-xs">✏️</button>
                            <button onClick={() => deleteMessage(msg.id)} className="text-gray-500 hover:text-rose-400 text-xs">🗑️</button>
                          </>
                        )}
                        <button onClick={() => setForwardMessage(msg)} className="text-gray-500 hover:text-white text-xs">↗️</button>
                      </div>
                    </div>
                    {/* Reaction Picker */}
                    {showReactionPicker === msg.id && (
                      <div className="flex gap-1 mt-2 bg-white/[0.05] p-1 rounded-lg">
                        {['👍','❤️','😂','😮','😢','😡'].map(emoji => (
                          <button key={emoji} onClick={() => addReaction(msg.id, emoji)} className="text-lg hover:scale-125 transition-transform">{emoji}</button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>

            {/* Input Bar */}
            <form
              onSubmit={e => { e.preventDefault(); sendMessage(); }}
              className="p-4 border-t border-white/[0.05] flex items-center gap-2"
            >
              <label className="p-2 rounded-xl glass-hover cursor-pointer">
                <svg className="w-5 h-5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" /></svg>
                <input
                  type="file"
                  className="hidden"
                  onChange={e => handleFileUpload(e.target.files[0])}
                />
              </label>
              <input
                ref={inputRef}
                value={input}
                onChange={e => { setInput(e.target.value); handleTyping(); }}
                placeholder="Type a message..."
                className="flex-1 glass-input h-11 text-sm"
              />
              <button type="submit" disabled={!input.trim()} className="p-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white transition-all">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" /></svg>
              </button>
            </form>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center">
              <svg className="w-16 h-16 text-gray-500 mx-auto mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>
              <h3 className="text-lg font-bold text-white">Select a conversation</h3>
              <p className="text-sm text-gray-500">Choose from your contacts to start messaging</p>
            </div>
          </div>
        )}
      </div>

      {/* Forward Modal */}
      {forwardMessage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="glass rounded-3xl p-6 w-full max-w-sm">
            <h3 className="text-lg font-bold text-white mb-4">Forward Message</h3>
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {conversations.map(conv => (
                <button
                  key={conv.id}
                  onClick={() => forwardMessageTo(conv.id)}
                  className="w-full text-left px-4 py-2 glass-hover rounded-xl text-sm text-white"
                >
                  {getConvLabel(conv)}
                </button>
              ))}
            </div>
            <button onClick={() => setForwardMessage(null)} className="mt-4 w-full py-2 text-sm font-bold text-gray-400 hover:text-white">Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}