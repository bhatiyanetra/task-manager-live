import axios from 'axios';

// NUCLEAR OPTION: Hardcoding the exact Render URL to completely bypass Vercel bugs
const API_BASE_URL = 'https://task-manager-live-myx3.onrender.com/api';

const api = axios.create({
  baseURL: API_BASE_URL,
});

export default api;