import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

const ACTIVE_CACHE_NAME = 'retaj-medical-v6';

// Purge legacy Service Worker caches immediately and ensure live deployments always load fresh code.
if ('caches' in window) {
  caches
    .keys()
    .then((keys) => {
      keys.forEach((key) => {
        if (key.startsWith('retaj-medical') && (import.meta.env.DEV || key !== ACTIVE_CACHE_NAME)) {
          caches.delete(key).catch(() => {});
        }
      });
    })
    .catch(() => {});
}

if ('serviceWorker' in navigator) {
  if (import.meta.env.DEV) {
    navigator.serviceWorker.getRegistrations().then((regs) => {
      regs.forEach((reg) => reg.unregister());
    });
  } else {
    const swUrl = `${import.meta.env.BASE_URL}sw.js`;
    let refreshing = false;

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      try {
        const lastReload = Number(sessionStorage.getItem('retaj_sw_last_reload') || '0');
        if (Date.now() - lastReload < 10000) return;
        sessionStorage.setItem('retaj_sw_last_reload', String(Date.now()));
      } catch {}
      refreshing = true;
      window.location.reload();
    });

    const checkForUpdates = (reg: ServiceWorkerRegistration) => {
      if (reg.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
      reg.update().catch(() => {});
    };

    navigator.serviceWorker
      .register(swUrl, { updateViaCache: 'none' })
      .then((reg) => {
        checkForUpdates(reg);

        reg.addEventListener('updatefound', () => {
          const newWorker = reg.installing;
          if (!newWorker) return;
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              newWorker.postMessage({ type: 'SKIP_WAITING' });
            }
          });
        });

        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            checkForUpdates(reg);
          }
        });

        window.setInterval(() => {
          checkForUpdates(reg);
        }, 5 * 60 * 1000);
      })
      .catch((err) => {
        console.warn('PWA ServiceWorker registration error:', err);
      });
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
