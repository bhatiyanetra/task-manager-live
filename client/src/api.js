import axios from 'axios';

// Hardcoded to bypass Vercel env‑var bugs
const API = axios.create({
  baseURL: 'https://task-manager-live-myx3.onrender.com/api',
});

// Automatically attach JWT token from localStorage
API.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export default API;