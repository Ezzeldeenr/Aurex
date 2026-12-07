import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import https from 'https';
import http from 'http';

/**
 * Aurex Tailscale Auto-Exposure
 * - Never touches port 443 (used by other apps like VITACORE Clinic).
 * - Exposes the local Aurex server (127.0.0.1:4789) on a DEDICATED HTTPS port
 *   (8443 or 10000 — the only extra ports Tailscale Funnel allows), so the
 *   mobile link is unique: https://<machine>.<tailnet>.ts.net:8443
 * - Tries Funnel (public, works on phones without the Tailscale app) then falls
 *   back to Serve (tailnet-only), then to the raw Tailscale IP http://100.x.x.x:4789.
 */

export interface TailscaleExposure {
  installed: boolean;
  running: boolean;
  tailscaleIp: string;
  dnsName: string;
  mode: 'funnel' | 'serve' | 'ip' | 'none';
  httpsPort: number;
  mobileUrl: string;
  fallbackUrl: string;
  error: string;
}

const CANDIDATE_PORTS = [8443, 10000];

export function findTailscaleExe(): string {
  const candidates = [
    'C:\\Program Files\\Tailscale\\tailscale.exe',
    'C:\\Program Files (x86)\\Tailscale\\tailscale.exe',
    '/usr/bin/tailscale',
    '/usr/local/bin/tailscale',
    '/Applications/Tailscale.app/Contents/MacOS/Tailscale',
  ];
  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) return c;
    } catch {
      // ignore
    }
  }
  return 'tailscale';
}

function runTs(args: string[], timeoutMs = 8000): Promise<{ ok: boolean; out: string; err: string }> {
  return new Promise((resolve) => {
    execFile(
      findTailscaleExe(),
      args,
      { timeout: timeoutMs, windowsHide: true },
      (error, stdout, stderr) => {
        resolve({ ok: !error, out: String(stdout || ''), err: String(stderr || error?.message || '') });
      }
    );
  });
}

function detectTailscaleIpFromInterfaces(): string {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        const p = net.address.split('.').map(Number);
        if ((p[0] === 100 && p[1] >= 64 && p[1] <= 127) || name.toLowerCase().includes('tailscale')) {
          return net.address;
        }
      }
    }
  }
  return '';
}

let cached: TailscaleExposure | null = null;
let inflight: Promise<TailscaleExposure> | null = null;

export function getCachedExposure(): TailscaleExposure | null {
  return cached;
}

/**
 * Ensures Aurex is exposed through Tailscale on its own HTTPS port.
 * Safe to call repeatedly (reuses an existing mapping to the local port).
 */
export function ensureTailscaleExposure(localPort: number, force = false): Promise<TailscaleExposure> {
  if (cached && !force && cached.mode !== 'none') return Promise.resolve(cached);
  if (inflight) return inflight;
  inflight = doEnsure(localPort).then((r) => {
    cached = r;
    inflight = null;
    return r;
  });
  return inflight;
}

