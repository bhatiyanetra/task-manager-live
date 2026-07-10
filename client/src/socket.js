import { io } from 'socket.io-client';

// NUCLEAR OPTION: Hardcoding the exact Render URL to completely bypass Vercel bugs
const SOCKET_URL = 'https://task-manager-live-myx3.onrender.com';

const socket = io(SOCKET_URL, {
  transports: ['websocket'],
});

// The function we fixed last time
export const connectSocket = (userId) => {
  if (userId) {
    socket.emit('setup', userId);
  } else {
    socket.connect();
  }
};

// The NEW missing function causing today's headache!
export const disconnectSocket = () => {
  if (socket) {
    socket.disconnect();
  }
};

export default socket;