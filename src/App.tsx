import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { SiteShell } from './components/SiteShell.tsx';
import { AuthProvider, useAuth } from './contexts/AuthContext.tsx';
import { RouterProvider, useRouter } from './contexts/RouterContext.tsx';
import { ThemeProvider } from './contexts/ThemeContext.tsx';
import { AdminPage } from './pages/AdminPage.tsx';
import { ForgotPasswordPage, LoginPage, RegisterPage } from './pages/AuthPages.tsx';
import { ChatPage } from './pages/ChatPage.tsx';
import { HistoryPage } from './pages/HistoryPage.tsx';
import { NotFoundPage, PrivacyPolicyPage, TermsOfServicePage } from './pages/LegalPages.tsx';
import { PricingPage, UpgradePage } from './pages/PricingPages.tsx';
import { ProfilePage } from './pages/ProfilePage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { PluginsPage, ToolsPage } from './pages/ToolsAndPluginsPages.tsx';

function RootEntry() {
  const { authReady, profile } = useAuth();
  if (!authReady) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-[var(--oa-page-bg)]">
        <div className="h-7 w-7 rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
      </div>
    );
  }
  return profile ? <ChatPage /> : <LoginPage />;
}

function AppRoutes() {
  const { path, isKnownRoute } = useRouter();

  if (path === '/') {
    return <RootEntry />;
  }

  if (path === '/login') {
    return <LoginPage />;
  }

  if (path === '/register') {
    return <RegisterPage />;
  }

  if (path === '/forgot-password') {
    return <ForgotPasswordPage />;
  }

  if (path === '/chat') {
    return <ChatPage />;
  }

  if (path === '/settings') {
    return <SettingsPage />;
  }

  if (path === '/profile') {
    return <ProfilePage />;
  }

  let page = <NotFoundPage />;
  if (isKnownRoute) {
    switch (path) {
      case '/history':
        page = <HistoryPage />;
        break;
      case '/pricing':
        page = <PricingPage />;
        break;
      case '/upgrade':
        page = <UpgradePage />;
        break;
      case '/tools':
        page = <ToolsPage />;
        break;
      case '/plugins':
        page = <PluginsPage />;
        break;
      case '/admin':
        page = <AdminPage />;
        break;
      case '/privacy':
        page = <PrivacyPolicyPage />;
        break;
      case '/terms':
        page = <TermsOfServicePage />;
        break;
      default:
        page = <NotFoundPage />;
    }
  }

  return <SiteShell>{page}</SiteShell>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <RouterProvider>
            <AppRoutes />
            <OfflineIndicator />
          </RouterProvider>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
