import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined') {
  // Prevent benign ResizeObserver / aborted fetch rejections from surfacing as uncaught crashes
  window.addEventListener('error', (event) => {
    const msg = String(event.message || '');
    if (
      msg.includes('ResizeObserver loop limit exceeded') ||
      msg.includes('ResizeObserver loop completed with undelivered notifications')
    ) {
      event.preventDefault();
    }
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason as { name?: string; message?: string } | undefined;
    const name = String(reason?.name || '');
    const msg = String(reason?.message || '');
    if (name === 'AbortError' || msg.includes('aborted')) {
      event.preventDefault();
      return;
    }
    console.error('[OA AI] Unhandled promise rejection:', reason);
  });

  // Register SW safely without force-reloading an active chat or streaming response
  registerSW({
    immediate: true,
    onNeedRefresh() {
      // Updated worker activates automatically on next load/navigation
    },
    onRegisterError(err) {
      console.warn('[OA AI] Service worker registration skipped:', err);
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
