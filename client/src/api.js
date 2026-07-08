import axios from 'axios';

// If deployed, it uses the Vercel cloud URL. If local, it uses localhost.
const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000';

const api = axios.create({
  baseURL: API_BASE_URL,
});

export default api;