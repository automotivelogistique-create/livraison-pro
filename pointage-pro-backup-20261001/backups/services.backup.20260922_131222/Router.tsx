// Router with AuthGuard and URL persistence
import React, { useEffect, useState } from 'react';
import { ReactNode } from 'react';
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
interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}
class ErrorBoundary extends React.Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error('[ErrorBoundary] Route error:', error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      const msg = this.state.error?.message || 'Erreur inconnue';
      return (
        <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-slate-50">
          <div className="text-center text-red-600 max-w-md">
            <h2 className="text-xl font-bold mb-2">Erreur d'application</h2>
            <p className="mt-2 mb-4">L'application a rencontré une erreur.</p>
            <pre className="text-xs text-left bg-red-50 border border-red-200 rounded-lg p-2 mb-4 whitespace-pre-wrap break-all">{msg}</pre>
            <div className="flex gap-2 justify-center">
              <button
                onClick={this.handleReset}
                className="px-4 py-2 bg-indigo-600 text-white text-sm rounded-lg hover:bg-indigo-700"
              >
                Réessayer
              </button>
              <button
                onClick={() => { try { localStorage.clear(); } catch {} window.location.reload(); }}
                className="px-4 py-2 bg-slate-600 text-white text-sm rounded-lg hover:bg-slate-700"
              >
                Réinitialiser les données
              </button>
            </div>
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