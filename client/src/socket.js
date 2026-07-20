import { io } from 'socket.io-client';

const SOCKET_URL = 'https://task-manager-live-myx3.onrender.com';

let socket = null;

export const connectSocket = () => {
  if (socket?.connected) return socket;

  const token = localStorage.getItem('token');
  socket = io(SOCKET_URL, {
    auth: { token },
    transports: ['websocket'],
    autoConnect: false,
  });

  socket.on('connect_error', (err) => {
    if (err.message === 'Authentication error') {
      window.dispatchEvent(new Event('socket_auth_error'));
    }
  });

  socket.connect();
  return socket;
};

export const disconnectSocket = () => {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
};

export default socket;