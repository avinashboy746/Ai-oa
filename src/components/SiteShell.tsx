import { Menu, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useRouter } from '../contexts/RouterContext.tsx';
import { OALogo } from './OALogo.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { ThemeToggle } from './ThemeToggle.tsx';

export function SiteShell({ children }: { children: ReactNode }) {
  const { navigate, path } = useRouter();
  const { profile, settings } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navLinks = [
    { label: 'Chat', href: '/chat' },
    { label: 'Tools', href: '/tools' },
    { label: 'Plugins', href: '/plugins' },
    { label: 'Pricing', href: '/pricing' },
  ];

  const handleNav = (href: string) => {
    setMobileMenuOpen(false);
    navigate(href);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#07090F] text-slate-900 dark:text-slate-100">
      {settings.announcementActive && settings.announcementText && (
        <div className="bg-blue-600 text-white px-4 py-2 text-center text-xs font-medium">
          {settings.announcementText}
        </div>
      )}

      <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-slate-800/80 oa-glass">
        <div className="mx-auto max-w-6xl px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              handleNav('/');
            }}
            className="whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-lg"
          >
            <OALogo size={28} />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            {navLinks.map((link) => {
              const active = path === link.href;
              return (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={(e) => {
                    e.preventDefault();
                    handleNav(link.href);
                  }}
                  className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 dark:hover:text-white ${
                    active ? 'text-blue-600 dark:text-cyan-400 font-semibold' : ''
                  }`}
                >
                  {link.label}
                </a>
              );
            })}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => handleNav(profile ? '/chat' : '/login')}
              className="hidden sm:inline-flex items-center justify-center rounded-lg oa-gradient-bg px-4 py-2 text-sm font-semibold text-white hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              {profile ? 'Open Chat' : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 p-2 text-slate-700 dark:text-slate-200 cursor-pointer"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F1A] px-6 py-4 space-y-3">
            <div className="flex flex-col space-y-2">
              {navLinks.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={(e) => {
                    e.preventDefault();
                    handleNav(link.href);
                  }}
                  className="py-2 text-sm font-medium text-slate-700 dark:text-slate-200"
                >
                  {link.label}
                </a>
              ))}
              {profile && (
                <>
                  <a
                    href="/profile"
                    onClick={(e) => {
                      e.preventDefault();
                      handleNav('/profile');
                    }}
                    className="py-2 text-sm font-medium text-slate-700 dark:text-slate-200"
                  >
                    Profile
                  </a>
                  <a
                    href="/settings"
                    onClick={(e) => {
                      e.preventDefault();
                      handleNav('/settings');
                    }}
                    className="py-2 text-sm font-medium text-slate-700 dark:text-slate-200"
                  >
                    Settings
                  </a>
                </>
              )}
            </div>
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-3">
              <button
                type="button"
                onClick={() => handleNav(profile ? '/chat' : '/login')}
                className="flex-1 rounded-lg oa-gradient-bg py-2.5 text-sm font-semibold text-white cursor-pointer"
              >
                {profile ? 'Open Chat' : 'Sign In'}
              </button>
              <ThemeToggle />
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#07090F]">
        <div className="mx-auto max-w-6xl px-6 py-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
          <div className="space-y-2">
            <OALogo size={24} />
            <p className="text-sm text-slate-500 dark:text-slate-400">
              One AI. Unlimited Possibilities.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-sm text-slate-600 dark:text-slate-400">
            <a href="/pricing" onClick={(e) => { e.preventDefault(); handleNav('/pricing'); }} className="hover:text-slate-900 dark:hover:text-white">Pricing</a>
            <a href="/tools" onClick={(e) => { e.preventDefault(); handleNav('/tools'); }} className="hover:text-slate-900 dark:hover:text-white">AI Tools</a>
            <a href="/plugins" onClick={(e) => { e.preventDefault(); handleNav('/plugins'); }} className="hover:text-slate-900 dark:hover:text-white">Plugins</a>
            <a href="/privacy" onClick={(e) => { e.preventDefault(); handleNav('/privacy'); }} className="hover:text-slate-900 dark:hover:text-white">Privacy</a>
            <a href="/terms" onClick={(e) => { e.preventDefault(); handleNav('/terms'); }} className="hover:text-slate-900 dark:hover:text-white">Terms</a>
            <ThemeToggle />
            <PWAInstallButton variant="compact" />
          </div>
        </div>
        <div className="mx-auto max-w-6xl px-6 pb-8 text-xs text-slate-500 dark:text-slate-500">
          © {new Date().getFullYear()} OA AI. All rights reserved.
        </div>
      </footer>
    </div>
  );
}
