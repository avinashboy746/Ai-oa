import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AppRoute } from '../types/oa.ts';

const VALID_ROUTES = new Set<string>([
  '/',
  '/login',
  '/register',
  '/forgot-password',
  '/chat',
  '/history',
  '/profile',
  '/settings',
  '/pricing',
  '/upgrade',
  '/tools',
  '/plugins',
  '/admin',
  '/privacy',
  '/terms',
]);

interface RouterContextValue {
  path: string;
  query: URLSearchParams;
  navigate: (to: string, replace?: boolean) => void;
  isKnownRoute: boolean;
}

const RouterContext = createContext<RouterContextValue | null>(null);

function parseLocation() {
  if (typeof window === 'undefined') {
    return { path: '/', query: new URLSearchParams() };
  }
  const cleanPath =
    window.location.pathname !== '/' && window.location.pathname.endsWith('/')
      ? window.location.pathname.slice(0, -1)
      : window.location.pathname || '/';
  return {
    path: cleanPath,
    query: new URLSearchParams(window.location.search),
  };
}

export function RouterProvider({ children }: { children: ReactNode }) {
  const [loc, setLoc] = useState(() => parseLocation());

  useEffect(() => {
    const handlePop = () => setLoc(parseLocation());
    window.addEventListener('popstate', handlePop);
    return () => window.removeEventListener('popstate', handlePop);
  }, []);

  const navigate = useCallback((to: string, replace = false) => {
    if (replace) {
      window.history.replaceState({}, '', to);
    } else {
      window.history.pushState({}, '', to);
    }
    setLoc(parseLocation());
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const isKnownRoute = VALID_ROUTES.has(loc.path as AppRoute);

  return (
    <RouterContext.Provider value={{ path: loc.path, query: loc.query, navigate, isKnownRoute }}>
      {children}
    </RouterContext.Provider>
  );
}

export function useRouter(): RouterContextValue {
  const ctx = useContext(RouterContext);
  if (!ctx) throw new Error('useRouter must be used inside RouterProvider');
  return ctx;
}
