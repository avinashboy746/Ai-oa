import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { SiteShell } from './components/SiteShell.tsx';
import { AuthProvider } from './contexts/AuthContext.tsx';
import { RouterProvider, useRouter } from './contexts/RouterContext.tsx';
import { ThemeProvider } from './contexts/ThemeContext.tsx';
import { AdminPage } from './pages/AdminPage.tsx';
import { ForgotPasswordPage, LoginPage, RegisterPage } from './pages/AuthPages.tsx';
import { ChatPage } from './pages/ChatPage.tsx';
import { HistoryPage } from './pages/HistoryPage.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { NotFoundPage, PrivacyPolicyPage, TermsOfServicePage } from './pages/LegalPages.tsx';
import { PricingPage, UpgradePage } from './pages/PricingPages.tsx';
import { ProfilePage } from './pages/ProfilePage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { PluginsPage, ToolsPage } from './pages/ToolsAndPluginsPages.tsx';

function AppRoutes() {
  const { path, isKnownRoute } = useRouter();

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
      case '/':
        page = <HomePage />;
        break;
      case '/login':
        page = <LoginPage />;
        break;
      case '/register':
        page = <RegisterPage />;
        break;
      case '/forgot-password':
        page = <ForgotPasswordPage />;
        break;
      case '/history':
        page = <HistoryPage />;
        break;
      case '/profile':
        page = <ProfilePage />;
        break;
      case '/settings':
        page = <SettingsPage />;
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
