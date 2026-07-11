import axios from 'axios';

const API_BASE_URL = 'https://task-manager-live-myx3.onrender.com/api';

const api = axios.create({
  baseURL: API_BASE_URL,
});

// Automatically grab the token from either temporary or permanent storage
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token') || sessionStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export default api;