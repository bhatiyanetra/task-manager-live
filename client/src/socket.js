import { io } from 'socket.io-client';

// Points the live chat to the root cloud server when deployed
const SOCKET_URL = process.env.REACT_APP_SOCKET_URL || 'http://localhost:5000';

const socket = io(SOCKET_URL, {
  transports: ['websocket'],
});

// This is the missing function your app was looking for that crashed Vercel!
export const connectSocket = (userId) => {
  if (userId) {
    socket.emit('setup', userId);
  } else {
    socket.connect();
  }
};

export default socket;