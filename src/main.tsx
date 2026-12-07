import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

// Register True Offline-First Service Worker (works on both Tailscale root "/" and GitHub Pages "/Aurex/")
if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  (window.location.protocol === 'https:' || window.location.hostname === 'localhost') &&
  !(window as unknown as { mizanAPI?: unknown }).mizanAPI
) {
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
      })
      .catch(() => undefined);
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
