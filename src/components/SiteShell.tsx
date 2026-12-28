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
    <div className="min-h-screen flex flex-col bg-[#f4f5f9] dark:bg-[#090b10] text-[#11141c] dark:text-white">
      {settings.announcementActive && settings.announcementText && (
        <div className="bg-[#5865f2] px-4 py-2 text-center text-xs font-semibold text-white">
          {settings.announcementText}
        </div>
      )}

      <header className="sticky top-0 z-40 border-b border-slate-200/90 dark:border-white/[0.08] oa-glass">
        <div className="mx-auto max-w-6xl px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              handleNav('/');
            }}
            className="whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5865f2] rounded-lg"
          >
            <OALogo size={28} />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-[#9298a8]">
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
                  className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#11141c] dark:hover:text-white ${
                    active ? 'text-[#5865f2] dark:text-[#7986ff] font-semibold' : ''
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
              className="hidden sm:inline-flex items-center justify-center rounded-lg oa-gradient-bg px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {profile ? 'Open Chat' : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-white/[0.08] p-2 text-slate-700 dark:text-white cursor-pointer"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#11141c] px-6 py-4 space-y-3">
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
            <div className="pt-3 border-t border-slate-200 dark:border-white/[0.08] flex items-center gap-3">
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

      <footer className="border-t border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#090b10]">
        <div className="mx-auto max-w-6xl px-6 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
          <div className="space-y-1.5">
            <OALogo size={24} />
            <p className="text-sm text-slate-500 dark:text-[#9298a8]">
              One AI. Unlimited Possibilities.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-sm text-slate-600 dark:text-[#9298a8]">
            <a href="/pricing" onClick={(e) => { e.preventDefault(); handleNav('/pricing'); }} className="hover:text-[#11141c] dark:hover:text-white transition-colors">Pricing</a>
            <a href="/tools" onClick={(e) => { e.preventDefault(); handleNav('/tools'); }} className="hover:text-[#11141c] dark:hover:text-white transition-colors">AI Tools</a>
            <a href="/plugins" onClick={(e) => { e.preventDefault(); handleNav('/plugins'); }} className="hover:text-[#11141c] dark:hover:text-white transition-colors">Plugins</a>
            <a href="/privacy" onClick={(e) => { e.preventDefault(); handleNav('/privacy'); }} className="hover:text-[#11141c] dark:hover:text-white transition-colors">Privacy</a>
            <a href="/terms" onClick={(e) => { e.preventDefault(); handleNav('/terms'); }} className="hover:text-[#11141c] dark:hover:text-white transition-colors">Terms</a>
            <ThemeToggle />
            <PWAInstallButton variant="compact" />
          </div>
        </div>
        <div className="mx-auto max-w-6xl px-6 pb-8 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-[#9298a8]/80">
          <span>© {new Date().getFullYear()} OA AI. All rights reserved.</span>
          <span>Built by ØG CODES</span>
        </div>
      </footer>
    </div>
  );
}
