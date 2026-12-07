const CACHE_NAME = 'aurex-pwa-v2.6.2';

// Resolve all paths relative to the Service Worker's own directory so it works identically on:
// - Tailscale root (https://<pc>.ts.net:8443/)
// - GitHub Pages subpath (https://ezzeldeenr.github.io/Aurex/)
const BASE_URL = new URL('./', self.location.href).href;
const toScoped = (rel) => new URL(rel.replace(/^\.?\//, ''), BASE_URL).href;

const INDEX_URL = toScoped('index.html');
const ROOT_URL = BASE_URL;
const CORE_SHELL = [ROOT_URL, INDEX_URL, toScoped('manifest.json'), toScoped('aurex-logo.png')];

// Extract all local JS/CSS asset URLs referenced inside index.html so iPhone caches the ENTIRE app on first load!
async function precacheAppAndAssets(cache) {
  await Promise.all(
    CORE_SHELL.map((url) =>
      fetch(url, { cache: 'no-cache' })
        .then((res) => {
          if (res && res.status === 200) {
            return cache.put(url, res.clone());
          }
        })
        .catch(() => undefined)
    )
  );

  try {
    const htmlRes = await cache.match(INDEX_URL);
    if (htmlRes) {
      const html = await htmlRes.text();
      const assetUrls = new Set();
      const regex = /(?:src|href)=["'](\.?\/assets\/[^"']+)["']/g;
      let m;
      while ((m = regex.exec(html)) !== null) {
        assetUrls.add(toScoped(m[1]));
      }
      await Promise.all(
        Array.from(assetUrls).map((assetUrl) =>
          fetch(assetUrl)
            .then((res) => {
              if (res && res.status === 200) {
                return cache.put(assetUrl, res.clone());
              }
            })
            .catch(() => undefined)
        )
      );
    }
  } catch {
    // ignore
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => precacheAppAndAssets(cache))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Allow client page to force-cache all currently loaded script/style URLs immediately
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'CACHE_URLS' && Array.isArray(event.data.urls)) {
    event.waitUntil(
      caches.open(CACHE_NAME).then((cache) =>
        Promise.all(
          event.data.urls.map((u) =>
            fetch(u)
              .then((res) => {
                if (res && res.status === 200) return cache.put(u, res.clone());
              })
              .catch(() => undefined)
          )
        )
      )
    );
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Only handle same-origin requests; never intercept live API endpoints
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/api/')) return;

  // Navigation requests (iPhone PWA launch offline or when PC is OFF!):
  // CACHE-FIRST INSTANT STARTUP -> revalidate in background ONLY if server returns valid 200 Aurex HTML!
  if (req.mode === 'navigate') {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = (await cache.match(INDEX_URL)) || (await cache.match(ROOT_URL));

        const bgUpdate = fetch(INDEX_URL, { cache: 'no-cache' })
          .then(async (res) => {
            if (res && res.status === 200) {
              const clone = res.clone();
              const text = await res.clone().text();
              if (text.includes('id="root"')) {
                await cache.put(INDEX_URL, clone);
                await precacheAppAndAssets(cache);
              }
              return res;
            }
            return null;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(bgUpdate);
          return cached;
        }
        const live = await bgUpdate;
        return live || new Response('Aurex Offline — يرجى فتح التطبيق مرة واحدة مع توفر الإنترنت لتفعيل وضع الأوفلاين.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      })
    );
    return;
  }

  // Static JS/CSS/Images: Cache-First (instant offline startup), update only on HTTP 200!
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      if (cached) {
        return cached;
      }
      try {
        const res = await fetch(req);
        if (res && res.status === 200 && (res.type === 'basic' || res.type === 'cors')) {
          cache.put(req, res.clone());
        }
        return res;
      } catch {
        return new Response('', { status: 504 });
      }
    })
  );
});

// Background Web Push Notifications for iPhone iOS 16.4+ PWA & Web (works even when app is CLOSED!)
self.addEventListener('push', (event) => {
  let payload = { title: 'Aurex — تنبيه مالي', body: 'لديك تحديث جديد في حسابك' };
  try {
    if (event.data) {
      const parsed = event.data.json();
      if (parsed && (parsed.title || parsed.body)) payload = parsed;
    }
  } catch {
    if (event.data) payload.body = event.data.text();
  }
  event.waitUntil(
    self.registration.showNotification(payload.title || 'Aurex', {
      body: payload.body || '',
      icon: toScoped('aurex-logo.png'),
      badge: toScoped('aurex-logo.png'),
      dir: 'rtl',
      lang: 'ar',
      vibrate: [200, 100, 200],
      data: { url: BASE_URL },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || BASE_URL;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.startsWith(BASE_URL) && 'focus' in client) {
          return client.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});
