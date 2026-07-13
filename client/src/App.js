import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import Login from './components/Login';
import Dashboard from './components/Dashboard';
import ErrorBoundary from './components/ErrorBoundary';
import { ThemeProvider } from './contexts/ThemeContext';

function RootRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" />;
  
  // FIX: Added 'owner' to the God-Tier redirect
  if (user.role === 'super_admin' || user.role === 'owner' || user.role === 'admin') {
    return <Navigate to="/admin" />;
  }
  return <Navigate to="/staff" />;
}

function AdminOrSuperAdminRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" />;
  
  // FIX: Allowing 'owner' to bypass the security block
  if (user.role !== 'admin' && user.role !== 'super_admin' && user.role !== 'owner') {
    return <Navigate to="/" />;
  }
  return children;
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <Router>
            <Routes>
              <Route path="/login" element={<Login />} />
              
              <Route path="/admin" element={
                <AdminOrSuperAdminRoute>
                  <Dashboard />
                </AdminOrSuperAdminRoute>
              } />
              
              <Route path="/staff" element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              } />
              
              <Route path="/" element={<RootRedirect />} />
              <Route path="*" element={<Navigate to="/" />} />
            </Routes>
          </Router>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}