import React, { createContext, useState, useEffect, useContext } from 'react';
import API from '../api';
import { disconnectSocket } from '../socket';

const AuthContext = createContext();

export function useAuth() {
  return useContext(AuthContext);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [permissions, setPermissions] = useState(null);
  const [loading, setLoading] = useState(true);

  // Restore session on mount
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (token) {
      API.get('/auth/me')
        .then((res) => {
          setUser(res.data);
          return API.get('/users/me/permissions').then(r => setPermissions(r.data)).catch(() => setPermissions({}));
        })
        .catch(() => {
          localStorage.removeItem('token');
          setUser(null);
        })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  // Listen for socket auth errors
  useEffect(() => {
    const handler = () => {
      localStorage.removeItem('token');
      setUser(null);
      setPermissions(null);
    };
    window.addEventListener('socket_auth_error', handler);
    return () => window.removeEventListener('socket_auth_error', handler);
  }, []);

  // MATCHES Login.js: login(userObject, tokenString)
  const login = (userData, token) => {
    localStorage.setItem('token', token);
    setUser(userData);
    API.get('/users/me/permissions').then(r => setPermissions(r.data)).catch(() => setPermissions({}));
  };

  const logout = () => {
    localStorage.removeItem('token');
    setUser(null);
    setPermissions(null);
    disconnectSocket();
  };

  const value = { user, permissions, loading, login, logout };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}