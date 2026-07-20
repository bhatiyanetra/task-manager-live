import React, { createContext, useState, useEffect, useContext, useCallback } from 'react';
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

  // Restore session ONCE on mount, only if token exists
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) {
      setLoading(false);
      return;
    }
    API.get('/auth/me')
      .then(res => {
        setUser(res.data);
        return API.get('/users/me/permissions').then(r => setPermissions(r.data)).catch(() => setPermissions({}));
      })
      .catch(() => {
        localStorage.removeItem('token');
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  // Listen for socket auth errors (force logout)
  useEffect(() => {
    const handler = () => {
      localStorage.removeItem('token');
      setUser(null);
      setPermissions(null);
      disconnectSocket();
    };
    window.addEventListener('socket_auth_error', handler);
    return () => window.removeEventListener('socket_auth_error', handler);
  }, []);

  // login(userObject, tokenString) – sets state immediately
  const login = useCallback((userData, token) => {
    localStorage.setItem('token', token);
    setUser(userData);
    // Fetch permissions in background (won't block redirect)
    API.get('/users/me/permissions')
      .then(r => setPermissions(r.data))
      .catch(() => setPermissions({}));
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('token');
    setUser(null);
    setPermissions(null);
    disconnectSocket();
  }, []);

  const value = { user, permissions, loading, login, logout };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}