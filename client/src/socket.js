import { io } from 'socket.io-client';

const SOCKET_URL = 'https://task-manager-live-myx3.onrender.com';

// Created once, never reassigned — connectSocket() only ever mutates its
// auth/connection state. Keeping a single stable reference means every file
// that imports the default export is always looking at the live object.
const socket = io(SOCKET_URL, {
  transports: ['websocket'],
  autoConnect: false,
});

socket.on('connect_error', (err) => {
  if (err.message === 'Authentication error') {
    window.dispatchEvent(new Event('socket_auth_error'));
  }
});

export const connectSocket = () => {
  const token = localStorage.getItem('token');
  if (!token) return;
  socket.auth = { token };
  if (!socket.connected) socket.connect();
};

export const disconnectSocket = () => {
  if (socket.connected) socket.disconnect();
};

export default socket;
