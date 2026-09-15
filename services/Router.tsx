// Router with AuthGuard and URL persistence
import React, { useEffect, useState, Component, ErrorInfo, ReactNode } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate, Outlet } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { useSync } from './SyncContext';

// AuthGuard - protège les routes nécessitant une authentification
const AuthGuard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isLoading, isAuthenticated } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      const from = location.pathname + location.search;
      navigate('/login', { state: { from }, replace: true });
    }
  }, [isLoading, isAuthenticated, location, navigate]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-indigo-600 to-violet-700 flex items-center justify-center">
        <div className="w-12 h-12 border-4 border-indigo-200 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  return <>{children}</>;
};

// ErrorBoundary pour capturer les erreurs de rendu
interface ErrorBoundaryProps {
  children: ReactNode;
}
interface ErrorBoundaryState {
  hasError: boolean;
}
class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('[ErrorBoundary] Route error:', error, errorInfo);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-4">
          <div className="text-center text-red-600">
            <h2 className="text-xl font-bold">Erreur d'application</h2>
            <p className="mt-2">L'application a rencontré une erreur. Veuillez redémarrer.</p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// Pages (importées dynamiquement pour code-splitting)
const LoginPage = React.lazy(() => import('../components/LoginPage'));
const HomePage = React.lazy(() => import('../components/HomePage'));
const SessionsPage = React.lazy(() => import('../components/SessionsPage'));
const SessionDetailPage = React.lazy(() => import('../components/SessionDetailPage'));
const ScanPage = React.lazy(() => import('../components/ScanPage'));
const SettingsPage = React.lazy(() => import('../components/SettingsPage'));
const AppPage = React.lazy(() => import('../App'));

// Wrapper pour Suspense
const withSuspense = (Component: React.ComponentType) => (props: any) => (
  <React.Suspense fallback={
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-indigo-600 to-violet-700">
      <div className="w-8 h-8 border-4 border-indigo-200 border-t-transparent rounded-full animate-spin" />
    </div>
  }>
    <Component {...props} />
  </React.Suspense>
);

// Export des pages wrapped
export const LoginPageWrapped = withSuspense(LoginPage);
export const HomePageWrapped = withSuspense(HomePage);
export const SessionsPageWrapped = withSuspense(SessionsPage);
export const SessionDetailPageWrapped = withSuspense(SessionDetailPage);
export const ScanPageWrapped = withSuspense(ScanPage);
export const SettingsPageWrapped = withSuspense(SettingsPage);
export const AppPageWrapped = withSuspense(AppPage);

// Routes principales
export const AppRoutes: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-indigo-600 to-violet-700 flex items-center justify-center">
        <div className="w-12 h-12 border-4 border-indigo-200 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <Routes>
        {/* Login - public */}
        <Route path="/login" element={<LoginPageWrapped />} />

        {/* Routes protégées */}
        <Route element={<AuthGuard><Outlet /></AuthGuard>}>
          <Route path="/" element={<Navigate to="/app" replace />} />
          <Route path="/app" element={<AppPageWrapped />} />
          <Route path="/home" element={<HomePageWrapped />} />
          <Route path="/sessions" element={<SessionsPageWrapped />} />
          <Route path="/sessions/:sessionId" element={<SessionDetailPageWrapped />} />
          <Route path="/scan" element={<ScanPageWrapped />} />
          <Route path="/settings" element={<SettingsPageWrapped />} />
        </Route>

        {/* 404 */}
        <Route path="*" element={<Navigate to="/home" replace />} />
      </Routes>
    </ErrorBoundary>
  );
}