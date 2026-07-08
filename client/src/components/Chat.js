import { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { toast } from 'react-hot-toast';
import socket from '../socket';
import API from '../api';
import EmojiPicker from 'emoji-picker-react';

/* ---------- Helpers ---------- */
const fmtTime = (d) => d ? new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
const fmtDateLabel = (d) => {
  if (!d) return '';
  const date = new Date(d); const now = new Date(); const yest = new Date(now); yest.setDate(yest.getDate() - 1);
  if (date.toDateString() === now.toDateString()) return 'Today';
  if (date.toDateString() === yest.toDateString()) return 'Yesterday';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};
const getLastMessageTimeDisplay = (dateStr) => {
  if (!dateStr) return '';
  const date = new Date(dateStr); const now = new Date(); const yest = new Date(now); yest.setDate(yest.getDate() - 1);
  if (date.toDateString() === now.toDateString()) return fmtTime(date);
  if (date.toDateString() === yest.toDateString()) return 'Yesterday';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

const getUnreadText = (count) => {
  if (!count || count <= 0) return null;
  if (count === 1) return '1 new message';
  if (count === 2) return '2 new messages';
  if (count === 3) return '3 new messages';
  if (count === 4) return '4 new messages';
  return '4+ new messages';
};

const urlRegex = /(https?:\/\/|ftp:\/\/)[^\s<]+/gi;
function linkify(text, selectMode) {
  if (!text) return text;
  const matches = [...text.matchAll(urlRegex)];
  if (matches.length === 0) return text;
  const result = []; let lastIndex = 0;
  matches.forEach((match, idx) => {
    const url = match[0]; const start = match.index;
    if (start > lastIndex) result.push(<span key={`text-${lastIndex}`}>{text.substring(lastIndex, start)}</span>);
    result.push(<a key={`link-${start}-${idx}`} href={url} target="_blank" rel="noopener noreferrer" className="text-indigo-600 font-medium hover:underline break-all" onClick={(e) => { if(selectMode) e.preventDefault(); e.stopPropagation(); }}>{url}</a>);
    lastIndex = start + url.length;
  });
  if (lastIndex < text.length) result.push(<span key={`text-end`}>{text.substring(lastIndex)}</span>);
  return result;
}

// WhatsApp style quick reactions
const WHATSAPP_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

export default function Chat({ conversations, setConversations, contacts, unreadCounts, setUnreadCounts, processedIdsRef, activeConvRef }) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [activeConv, setActiveConv]       = useState(null);
  const [messages, setMessages]           = useState([]);
  const [input, setInput]                 = useState('');
  
  // States
  const [showInputEmoji, setShowInputEmoji] = useState(false);
  const [pickerTab, setPickerTab] = useState('emoji');
  const [gifs, setGifs] = useState([]);
  
  // UI States
  const [fullscreenMedia, setFullscreenMedia] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [zoomScale, setZoomScale] = useState(1);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedMsgs, setSelectedMsgs] = useState(new Set());
  const [activeMenuId, setActiveMenuId] = useState(null);
  const [menuAnchor, setMenuAnchor] = useState({ top: 0, left: 0, bottom: 0, right: 0, width: 0, height: 0 }); 
  const [searchQuery, setSearchQuery] = useState('');
  const [replyMsg, setReplyMsg]           = useState(null);
  const [editMsg, setEditMsg]             = useState(null);
  const [forwardModal, setForwardModal]   = useState(null);
  const [selectedForward, setSelectedForward] = useState([]);
  const [taskModal, setTaskModal]         = useState(null);

  // New Elite Features States
  const [typingUsers, setTypingUsers]     = useState({}); 
  const [globalSearchQuery, setGlobalSearchQuery] = useState('');
  const [globalSearchResults, setGlobalSearchResults] = useState(null);
  const [isSearching, setIsSearching] = useState(false);

  // Pagination states
  const [msgOffset, setMsgOffset] = useState(0);
  const [hasMoreMsgs, setHasMoreMsgs] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const fileRef = useRef(null);
  const bottomRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const searchInputRef = useRef(null);
  const chatInputRef = useRef(null);
  const typingTimeoutRef = useRef(null);

  const activeConvObj = conversations.find(c => c.id === activeConv);
  const isTeamChat = activeConvObj?.type === 'team';

  useEffect(() => {
    fetch('https://g.tenor.com/v1/trending?key=LIVDSRZULELA&limit=50').then(r=>r.json()).then(data => {
      if(data.results) setGifs(data.results);
    }).catch(()=>{});
  }, []);

  useEffect(() => { activeConvRef.current = activeConv; }, [activeConv, activeConvRef]);
  useEffect(() => { if (!fullscreenMedia) setZoomScale(1); }, [fullscreenMedia]);

  /* ---------- Keyboard Shortcuts ---------- */
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.ctrlKey && e.altKey && e.key === '/') { e.preventDefault(); searchInputRef.current?.focus(); }
      if (e.key === 'Escape') {
        if (fullscreenMedia) setFullscreenMedia(null);
        else if (forwardModal) setForwardModal(null);
        else if (taskModal) setTaskModal(null);
        else if (globalSearchResults !== null) { setGlobalSearchResults(null); setGlobalSearchQuery(''); }
        else if (replyMsg || editMsg) { setReplyMsg(null); setEditMsg(null); setInput(''); }
        else if (selectMode) { setSelectMode(false); setSelectedMsgs(new Set()); }
        else if (activeConv) setActiveConv(null);
      }
      if (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault();
        const sorted = [...conversations].sort((a,b) => new Date(b.last_time||0) - new Date(a.last_time||0));
        if (!sorted.length) return;
        const idx = sorted.findIndex(c => c.id === activeConv);
        if (e.key === 'ArrowDown') setActiveConv(sorted[idx + 1 < sorted.length ? idx + 1 : 0].id);
        if (e.key === 'ArrowUp') setActiveConv(sorted[idx - 1 >= 0 ? idx - 1 : sorted.length - 1].id);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeConv, conversations, fullscreenMedia, forwardModal, taskModal, selectMode, replyMsg, editMsg, globalSearchResults]);

  /* ---------- Socket Listeners ---------- */
  useEffect(() => {
    if (!activeConv) return;
    setMsgOffset(0);
    setHasMoreMsgs(true);
    API.get(`/chat/conversations/${activeConv}/messages?limit=50&offset=0`).then(r => {
      setMessages(Array.isArray(r.data) ? r.data : []);
      if (r.data.length < 50) setHasMoreMsgs(false);
      setUnreadCounts(prev => ({ ...prev, [activeConv]: 0 }));
      const unreadIds = r.data.filter(m => !m.is_read && m.sender_id !== user.id).map(m => m.id);
      if (unreadIds.length) socket.emit('markAsRead', { conversationId: activeConv, messageIds: unreadIds });
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'auto' }), 50);
    }).catch(() => {});
      
    socket.emit('joinConversation', activeConv);

    const onMsg = (msg) => {
      if (msg.conversation_id !== activeConv) return;
      if (processedIdsRef.current.has(msg.id)) return;
      processedIdsRef.current.add(msg.id);
      setMessages(prev => {
        const withoutTemp = prev.filter(m => !(m.id && m.id.startsWith('temp-') && m.content === msg.content));
        return withoutTemp.some(m => m.id === msg.id) ? withoutTemp : [...withoutTemp, msg];
      });
      if (msg.sender_id !== user.id) socket.emit('markAsRead', { conversationId: activeConv, messageIds: [msg.id] });
      setUnreadCounts(prev => ({ ...prev, [activeConv]: 0 }));
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    };

    const onRead = ({ messageIds }) => setMessages(prev => prev.map(m => messageIds.includes(m.id) ? { ...m, is_read: true } : m));
    const onReaction = ({ messageId, reactions }) => setMessages(prev => prev.map(m => m.id === messageId ? { ...m, reactions } : m));
    const onEdit = ({ messageId, newContent }) => setMessages(prev => prev.map(m => m.id === messageId ? { ...m, content: newContent, is_edited: true } : m));
    const onPin = ({ messageId, isPinned }) => setMessages(prev => prev.map(m => m.id === messageId ? { ...m, is_pinned: isPinned } : m));
    const onDelete = ({ messageId, messageIds }) => setMessages(prev => prev.filter(m => !(messageIds && messageIds.includes(m.id)) && m.id !== messageId));
    
    const onTyping = ({ conversationId, username, isTyping }) => {
      setTypingUsers(prev => {
        const convTyping = prev[conversationId] || [];
        if (isTyping && !convTyping.includes(username)) return { ...prev, [conversationId]: [...convTyping, username] };
        if (!isTyping) return { ...prev, [conversationId]: convTyping.filter(u => u !== username) };
        return prev;
      });
    };

    socket.on('newMessage', onMsg);
    socket.on('messagesRead', onRead);
    socket.on('reactionUpdated', onReaction);
    socket.on('messageEdited', onEdit);
    socket.on('messagePinned', onPin);
    socket.on('messageDeleted', onDelete);
    socket.on('typing', onTyping);

    return () => {
      socket.off('newMessage', onMsg); socket.off('messagesRead', onRead);
      socket.off('reactionUpdated', onReaction); socket.off('messageEdited', onEdit);
      socket.off('messagePinned', onPin); socket.off('messageDeleted', onDelete); socket.off('typing', onTyping);
    };
  }, [activeConv, user?.id, setUnreadCounts, processedIdsRef]);

  /* ---------- Actions ---------- */
  const sendMsg = useCallback(() => {
    if (!input.trim() && !replyMsg && !editMsg) return;
    
    if (editMsg) {
      socket.emit('editMessage', { messageId: editMsg.id, conversationId: activeConv, newContent: input });
      setMessages(prev => prev.map(m => m.id === editMsg.id ? { ...m, content: input, is_edited: true } : m));
      setEditMsg(null); setInput(''); return;
    }

    const tempId = 'temp-' + Date.now();
    const optimisticMsg = {
      id: tempId, conversation_id: activeConv, sender_id: user.id, content: input,
      file_url: null, file_type: null, sent_at: new Date().toISOString(),
      sender_username: user.username, is_read: false, reactions: {}, is_pinned: false,
      reply_to: replyMsg?.id || null,
      reply_preview: replyMsg ? { message_id: replyMsg.id, content: replyMsg.content, sender_username: replyMsg.sender_username } : null
    };

    setMessages(prev => [...prev, optimisticMsg]);
    setConversations(prev => prev.map(c => c.id === activeConv ? { ...c, last_message: input, last_time: optimisticMsg.sent_at } : c));
    socket.emit('sendMessage', { conversationId: activeConv, content: input, replyTo: replyMsg?.id || null });
    
    socket.emit('typing', { conversationId: activeConv, isTyping: false });
    setInput(''); setReplyMsg(null);
    setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
  }, [input, activeConv, user, replyMsg, editMsg, setConversations]);

  const handleInputTyping = (e) => {
    setInput(e.target.value);
    if (!activeConv) return;
    socket.emit('typing', { conversationId: activeConv, isTyping: true });
    
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      socket.emit('typing', { conversationId: activeConv, isTyping: false });
    }, 2000);
  };

  const handleFileUpload = async (file) => {
    try {
      const fd = new FormData(); fd.append('file', file);
      const r = await API.post('/upload', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      const isVideo = file.type.startsWith('video/');
      const fileType = isVideo ? 'video' : (file.type.startsWith('image/') ? 'image' : 'file');
      socket.emit('sendMessage', { conversationId: activeConv, content: file.name, fileUrl: r.data.url, fileType });
    } catch (err) { toast.error('Upload failed'); }
  };

  const downloadFile = async (url, originalName) => {
    const filename = originalName || url.split('/').pop() || 'download';
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error("Network error");
      const blob = await response.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl; link.download = filename;
      document.body.appendChild(link); link.click(); document.body.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);
    } catch (err) {
      const link = document.createElement('a'); link.href = url; link.download = filename; link.target = '_blank';
      document.body.appendChild(link); link.click(); document.body.removeChild(link);
    }
  };

  const dragCounterRef = useRef(0);
  const onDragOver = (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; };
  const onDragEnter = (e) => { e.preventDefault(); dragCounterRef.current++; if (dragCounterRef.current === 1) setIsDragging(true); };
  const onDragLeave = (e) => { e.preventDefault(); dragCounterRef.current--; if (dragCounterRef.current === 0) setIsDragging(false); };
  const onDrop = (e) => { e.preventDefault(); dragCounterRef.current = 0; setIsDragging(false); if (e.dataTransfer.files && e.dataTransfer.files[0]) handleFileUpload(e.dataTransfer.files[0]); };

  /* ---------- Global Search ---------- */
  useEffect(() => {
    if (globalSearchQuery.length < 2) { setGlobalSearchResults(null); return; }
    const delayDebounceFn = setTimeout(() => {
      setIsSearching(true);
      API.get(`/chat/search?q=${globalSearchQuery}`)
        .then(res => setGlobalSearchResults(res.data))
        .catch(() => toast.error('Search failed'))
        .finally(() => setIsSearching(false));
    }, 600);
    return () => clearTimeout(delayDebounceFn);
  }, [globalSearchQuery]);

  const convertToTask = async (e) => {
    e.preventDefault();
    const title = e.target.title.value;
    const desc = e.target.desc.value;
    const dueDate = e.target.due_date.value || null;

    try {
      await API.post('/tasks', { title, description: desc, assigned_to: user.id, due_date: dueDate });
      toast.success('Task created successfully!');
      setTaskModal(null); setSelectMode(false); setSelectedMsgs(new Set());
    } catch (err) {
      toast.error('Failed to create task');
    }
  };
 
  const sortedConvs = useMemo(() => {
    return [...conversations]
      .filter(c => (c.other_user || c.team_name || '').toLowerCase().includes(searchQuery.toLowerCase()))
      .sort((a, b) => new Date(b.last_time || 0).getTime() - new Date(a.last_time || 0).getTime());
  }, [conversations, searchQuery]);

  const groupedMsgs = useMemo(() => {
    const groups = []; let curDate = null;
    messages.forEach(m => {
      const lbl = fmtDateLabel(m.sent_at);
      if (lbl !== curDate) { curDate = lbl; groups.push({ type: 'date', label: lbl }); }
      groups.push({ type: 'msg', data: m });
    });
    return groups;
  }, [messages]);

  const pinnedMsgs = messages.filter(m => m.is_pinned);
  const activeTypers = typingUsers[activeConv] || [];

  return (
    <div className="flex h-full w-full rounded-3xl overflow-hidden glass-card relative font-sans text-gray-800 shadow-xl border border-white/20 dark:border-gray-700/50">
      
      {/* ===== IMAGE ZOOM LIGHTBOX ===== */}
      {fullscreenMedia && (
        <div className="fixed inset-0 z-[300] bg-black/90 backdrop-blur-xl flex flex-col items-center justify-center p-4" onClick={() => setFullscreenMedia(null)}>
          <div className="absolute top-4 right-4 left-4 flex justify-between items-center z-50">
            <div className="text-white font-medium text-sm truncate max-w-sm drop-shadow-md bg-black/40 px-3 py-1.5 rounded-full">{fullscreenMedia.name || 'Media Viewer'}</div>
            <div className="flex gap-4 items-center">
              {fullscreenMedia.type === 'image' && (
                <div className="flex bg-white/10 rounded-full overflow-hidden backdrop-blur-sm mr-2" onClick={e => e.stopPropagation()}>
                  <button onClick={() => setZoomScale(p => Math.max(p - 0.25, 0.5))} className="text-white hover:bg-white/20 p-2.5 transition" title="Zoom Out"><svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v3m0 0v3m0-3h3m-3 0H7" /></svg></button>
                  <button onClick={() => setZoomScale(1)} className="text-white hover:bg-white/20 px-3 transition text-[13px] font-bold" title="Reset Zoom">{(zoomScale*100).toFixed(0)}%</button>
                  <button onClick={() => setZoomScale(p => Math.min(p + 0.25, 4))} className="text-white hover:bg-white/20 p-2.5 transition" title="Zoom In"><svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM13 10H7" /></svg></button>
                </div>
              )}
              <button onClick={() => downloadFile(fullscreenMedia.url, fullscreenMedia.name)} className="text-white bg-white/10 hover:bg-indigo-500 rounded-full p-2.5 transition" title="Download"><svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4-4m0 0l-4-4m4 4V4" /></svg></button>
              <button onClick={() => setFullscreenMedia(null)} className="text-white bg-white/10 hover:bg-red-500 rounded-full p-2.5 transition" title="Close"><svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg></button>
            </div>
          </div>
          <div className="w-full h-full flex items-center justify-center overflow-auto" 
               onWheel={(e) => { if (fullscreenMedia.type !== 'image') return; e.stopPropagation(); if (e.deltaY < 0) setZoomScale(p => Math.min(p + 0.1, 4)); else setZoomScale(p => Math.max(p - 0.1, 0.5)); }}>
            {fullscreenMedia.type === 'video' ? 
              <video src={fullscreenMedia.url} controls autoPlay className="max-w-[85%] max-h-[85%] rounded-lg shadow-2xl outline-none ring-1 ring-white/10" onClick={e=>e.stopPropagation()} /> :
              <img src={fullscreenMedia.url} alt="Fullscreen" className="max-w-[95%] max-h-[95%] object-contain rounded-lg shadow-2xl select-none transition-transform duration-100 ease-out cursor-zoom-in" style={{ transform: `scale(${zoomScale})` }} onClick={e=>{e.stopPropagation(); setZoomScale(p => p >= 2 ? 1 : p + 0.5);}} />
            }
          </div>
        </div>
      )}

      {/* ===== LEFT SIDEBAR ===== */}
      <div className="w-[320px] bg-white/50 dark:bg-gray-800/50 backdrop-blur-md border-r border-gray-200 dark:border-gray-700/50 flex flex-col flex-shrink-0 z-20">
        <div className="p-4 bg-transparent border-b border-gray-200 dark:border-gray-700/50 flex justify-between items-center h-16 z-10 relative">
          <h2 className="font-bold text-gray-900 dark:text-white text-lg">Channels & DMs</h2>
        </div>
        <div className="p-3 bg-transparent border-b border-gray-200/50 dark:border-gray-700/50 relative">
          <div className="bg-white/80 dark:bg-gray-900/80 rounded-xl flex items-center px-3 py-2 focus-within:bg-white dark:focus-within:bg-gray-900 focus-within:ring-2 focus-within:ring-indigo-500/20 shadow-sm transition-all border border-gray-200 dark:border-gray-700">
            <svg className="w-4 h-4 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
            <input id="chatSearchInput" name="chatSearchInput" autoComplete="off" ref={searchInputRef} value={globalSearchQuery} onChange={e => setGlobalSearchQuery(e.target.value)} placeholder="Search messages or chats..." className="bg-transparent border-none focus:ring-0 text-[13px] ml-2 w-full outline-none text-gray-700 dark:text-gray-200 placeholder-gray-400" />
            {isSearching && <svg className="animate-spin h-4 w-4 text-indigo-500 ml-1" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>}
          </div>

          {/* Global Search Dropdown */}
          {globalSearchResults !== null && (
            <div className="absolute top-full left-0 w-full bg-white shadow-xl border border-gray-200 rounded-b-xl max-h-96 overflow-y-auto z-50">
              <div className="p-2 text-xs font-bold text-gray-400 uppercase bg-gray-50 border-b">Message Results ({globalSearchResults.length})</div>
              {globalSearchResults.length === 0 && <div className="p-4 text-sm text-gray-500 text-center">No messages found.</div>}
              {globalSearchResults.map(res => (
                <div key={res.id} onClick={() => {setActiveConv(res.conversation_id); setGlobalSearchResults(null); setGlobalSearchQuery('');}} className="p-3 border-b hover:bg-indigo-50 cursor-pointer transition">
                  <div className="flex justify-between items-baseline mb-1">
                    <span className="text-[13px] font-bold text-indigo-700">{res.type === 'team' ? `# ${res.team_name}` : res.other_user}</span>
                    <span className="text-[10px] text-gray-400">{fmtDateLabel(res.sent_at)}</span>
                  </div>
                  <span className="text-xs font-semibold text-gray-700">{res.sender_username}: </span>
                  <span className="text-[13px] text-gray-600 truncate block">{res.content}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        
        {/* Chat List */}
        <div className="flex-1 overflow-y-auto bg-transparent">
          {sortedConvs.map(c => {
            if(globalSearchQuery && !(c.other_user || c.team_name || '').toLowerCase().includes(globalSearchQuery.toLowerCase())) return null;
            const unreadCount = unreadCounts?.[c.id] || 0;
            const badgeTxt = getUnreadText(unreadCount);

            return (
              <div key={c.id} onClick={() => setActiveConv(c.id)} className={`flex flex-col px-4 py-3 cursor-pointer transition-all border-b border-gray-100/50 dark:border-gray-700/30 ${activeConv===c.id ? 'bg-indigo-50/80 dark:bg-indigo-900/30' : 'hover:bg-white/60 dark:hover:bg-gray-800/60'}`}>
                <div className="flex items-center">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-sm font-bold text-white flex-shrink-0 shadow-sm transition-transform hover-elevate overflow-hidden ${c.type === 'team' ? 'bg-gradient-to-br from-indigo-500 to-purple-600' : 'bg-gradient-to-br from-slate-400 to-slate-600'}`}>
                    {c.type === 'direct' && c.other_avatar ? (
                      <img src={c.other_avatar} alt="Avatar" className="w-full h-full object-cover" />
                    ) : (
                      c.type === 'team' ? '#' : c.other_user?.[0]
                    )}
                  </div>
                  <div className="ml-3 flex-1 min-w-0 flex flex-col justify-center">
                    <div className="flex justify-between items-baseline">
                      <span className={`text-[14px] truncate ${unreadCount || activeConv===c.id ? 'font-bold text-indigo-900 dark:text-indigo-300' : 'font-semibold text-gray-800 dark:text-gray-200'}`}>{c.type === 'team' ? c.team_name : c.other_user}</span>
                      <span className={`text-[10px] font-medium whitespace-nowrap ml-2 ${unreadCount ? 'text-indigo-600 dark:text-indigo-400 font-bold' : 'text-gray-400 dark:text-gray-500'}`}>{fmtTime(c.last_time)}</span>
                    </div>
                    <div className="flex justify-between items-center mt-0.5">
                      {typingUsers[c.id]?.length > 0 && c.id !== activeConv ? (
                        <p className="text-[13px] text-indigo-500 font-medium italic truncate flex-1 pr-2">Typing...</p>
                      ) : (
                        <p className={`text-[13px] truncate flex-1 pr-2 ${unreadCount ? 'font-semibold text-gray-900' : 'text-gray-500'}`}>{c.last_message || 'Media'}</p>
                      )}
                      {badgeTxt && (
                        <span className="bg-indigo-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-sm whitespace-nowrap ml-1 flex-shrink-0">
                          {badgeTxt}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ===== RIGHT MAIN CHAT AREA ===== */}
      <div className="flex-1 flex flex-col min-w-0 bg-transparent relative" onDragOver={onDragOver} onDragEnter={onDragEnter} onDragLeave={onDragLeave} onDrop={onDrop} onClick={() => setActiveMenuId(null)}>
        
        {isDragging && (
          <div className="absolute inset-0 bg-indigo-50/90 z-40 flex items-center justify-center backdrop-blur-sm">
            <div className="bg-white border-2 border-dashed border-indigo-300 rounded-2xl p-10 flex flex-col items-center shadow-xl">
              <div className="bg-indigo-100 p-4 rounded-full mb-4 text-indigo-600">
                <svg className="w-10 h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
              </div>
              <h3 className="text-xl font-bold text-gray-800">Drop files to upload</h3>
            </div>
          </div>
        )}

        {activeConv ? (
          <>
            {/* Chat Header */}
            <div className="h-16 px-6 border-b border-gray-200 dark:border-gray-700/50 bg-white/70 dark:bg-gray-900/70 backdrop-blur-md flex flex-col justify-center z-10 flex-shrink-0 shadow-sm relative">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="font-bold text-gray-900 dark:text-white text-lg tracking-tight">{isTeamChat ? `# ${activeConvObj?.team_name}` : activeConvObj?.other_user}</span>
                  {!isTeamChat && activeConvObj?.other_mood && (
                    <span className="text-sm text-gray-500 dark:text-gray-400 font-medium bg-gray-100 dark:bg-gray-800 px-2 py-0.5 rounded-md shadow-sm">😊 {activeConvObj.other_mood}</span>
                  )}
                  {activeTypers.length > 0 && (
                    <span className="text-[12px] text-indigo-500 italic font-medium mt-1 animate-pulse">
                      {activeTypers.join(', ')} {activeTypers.length > 1 ? 'are' : 'is'} typing...
                    </span>
                  )}
                </div>
                <button onClick={() => setSelectMode(!selectMode)} className={`px-4 py-2 rounded-xl text-sm font-bold transition-all shadow-sm ${selectMode ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300' : 'bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300'}`}>
                  {selectMode ? 'Done Selecting' : 'Select Messages'}
                </button>
              </div>
            </div>

            {/* Pinned Messages Banner */}
            {pinnedMsgs.length > 0 && (
              <div className="bg-amber-50 border-b border-amber-200 px-6 py-2 flex items-center gap-3 flex-shrink-0 shadow-sm z-10">
                <svg className="w-4 h-4 text-amber-600" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" /></svg>
                <div className="flex-1 min-w-0 flex flex-col">
                  <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wide">Pinned Message</span>
                  <span className="text-[13px] text-amber-900 truncate">{pinnedMsgs[pinnedMsgs.length - 1].content || 'Media'}</span>
                </div>
                <button onClick={() => { const el = document.getElementById(`msg-${pinnedMsgs[pinnedMsgs.length-1].id}`); if(el){ el.scrollIntoView({behavior: 'smooth', block: 'center'}); el.classList.add('bg-amber-100'); setTimeout(()=>el.classList.remove('bg-amber-100'), 1500); }}} className="text-[12px] font-bold text-amber-700 hover:underline">Jump</button>
              </div>
            )}

            {/* Messages Scroll Area */}
            <div 
              ref={scrollContainerRef}
              onScroll={(e) => {
                if (e.target.scrollTop === 0 && hasMoreMsgs && !isLoadingMore) {
                  setIsLoadingMore(true);
                  const nextOffset = msgOffset + 50;
                  API.get(`/chat/conversations/${activeConv}/messages?limit=50&offset=${nextOffset}`).then(r => {
                    if (r.data.length > 0) {
                      setMessages(prev => [...r.data, ...prev]);
                      setMsgOffset(nextOffset);
                    }
                    if (r.data.length < 50) setHasMoreMsgs(false);
                    setIsLoadingMore(false);
                    e.target.scrollTop = 50;
                  }).catch(() => setIsLoadingMore(false));
                }
              }}
              className="flex-1 overflow-y-auto p-4 md:px-8 bg-transparent space-y-1 relative"
            >
              {isLoadingMore && <div className="text-center py-2 text-xs text-gray-500 animate-pulse">Loading previous messages...</div>}
              {groupedMsgs.map((item, idx) => {
                if (item.type === 'date') return (
                  <div key={`d-${idx}`} className="flex items-center my-6">
                    <div className="flex-1 border-t border-gray-200"></div>
                    <span className="px-4 text-[12px] font-bold tracking-wide uppercase text-gray-400">{item.label}</span>
                    <div className="flex-1 border-t border-gray-200"></div>
                  </div>
                );
                
                const m = item.data;
                const isMe = m.sender_id === user.id;
                const isSelected = selectedMsgs.has(m.id);
                const reactions = Object.entries(m.reactions || {});
                const isMenuOpen = activeMenuId === m.id || activeMenuId === `react-${m.id}` || activeMenuId === `more-${m.id}`;

                return (
                  <div 
                    key={m.id} id={`msg-${m.id}`}
                    onClick={(e) => {
                      if (selectMode) {
                        e.stopPropagation();
                        const newSet = new Set(selectedMsgs);
                        isSelected ? newSet.delete(m.id) : newSet.add(m.id);
                        setSelectedMsgs(newSet);
                      }
                    }}
                    className={`group flex w-full gap-3 px-2 py-2 rounded-lg transition-colors ${selectMode ? 'cursor-pointer hover:bg-indigo-50/30' : 'hover:bg-gray-50'} ${isSelected ? 'bg-indigo-50/50' : ''} ${isMe ? 'flex-row-reverse' : 'flex-row'}`}
                  >
                    
                    {/* Checkbox for Select Mode */}
                    {selectMode && (
                      <div className="flex items-center self-center pointer-events-none px-2">
                        <div className={`w-5 h-5 rounded border flex items-center justify-center ${isSelected ? 'bg-indigo-600 border-indigo-600' : 'border-gray-300 bg-white'}`}>
                          {isSelected && <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7"/></svg>}
                        </div>
                      </div>
                    )}

                    {!isMe && (
                      <div className={`w-9 h-9 rounded-full text-white flex items-center justify-center font-bold text-xs flex-shrink-0 mt-0.5 bg-slate-400 overflow-hidden`}>
                        {m.sender_avatar ? <img src={m.sender_avatar} alt="Avatar" className="w-full h-full object-cover" /> : m.sender_username[0]}
                      </div>
                    )}

                    <div className={`relative flex flex-col max-w-[65%] ${isMe ? 'items-end' : 'items-start'}`}>
                      
                      {!isMe && (
                        <span className="text-[12px] font-bold text-gray-500 mb-0.5 ml-1">{m.sender_username}</span>
                      )}

                      {/* ACTUAL BUBBLE CONTAINER */}
                      <div onDoubleClick={() => { setReplyMsg(m); chatInputRef.current?.focus(); }} className={`relative shadow-sm cursor-pointer ${m.file_url && (m.file_type === 'image' || m.file_type === 'video') ? 'p-1' : 'px-5 pt-3 pb-3'} ${isMe ? 'bg-gradient-to-br from-indigo-500 to-indigo-600 text-white rounded-2xl rounded-tr-sm shadow-indigo-500/20' : 'bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200 border border-gray-100 dark:border-gray-700 rounded-2xl rounded-tl-sm'} ${isSelected ? 'ring-2 ring-indigo-400 ring-offset-1' : ''}`}>
                        
                        {/* Reply Preview */}
                        {m.reply_preview && (
                          <div className={`border-l-4 rounded p-2 mb-1.5 cursor-pointer flex flex-col ${isMe ? 'bg-black/5 border-[#06cf9c] hover:bg-black/10' : 'bg-gray-100 border-indigo-400 hover:bg-gray-200'}`} onClick={() => { const el = document.getElementById(`msg-${m.reply_preview.message_id}`); if(el){ el.scrollIntoView({behavior: 'smooth', block: 'center'}); el.classList.add('bg-indigo-50'); setTimeout(()=>el.classList.remove('bg-indigo-50'), 1500); }}}>
                            <span className={`font-bold text-[13px] ${isMe ? 'text-[#06cf9c]' : 'text-indigo-600'}`}>{m.reply_preview.sender_username}</span>
                            <span className="text-[13px] text-gray-600 truncate">{m.reply_preview.content}</span>
                          </div>
                        )}
                        
                        {/* Content Rendering */}
                        {m.file_url ? (
                          m.file_type === 'video' ? (
                            <div className="relative group/media inline-block overflow-hidden rounded-xl">
                              <video src={m.file_url} controls className="max-h-72 w-auto cursor-pointer bg-black/5 object-cover" onClick={() => setFullscreenMedia({url: m.file_url, type: 'video', name: m.content})} />
                              <button onClick={(e) => { e.stopPropagation(); downloadFile(m.file_url, m.content); }} className="absolute top-2 right-2 bg-gray-900/60 text-white rounded-full p-2 opacity-0 group-hover/media:opacity-100 transition-opacity backdrop-blur-sm" title="Download">
                                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4-4m0 0l-4-4m4 4V4" /></svg>
                              </button>
                            </div>
                          ) : m.file_type === 'image' ? (
                            <div className="relative group/media inline-block overflow-hidden rounded-xl">
                              <img src={m.file_url} alt="file" onLoad={() => bottomRef.current?.scrollIntoView()} onClick={(e) => { if (selectMode) return; e.stopPropagation(); setFullscreenMedia({url: m.file_url, type: 'image', name: m.content}); }} className="max-h-72 w-auto object-cover cursor-zoom-in hover:opacity-95 transition-opacity" />
                              <button onClick={(e) => { e.stopPropagation(); downloadFile(m.file_url, m.content); }} className="absolute top-2 right-2 bg-gray-900/60 text-white rounded-full p-2 opacity-0 group-hover/media:opacity-100 transition-opacity backdrop-blur-sm" title="Download">
                                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4-4m0 0l-4-4m4 4V4" /></svg>
                              </button>
                            </div>
                          ) : (
                            <div onClick={(e) => { if (selectMode) return; e.stopPropagation(); window.open(m.file_url, '_blank', 'noopener,noreferrer'); }} className={`flex items-center gap-3 p-3 rounded-lg border max-w-[250px] ${isMe ? 'bg-[#cbf4c5] border-[#b0e5a9]' : 'bg-gray-50 border-gray-200'} hover:opacity-90 cursor-pointer shadow-sm transition-colors`}>
                              <div className={`p-2.5 rounded-lg flex-shrink-0 ${isMe ? 'bg-[#06cf9c] text-white' : 'bg-indigo-100 text-indigo-600'}`}>
                                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" /></svg>
                              </div>
                              <div className="flex flex-col min-w-0 flex-1">
                                <span className={`text-[14px] font-semibold truncate ${isMe ? 'text-gray-800' : 'text-gray-800'}`}>{m.content}</span>
                                <span className="text-[11px] uppercase font-bold text-gray-500">{m.file_type || 'DOCUMENT'}</span>
                              </div>
                              <button onClick={(e) => { e.stopPropagation(); downloadFile(m.file_url, m.content); }} className="p-2 rounded-full transition-colors flex-shrink-0 text-gray-500 hover:text-gray-800 hover:bg-black/5" title="Download">
                                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4-4m0 0l-4-4m4 4V4" /></svg>
                              </button>
                            </div>
                          )
                        ) : m.content && (m.content.includes('tenor.com') || m.content.match(/\.(gif|jpe?g|png)$/i) !== null) && m.content.startsWith('http') ? (
                          <div className="relative group/media inline-block overflow-hidden rounded-xl bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
                            <img src={m.content} alt="GIF" onLoad={() => bottomRef.current?.scrollIntoView()} onClick={(e) => { if (selectMode) return; e.stopPropagation(); setFullscreenMedia({url: m.content, type: 'image', name: 'GIF'}); }} className="max-h-64 min-w-[150px] w-auto object-cover cursor-zoom-in hover:opacity-95 transition-opacity" />
                          </div>
                        ) : (
                          <div className={`text-[15px] leading-snug whitespace-pre-wrap ${isMe ? 'text-white' : 'text-gray-800 dark:text-gray-200'}`}>
                            {linkify(m.content, selectMode)}
                          </div>
                        )}
                      </div>

                      {/* Info Row */}
                      <div className={`flex items-center gap-1 mt-1 px-1 text-[11px] font-medium w-full ${isMe ? 'justify-end text-gray-500' : 'justify-start text-gray-400'}`}>
                        {m.is_edited && <span className="italic mr-1">Edited</span>}
                        {m.is_pinned && <span className="text-amber-500 font-bold mr-1 flex items-center"><svg className="w-3 h-3 mr-0.5" viewBox="0 0 20 20" fill="currentColor"><path d="M5 4a2 2 0 012-2h6a2 2 0 012 2v14l-5-2.5L5 18V4z"/></svg></span>}
                        <span>{fmtTime(m.sent_at)}</span>
                        {isMe && <span className={m.is_read ? 'text-blue-500 font-bold' : ''}>{m.is_read ? '✓✓' : '✓'}</span>}
                      </div>

                      {/* Reactions */}
                      {reactions.length > 0 && (
                        <div className={`flex flex-wrap gap-1 mt-1 ${isMe ? 'justify-end' : 'justify-start'}`}>
                          {reactions.map(([uid, emoji]) => (
                            <span key={uid} className="bg-gray-100 border border-gray-200 text-gray-800 px-2 py-0.5 rounded-full text-[12px] shadow-sm cursor-pointer hover:bg-gray-200" onClick={(e) => { if(selectMode) return; e.stopPropagation(); socket.emit('toggleReaction', { messageId: m.id, conversationId: activeConv, emoji }); }}>{emoji}</span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Inline Action Buttons — always inside the row, never clipped */}
                    {!selectMode && (
                      <div className={`flex items-start pt-2 flex-shrink-0 ${isMenuOpen ? '' : 'opacity-0 group-hover:opacity-100'} transition-opacity`} onDoubleClick={e => e.stopPropagation()}>
                        <div className="flex items-center bg-white dark:bg-gray-800 rounded-lg shadow border border-gray-200 dark:border-gray-700 p-0.5">
                          <button onClick={(e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); setMenuAnchor({ top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height }); setActiveMenuId(activeMenuId === `react-${m.id}` ? null : `react-${m.id}`); }} className="rounded-md p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-400 hover:text-indigo-600 transition-colors" title="React">
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                          </button>
                          <button onClick={(e) => {e.stopPropagation(); setReplyMsg(m); chatInputRef.current?.focus();}} className="rounded-md p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-400 hover:text-indigo-600 transition-colors" title="Reply">
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" /></svg>
                          </button>
                          <button onClick={(e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); setMenuAnchor({ top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height }); setActiveMenuId(activeMenuId === `more-${m.id}` ? null : `more-${m.id}`); }} className="rounded-md p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-400 hover:text-indigo-600 transition-colors" title="More options">
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z" /></svg>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Reaction Emoji Picker — WhatsApp style inline pill */}
                    {activeMenuId === `react-${m.id}` && (
                      <div className="fixed inset-0 z-[200]" onClick={() => setActiveMenuId(null)}>
                        <div 
                          className="absolute shadow-xl rounded-full bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 px-3 py-2 flex gap-1 z-50 animate-fade-in"
                          style={{ 
                            left: Math.max(10, isMe ? menuAnchor.left - 200 : menuAnchor.left),
                            ...(menuAnchor.top > 60 
                                ? { bottom: window.innerHeight - menuAnchor.top + 8 } 
                                : { top: menuAnchor.bottom + 8 })
                          }} 
                          onClick={e => e.stopPropagation()}
                        >
                          {WHATSAPP_EMOJIS.map((emoji) => (
                            <button
                              key={emoji}
                              onClick={(e) => {
                                e.stopPropagation();
                                socket.emit('toggleReaction', { messageId: m.id, conversationId: activeConv, emoji });
                                setActiveMenuId(null);
                              }} 
                              className="hover:bg-gray-100 dark:hover:bg-gray-700 rounded-full w-9 h-9 flex items-center justify-center text-xl transition-transform hover:scale-125 focus:outline-none"
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Context Menu Dropdown — smart positioned portal */}
                    {activeMenuId === `more-${m.id}` && (
                      <div className="fixed inset-0 z-[200]" onClick={() => setActiveMenuId(null)}>
                        <div 
                          className="absolute bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl py-1 w-48 text-[13px] font-medium overflow-hidden animate-fade-in" 
                          style={{ 
                            left: Math.max(10, menuAnchor.right - 192),
                            ...(menuAnchor.bottom > window.innerHeight / 2 
                                ? { bottom: window.innerHeight - menuAnchor.top + 8 } 
                                : { top: menuAnchor.bottom + 8 })
                          }} 
                          onClick={e => e.stopPropagation()}
                        >
                          <button onClick={() => { setReplyMsg(m); chatInputRef.current?.focus(); setActiveMenuId(null); }} className="w-full text-left px-4 py-2.5 hover:bg-gray-50 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 flex items-center gap-3 transition-colors">
                            <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" /></svg>
                            Reply
                          </button>
                          <button onClick={() => { navigator.clipboard.writeText(m.content); toast.success('Copied!'); setActiveMenuId(null); }} className="w-full text-left px-4 py-2.5 hover:bg-gray-50 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 flex items-center gap-3 transition-colors">
                            <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
                            Copy Text
                          </button>
                          {isMe && !m.file_url && <button onClick={() => { setEditMsg(m); setInput(m.content); chatInputRef.current?.focus(); setActiveMenuId(null); }} className="w-full text-left px-4 py-2.5 hover:bg-gray-50 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 flex items-center gap-3 transition-colors">
                            <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                            Edit Message
                          </button>}
                          <button onClick={() => { setForwardModal({ msgs: [m] }); setSelectedForward([]); setActiveMenuId(null); }} className="w-full text-left px-4 py-2.5 hover:bg-gray-50 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 flex items-center gap-3 transition-colors">
                            <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" /></svg>
                            Forward
                          </button>
                          <div className="border-t border-gray-100 dark:border-gray-700 my-1"></div>
                          <button onClick={() => { setTaskModal({ msgs: [m] }); setActiveMenuId(null); }} className="w-full text-left px-4 py-2.5 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 flex items-center gap-3 transition-colors">
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg>
                            Create Task
                          </button>
                          {isTeamChat && (isAdmin || isMe) && (
                            <button onClick={() => { socket.emit('togglePin', { messageId: m.id, conversationId: activeConv, isPinned: !m.is_pinned }); setActiveMenuId(null); }} className="w-full text-left px-4 py-2.5 hover:bg-amber-50 dark:hover:bg-amber-900/30 text-amber-700 dark:text-amber-300 flex items-center gap-3 transition-colors">
                              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" /></svg>
                              {m.is_pinned ? 'Unpin' : 'Pin Message'}
                            </button>
                          )}
                          {(isMe || user.role === 'admin') && <div className="border-t border-gray-100 dark:border-gray-700 my-1"></div>}
                          {(isMe || user.role === 'admin') && <button onClick={() => { 
                            setMessages(prev => prev.filter(x => x.id !== m.id)); 
                            API.delete(`/chat/messages/${m.id}`); 
                            toast.success('Deleted'); 
                            setActiveMenuId(null); 
                          }} className="w-full text-left px-4 py-2.5 hover:bg-red-50 dark:hover:bg-red-900/30 text-red-600 dark:text-red-400 flex items-center gap-3 transition-colors">
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                            Delete
                          </button>}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            {/* Input Form Area */}
            <div className="bg-white/70 dark:bg-gray-900/70 backdrop-blur-md p-4 border-t border-gray-200 dark:border-gray-700/50 flex flex-col flex-shrink-0 z-10 relative">
              
              {(replyMsg || editMsg) && (
                <div className="bg-gray-50 p-3 rounded-xl mb-3 flex justify-between items-center border border-gray-200 shadow-sm mx-1">
                  <div className="border-l-4 border-indigo-500 pl-3">
                    <span className="text-indigo-600 font-bold text-[13px]">{editMsg ? 'Editing message' : `Replying to ${replyMsg.sender_username}`}</span>
                    <p className="text-[14px] text-gray-600 truncate max-w-2xl mt-0.5">{editMsg ? editMsg.content : replyMsg.content}</p>
                  </div>
                  <button onClick={() => {setReplyMsg(null); setEditMsg(null); setInput('');}} className="text-gray-400 hover:text-gray-800 p-2"><svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg></button>
                </div>
              )}

              {selectMode && selectedMsgs.size > 0 ? (
                <div className="flex items-center justify-between bg-indigo-50 border border-indigo-200 px-6 py-3 rounded-xl mx-1 shadow-sm">
                  <span className="text-[15px] font-bold text-indigo-900">{selectedMsgs.size} messages selected</span>
                  <div className="flex gap-3">
                    <button onClick={() => {setTaskModal({ msgs: messages.filter(m => selectedMsgs.has(m.id)) });}} className="bg-white border border-indigo-200 text-indigo-700 px-4 py-2 rounded-lg text-sm font-bold shadow-sm hover:bg-indigo-100 transition-colors">Turn to Task</button>
                    <button onClick={() => {setForwardModal({ msgs: messages.filter(m => selectedMsgs.has(m.id)) });}} className="bg-white border border-indigo-200 text-indigo-700 px-4 py-2 rounded-lg text-sm font-bold shadow-sm hover:bg-indigo-100 transition-colors">Forward</button>
                    <button onClick={() => {
                        const ids = [...selectedMsgs]; setSelectMode(false); setSelectedMsgs(new Set());
                        setMessages(prev => prev.filter(x => !ids.includes(x.id)));
                        API.delete('/chat/messages/batch', { data: { messageIds: ids } }).then(()=>toast.success('Deleted')).catch(() => toast.error('Batch delete failed'));
                      }} className="bg-red-600 text-white px-5 py-2 rounded-lg text-sm font-bold shadow-sm hover:bg-red-700 transition-colors">Delete</button>
                  </div>
                </div>
              ) : (
                <div className="flex items-end gap-3 mx-1 mt-2">
                  <button onClick={() => setShowInputEmoji(!showInputEmoji)} className={`mb-2 transition-colors flex-shrink-0 ${showInputEmoji ? 'text-indigo-600' : 'text-gray-400 hover:text-indigo-600'}`} title="Emojis & GIFs">
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                  </button>
                  <button onClick={() => fileRef.current?.click()} className="text-gray-400 hover:text-indigo-600 transition-colors flex-shrink-0 mb-2" title="Attach Media">
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                  </button>

                  <div className="relative flex-1">
                    <div className="bg-[#1a1a1b] dark:bg-gray-800 rounded-2xl flex items-end pl-4 pr-1.5 py-1.5 shadow-sm border border-gray-700/50">
                      {showInputEmoji && (
                        <div className="absolute bottom-14 left-0 z-50 shadow-2xl rounded-2xl overflow-hidden bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 flex flex-col w-[320px] h-[400px]">
                          <div className="flex border-b border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-900">
                            <button onClick={() => setPickerTab('emoji')} className={`flex-1 py-2.5 text-sm font-bold transition-colors ${pickerTab==='emoji' ? 'text-indigo-600 border-b-2 border-indigo-600 bg-white dark:bg-gray-800' : 'text-gray-500 hover:text-gray-700'}`}>😀 Emojis</button>
                            <button onClick={() => setPickerTab('gif')} className={`flex-1 py-2.5 text-sm font-bold transition-colors ${pickerTab==='gif' ? 'text-indigo-600 border-b-2 border-indigo-600 bg-white dark:bg-gray-800' : 'text-gray-500 hover:text-gray-700'}`}>🎬 GIFs</button>
                          </div>
                          <div className="flex-1 overflow-hidden relative">
                            {pickerTab === 'emoji' ? (
                              <EmojiPicker onEmojiClick={(e) => { setInput(prev => prev + e.emoji); chatInputRef.current?.focus(); }} width="100%" height="100%" theme="auto" />
                            ) : (
                              <div className="h-full overflow-y-auto p-2 grid grid-cols-2 gap-2 custom-scrollbar">
                                {gifs.map(g => (
                                  <img key={g.id} src={g.media[0].tinygif.url} className="w-full h-24 object-cover rounded-lg cursor-pointer hover:opacity-80 hover:scale-[1.02] transition-all" alt="GIF" onClick={() => {
                                    socket.emit('sendMessage', { conversationId: activeConv, content: g.media[0].gif.url, senderId: user.id });
                                    setShowInputEmoji(false);
                                  }} />
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                      <input id="chatFileUpload" name="chatFileUpload" autoComplete="off" type="file" ref={fileRef} className="hidden" onChange={e => {handleFileUpload(e.target.files[0]); e.target.value = null;}} accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.zip" />
                      <textarea 
                        id="chat-input" name="chat-input"
                        ref={chatInputRef} value={input} onChange={handleInputTyping} 
                        onKeyDown={e => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            sendMsg();
                          }
                        }}
                        placeholder="Type a message (Enter to send, Shift+Enter for new line)" 
                        rows={1}
                        style={{ maxHeight: '120px', minHeight: '36px', height: 'auto', resize: 'none' }}
                        onInput={e => { e.target.style.height = 'auto'; e.target.style.height = Math.min(e.target.scrollHeight, 120) + 'px'; }}
                        className="flex-1 bg-transparent border-none px-2 py-1.5 focus:ring-0 text-[15px] outline-none text-white placeholder-gray-400 custom-scrollbar leading-snug"
                        autoComplete="off"
                      />
                      <button onClick={sendMsg} disabled={!input.trim() && !editMsg} className={`p-2 rounded-full transition-all flex-shrink-0 flex items-center justify-center mb-0.5 ${(input.trim() || editMsg) ? 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-md shadow-indigo-500/30' : 'bg-gray-600 text-gray-400 cursor-not-allowed'}`}>
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5" /></svg>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-gray-400 dark:text-gray-500 bg-transparent">
            <div className="w-32 h-32 bg-white/50 dark:bg-gray-800/50 backdrop-blur-md rounded-full flex items-center justify-center mb-6 shadow-sm border border-gray-200 dark:border-gray-700">
              <svg className="w-16 h-16 text-indigo-300 dark:text-indigo-500/50" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2C6.477 2 2 6.477 2 12c0 1.848.5 3.58 1.382 5.068L2 22l4.932-1.382C8.42 21.5 10.152 22 12 22c5.523 0 10-4.477 10-10S17.523 2 12 2z"/></svg>
            </div>
            <h2 className="text-2xl font-bold text-gray-700 dark:text-gray-300">Team Workspace</h2>
            <p className="text-[15px] mt-2 text-gray-500 max-w-md text-center">Select a conversation or press <kbd className="bg-white dark:bg-gray-800 border dark:border-gray-700 rounded-md px-2 py-0.5 shadow-sm font-mono text-[13px] mx-1">Alt + ↓</kbd> to jump in.</p>
          </div>
        )}
      </div>

      {/* Convert to Task Modal */}
      {taskModal && (
        <div className="fixed inset-0 z-[120] bg-gray-900/60 flex items-center justify-center backdrop-blur-sm" onClick={() => setTaskModal(null)}>
          <div className="bg-white rounded-2xl w-[420px] shadow-2xl border overflow-hidden transform transition-all" onClick={e=>e.stopPropagation()}>
            <div className="p-5 border-b border-gray-200 bg-gray-50 flex justify-between items-center">
              <h3 className="font-bold text-gray-800 text-lg">Convert to Task</h3>
              <button onClick={() => setTaskModal(null)} className="text-gray-500 hover:bg-gray-200 p-1.5 rounded-lg transition-colors"><svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg></button>
            </div>
            <form onSubmit={convertToTask} className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Task Title</label>
                <input id="taskTitle" name="title" autoComplete="off" required placeholder="E.g. Review documents" defaultValue={taskModal.msgs.length === 1 ? taskModal.msgs[0].content?.substring(0, 30) : 'Tasks from chat'} className="w-full border border-gray-300 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Description (From Chat)</label>
                <textarea id="taskDesc" name="desc" autoComplete="off" rows={4} defaultValue={taskModal.msgs.map(m => m.content).join('\n---\n')} className="w-full border border-gray-300 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500 text-sm" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Due Date</label>
                <input id="taskDueDate" type="datetime-local" name="due_date" autoComplete="off" className="w-full border border-gray-300 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500" />
              </div>
              <div className="pt-4 flex justify-end gap-3">
                <button type="button" onClick={() => setTaskModal(null)} className="px-5 py-2.5 text-[14px] text-gray-600 bg-white border border-gray-300 hover:bg-gray-50 rounded-xl font-bold shadow-sm transition-colors">Cancel</button>
                <button type="submit" className="px-5 py-2.5 text-[14px] bg-indigo-600 text-white rounded-xl font-bold shadow-md hover:bg-indigo-700 transition-colors">Create Task</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Forward Modal */}
      {forwardModal && (
        <div className="fixed inset-0 z-[120] bg-gray-900/60 flex items-center justify-center backdrop-blur-sm" onClick={() => setForwardModal(null)}>
          <div className="bg-white rounded-2xl w-[420px] shadow-2xl border overflow-hidden transform transition-all" onClick={e=>e.stopPropagation()}>
            <div className="p-5 border-b border-gray-200 bg-gray-50 flex justify-between items-center">
              <h3 className="font-bold text-gray-800 text-lg">Forward Message</h3>
              <button onClick={() => setForwardModal(null)} className="text-gray-500 hover:bg-gray-200 p-1.5 rounded-lg transition-colors"><svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg></button>
            </div>
            <div className="max-h-72 overflow-y-auto p-3 space-y-1 bg-white">
              {conversations.map(c => (
                <label htmlFor={`fwd-${c.id}`} key={c.id} className="flex items-center gap-4 p-3 hover:bg-gray-50 cursor-pointer rounded-xl transition-colors border border-transparent hover:border-gray-100">
                  <input id={`fwd-${c.id}`} name={`fwd-${c.id}`} type="checkbox" checked={selectedForward.includes(c.id)} onChange={() => setSelectedForward(p => p.includes(c.id) ? p.filter(x=>x!==c.id) : [...p, c.id])} className="w-5 h-5 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500" />
                  <span className="font-semibold text-[16px] text-gray-800">{c.type === 'team' ? `# ${c.team_name}` : c.other_user}</span>
                </label>
              ))}
            </div>
            <div className="p-5 bg-gray-50 border-t border-gray-200 flex justify-end gap-3">
              <button onClick={() => setForwardModal(null)} className="px-5 py-2.5 text-[14px] text-gray-600 bg-white border border-gray-300 hover:bg-gray-50 rounded-xl font-bold shadow-sm transition-colors">Cancel</button>
              <button onClick={() => {
                forwardModal.msgs.forEach(msg => socket.emit('forwardMessage', { message: msg, targetConvIds: selectedForward }));
                toast.success('Forwarded successfully!');
                setForwardModal(null); setSelectMode(false); setSelectedMsgs(new Set());
              }} disabled={!selectedForward.length} className="px-5 py-2.5 text-[14px] bg-indigo-600 text-white rounded-xl font-bold shadow-md hover:bg-indigo-700 disabled:opacity-50 transition-colors">Forward</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}