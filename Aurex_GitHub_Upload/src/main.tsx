import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { hydrateDurableStorage } from './lib/persistentStorage';
import { applyLangToDocument, getAppLang } from './lib/i18n';
import { applyThemeToDocument, getAppTheme } from './lib/theme';

applyLangToDocument(getAppLang());
applyThemeToDocument(getAppTheme());

// Register True Offline-First Service Worker + Silent Background Auto-Update for iPhone PWA & Web
if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  (window.location.protocol === 'https:' || window.location.hostname === 'localhost') &&
  !(window as unknown as { mizanAPI?: unknown }).mizanAPI
) {
  let reloadedForUpdate = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloadedForUpdate) return;
    reloadedForUpdate = true;
    // Notify app that a fresh version activated in the background (zero data loss!)
    window.dispatchEvent(new CustomEvent('aurex-sw-updated'));
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { scope: './' })
      .then((reg) => {
        const base = new URL('./', window.location.href).href;
        const sendCurrentAssets = (worker: ServiceWorker | null) => {
          if (!worker) return;
          const urls = new Set<string>([
            base,
            new URL('index.html', base).href,
            new URL('manifest.json', base).href,
            new URL('aurex-logo.png', base).href,
          ]);
          document.querySelectorAll('script[src], link[rel="stylesheet"][href]').forEach((el) => {
            const u = el.getAttribute('src') || el.getAttribute('href');
            if (u) {
              const resolved = new URL(u, window.location.href);
              if (resolved.origin === window.location.origin) {
                urls.add(resolved.href);
              }
            }
          });
          worker.postMessage({ type: 'CACHE_URLS', urls: Array.from(urls) });
        };
        if (reg.active) sendCurrentAssets(reg.active);
        navigator.serviceWorker.ready.then((r) => sendCurrentAssets(r.active));

        // Silent background update check every 15 minutes
        setInterval(() => {
          reg.update().catch(() => undefined);
        }, 15 * 60 * 1000);
      })
      .catch(() => undefined);
  });
}

// Hydrate durable IndexedDB storage BEFORE rendering React so iPhone NEVER resets to square one!
hydrateDurableStorage().finally(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
});