async function doEnsure(localPort: number): Promise<TailscaleExposure> {
  const result: TailscaleExposure = {
    installed: false,
    running: false,
    tailscaleIp: detectTailscaleIpFromInterfaces(),
    dnsName: '',
    mode: 'none',
    httpsPort: 0,
    mobileUrl: '',
    fallbackUrl: '',
    error: '',
  };

  const status = await runTs(['status', '--json'], 5000);
  if (!status.out.trim()) {
    result.error = 'Tailscale غير مثبت أو غير مشغل على هذا الجهاز.';
    if (result.tailscaleIp) {
      result.mode = 'ip';
      result.mobileUrl = `http://${result.tailscaleIp}:${localPort}`;
      result.fallbackUrl = result.mobileUrl;
    }
    return result;
  }
  result.installed = true;

  try {
    const parsed = JSON.parse(status.out);
    const self = parsed?.Self;
    result.running = parsed?.BackendState === 'Running';
    if (Array.isArray(self?.TailscaleIPs) && self.TailscaleIPs[0]) result.tailscaleIp = self.TailscaleIPs[0];
    if (typeof self?.DNSName === 'string') result.dnsName = self.DNSName.replace(/\.$/, '');
  } catch {
    // ignore
  }

  if (result.tailscaleIp) result.fallbackUrl = `http://${result.tailscaleIp}:${localPort}`;

  if (!result.running || !result.dnsName) {
    result.error = 'Tailscale مثبت لكن غير متصل. افتح Tailscale وسجل الدخول.';
    if (result.fallbackUrl) {
      result.mode = 'ip';
      result.mobileUrl = result.fallbackUrl;
    }
    return result;
  }

  // Inspect existing serve config: reuse a port already proxying to Aurex, avoid ports used by other apps.
  const usedPorts = new Set<number>();
  let reusePort = 0;
  let reuseFunnel = false;
  const serveStatus = await runTs(['serve', 'status', '--json'], 5000);
  try {
    const cfg = JSON.parse(serveStatus.out || '{}');
    for (const p of Object.keys(cfg?.TCP || {})) usedPorts.add(Number(p));
    const web = cfg?.Web || {};
    for (const hostPort of Object.keys(web)) {
      const port = Number(hostPort.split(':').pop());
      usedPorts.add(port);
      const handlers = web[hostPort]?.Handlers || {};
      for (const h of Object.values<any>(handlers)) {
        const proxy = String(h?.Proxy || '');
        if (proxy.endsWith(`:${localPort}`) || proxy.endsWith(`:${localPort}/`)) {
          reusePort = port;
          reuseFunnel = Boolean(cfg?.AllowFunnel?.[hostPort]);
        }
      }
    }
  } catch {
    // ignore (no serve config yet)
  }

  if (reusePort) {
    result.httpsPort = reusePort;
    result.mode = reuseFunnel ? 'funnel' : 'serve';
    result.mobileUrl = `https://${result.dnsName}${reusePort === 443 ? '' : `:${reusePort}`}`;
    return result;
  }

  const port = CANDIDATE_PORTS.find((p) => !usedPorts.has(p));
  if (!port) {
    result.error = 'كل منافذ Tailscale (8443 / 10000) مستخدمة من برامج أخرى. تم استخدام رابط IP الاحتياطي.';
    result.mode = result.fallbackUrl ? 'ip' : 'none';
    result.mobileUrl = result.fallbackUrl;
    return result;
  }

  const target = `http://127.0.0.1:${localPort}`;
  const funnel = await runTs(['funnel', '--bg', '--yes', `--https=${port}`, target], 15000);
  if (funnel.ok) {
    result.mode = 'funnel';
  } else {
    // Older CLI without --yes
    const funnel2 = await runTs(['funnel', '--bg', `--https=${port}`, target], 15000);
    if (funnel2.ok) {
      result.mode = 'funnel';
    } else {
      const serve = await runTs(['serve', '--bg', '--yes', `--https=${port}`, target], 15000);
      const serveOk = serve.ok || (await runTs(['serve', '--bg', `--https=${port}`, target], 15000)).ok;
      if (serveOk) {
        result.mode = 'serve';
      } else {
        result.error = `تعذر تشغيل Tailscale Serve/Funnel: ${(funnel2.err || serve.err).slice(0, 200)}`;
        result.mode = result.fallbackUrl ? 'ip' : 'none';
        result.mobileUrl = result.fallbackUrl;
        return result;
      }
    }
  }

  result.httpsPort = port;
  result.mobileUrl = `https://${result.dnsName}:${port}`;
  return result;
}

/** Live probe of a mobile URL: GET <url>/api/lan/info must answer with app = Aurex. */
export function probeAurexUrl(url: string, timeoutMs = 8000): Promise<{ ok: boolean; error?: string; ms?: number }> {
  return new Promise((resolve) => {
    if (!url) {
      resolve({ ok: false, error: 'لا يوجد رابط' });
      return;
    }
    const started = Date.now();
    let target: URL;
    try {
      target = new URL('/api/lan/info', url);
    } catch {
      resolve({ ok: false, error: 'رابط غير صالح' });
      return;
    }
    const lib = target.protocol === 'https:' ? https : http;
    const req = lib.get(target, { timeout: timeoutMs }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => {
        try {
          const j = JSON.parse(body);
          if (j?.app === 'Aurex') {
            resolve({ ok: true, ms: Date.now() - started });
          } else {
            resolve({ ok: false, error: 'الرابط يفتح برنامجاً آخر وليس Aurex' });
          }
        } catch {
          resolve({ ok: false, error: `استجابة غير متوقعة (HTTP ${res.statusCode})` });
        }
      });
    });
    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, error: 'انتهت مهلة الاتصال' });
    });
    req.on('error', (e) => resolve({ ok: false, error: e.message }));
  });
}
