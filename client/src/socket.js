import { io } from 'socket.io-client';

// Points the live chat to the cloud server when deployed
const SOCKET_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000';

const socket = io(SOCKET_URL, {
  transports: ['websocket'],
});

export default socket;