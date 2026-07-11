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

  const fetchPermissions = async () => {
    try {
      const res = await API.get('/users/me/permissions');
      setPermissions(res.data);
    } catch (err) {
      setPermissions({});
    }
  };

  useEffect(() => {
    const token = localStorage.getItem('token') || sessionStorage.getItem('token');
    if (token) {
      API.get('/auth/me')
        .then((res) => {
          setUser(res.data);
          return fetchPermissions();
        })
        .catch(() => {
          localStorage.removeItem('token');
          sessionStorage.removeItem('token');
          setUser(null);
        })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const handleForceLogout = () => {
      console.warn("Security violation or expired token. Forcing logout.");
      logout();
    };
    window.addEventListener('socket_auth_error', handleForceLogout);
    return () => window.removeEventListener('socket_auth_error', handleForceLogout);
  }, []);

  // NEW: Added rememberMe parameter
  const login = async (email, password, rememberMe) => {
    const res = await API.post('/auth/login', { email, password });
    
    // Auto-login logic
    if (rememberMe) {
      localStorage.setItem('token', res.data.token);
    } else {
      sessionStorage.setItem('token', res.data.token);
    }
    
    setUser(res.data.user);
    await fetchPermissions();
  };

  const logout = () => {
    localStorage.removeItem('token');
    sessionStorage.removeItem('token');
    setUser(null);
    setPermissions(null);
    disconnectSocket(); 
  };

  const value = { user, permissions, loading, login, logout };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}