import http from 'http';
import os from 'os';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { AurexDatabase } from './database';

export interface EncryptedSnapshotEnvelope {
  format: 'AUREX_DISK_ENC_V1';
  alg: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256-100K';
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
  updatedAt: string;
}

/**
 * Encrypts full Aurex state using AES-256-GCM + PBKDF2-SHA256 (100,000 iterations)
 * — exact same security contract as VitaCore (.axenc for Disk & OneDrive).
 */
export function encryptSnapshotWithPasskey(payload: unknown, passkey: string): EncryptedSnapshotEnvelope {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(passkey, salt, 100000, 32, 'sha256');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    format: 'AUREX_DISK_ENC_V1',
    alg: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256-100K',
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
    updatedAt: new Date().toISOString(),
  };
}

export function decryptSnapshotWithPasskey(envelope: EncryptedSnapshotEnvelope, passkey: string): unknown {
  const salt = Buffer.from(envelope.salt, 'base64');
  const iv = Buffer.from(envelope.iv, 'base64');
  const tag = Buffer.from(envelope.tag, 'base64');
  const ciphertext = Buffer.from(envelope.ciphertext, 'base64');
  const key = crypto.pbkdf2Sync(passkey, salt, 100000, 32, 'sha256');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return JSON.parse(plain.toString('utf8'));
}

export function buildQuickPairingUri(endpointUrl: string, syncPasskey: string): string {
  const payload = JSON.stringify({ ip: endpointUrl, syncKey: syncPasskey });
  return `AUREX://${Buffer.from(payload, 'utf8').toString('base64')}`;
}

export class AurexSyncServer {
  private server: http.Server | null = null;
  private db: AurexDatabase;
  private port: number;
  private sseClients = new Set<http.ServerResponse>();
  private rateLimitMap = new Map<string, { fails: number; blockedUntil: number }>();

  constructor(db: AurexDatabase, port = 4789) {
    this.db = db;
    this.port = port;
  }

  getPort(): number {
    return this.port;
  }

  isRunning(): boolean {
    return Boolean(this.server?.listening);
  }

  private getClientIp(req: http.IncomingMessage): string {
    return (
      String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
      req.socket.remoteAddress ||
      'unknown'
    );
  }

  /**
   * VitaCore Rate Limiter: 5 invalid Passkey attempts from same IP -> 15 min HTTP 429 block
   */
  private checkSyncKey(req: http.IncomingMessage, res: http.ServerResponse, urlObj: URL): boolean {
    const ip = this.getClientIp(req);
    const now = Date.now();
    const rec = this.rateLimitMap.get(ip);
    if (rec && rec.blockedUntil > now) {
      res.writeHead(429, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          error: 'TOO_MANY_REQUESTS',
          retryAfterSec: Math.ceil((rec.blockedUntil - now) / 1000),
        })
      );
      return false;
    }

    const topo = this.db.getInstallTopology();
    const expectedKey = topo?.sync_passkey || '';
    const providedKey =
      String(req.headers['x-aurex-sync-key'] || req.headers['x-vitacore-sync-key'] || '') ||
      urlObj.searchParams.get('key') ||
      '';

    if (!expectedKey || providedKey !== expectedKey) {
      const fails = (rec?.fails || 0) + 1;
      const blockedUntil = fails >= 5 ? now + 15 * 60 * 1000 : 0;
      this.rateLimitMap.set(ip, { fails: fails >= 5 ? 0 : fails, blockedUntil });
      res.writeHead(blockedUntil ? 429 : 401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: blockedUntil ? 'IP_BLOCKED_15M' : 'INVALID_SYNC_KEY' }));
      return false;
    }

    this.rateLimitMap.delete(ip);
    return true;
  }

  broadcastRevision(revision: number): void {
    const payload = `data: ${JSON.stringify({ type: 'revision', revision, ts: Date.now() })}\n\n`;
    for (const client of this.sseClients) {
      try {
        client.write(payload);
      } catch {
        this.sseClients.delete(client);
      }
    }
  }

  writeEncryptedSnapshotToDisk(targetDir: string): { ok: boolean; filePath?: string; error?: string } {
    try {
      const topo = this.db.getInstallTopology();
      const passkey = topo?.sync_passkey || 'AUREX-SYNC-2026';
      const dir = targetDir || topo?.onedrive_local_dir;
      if (!dir) {
        return { ok: false, error: 'يرجى تحديد مسار مجلد OneDrive أو مجلد الحفظ أولاً.' };
      }
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const bundle = this.db.exportSyncStateBundle();
      const envelope = encryptSnapshotWithPasskey(bundle, passkey);
      const filePath = path.join(dir, 'aurex_latest_snapshot.axenc');
      fs.writeFileSync(filePath, JSON.stringify(envelope, null, 2), 'utf8');
      return { ok: true, filePath };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'فشل كتابة الملف المشفر.' };
    }
  }

  start(): Promise<void> {
    return new Promise((resolve) => {
      if (this.server?.listening) {
        resolve();
        return;
      }

      this.server = http.createServer((req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-aurex-sync-key, x-vitacore-sync-key');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');

        if (req.method === 'OPTIONS') {
          res.writeHead(204);
          res.end();
          return;
        }

        const urlObj = new URL(req.url || '/', `http://localhost:${this.port}`);
        const pathname = urlObj.pathname;

        // 1. Public server metadata
        if (req.method === 'GET' && pathname === '/api/lan/info') {
          const topo = this.db.getInstallTopology();
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              app: 'Aurex',
              version: '2.7.0',
              hostname: os.hostname(),
              installRole: topo?.install_role || 'main_server',
              masterIp: topo?.master_ip || '127.0.0.1',
              tailscaleIp: topo?.tailscale_ip || '',
              funnelUrl: topo?.funnel_url || '',
              requiresSyncKey: Boolean(topo?.sync_passkey),
              cloudSnapshotUrl: topo?.cloud_snapshot_url || '',
              revision: topo?.sync_revision || 1,
            })
          );
          return;
        }

        // 1b. Mobile User Authentication over Tailscale (verifies PC users without touching PC session)
        if (req.method === 'POST' && pathname === '/api/lan/mobile-login') {
          if (!this.checkSyncKey(req, res, urlObj)) return;
          let body = '';
          req.on('data', (chunk) => {
            body += chunk;
          });
          req.on('end', () => {
            try {
              const parsed = body ? JSON.parse(body) : {};
              const result = this.db.verifyCredentialsStateless(
                String(parsed.identifier || ''),
                String(parsed.password || '')
              );
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify(result));
            } catch {
              res.writeHead(400, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ ok: false, error: 'INVALID_JSON' }));
            }
          });
          return;
        }

        // 2. Sync Pull
        if (req.method === 'GET' && pathname === '/api/lan/sync-pull') {
          if (!this.checkSyncKey(req, res, urlObj)) return;
          const since = Number(urlObj.searchParams.get('since') || '0');
          const topo = this.db.getInstallTopology();
          if (since && since >= (topo?.sync_revision || 1)) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ unchanged: true, revision: topo?.sync_revision || 1 }));
            return;
          }
          const state = this.db.exportSyncStateBundle();
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              revision: state.revision,
              cloudSnapshotUrl: topo?.cloud_snapshot_url || '',
              state,
            })
          );
          return;
        }

        // 3. Sync Push (Atomic merge + tombstones + SSE broadcast)
        if (req.method === 'POST' && pathname === '/api/lan/sync-push') {
          if (!this.checkSyncKey(req, res, urlObj)) return;
          let body = '';
          req.on('data', (chunk) => {
            body += chunk;
          });
          req.on('end', () => {
            try {
              const parsed = body ? JSON.parse(body) : {};
              const merged = this.db.applySyncPush(parsed);
              this.broadcastRevision(merged.revision);
              // Also auto-refresh OneDrive snapshot if configured
              const topo = this.db.getInstallTopology();
              if (topo?.onedrive_local_dir) {
                this.writeEncryptedSnapshotToDisk(topo.onedrive_local_dir);
              }
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ ok: true, revision: merged.revision, mergedState: merged }));
            } catch {
              res.writeHead(400, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'INVALID_JSON' }));
            }
          });
          return;
        }

        // 4. Live SSE Stream
        if (req.method === 'GET' && pathname === '/api/lan/sync-events') {
          if (!this.checkSyncKey(req, res, urlObj)) return;
          res.writeHead(200, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
          });
          const topo = this.db.getInstallTopology();
          res.write(`data: ${JSON.stringify({ type: 'connected', revision: topo?.sync_revision || 1 })}\n\n`);
          this.sseClients.add(res);
          req.on('close', () => {
            this.sseClients.delete(res);
          });
          return;
        }

        // 5. Mobile APK Version check (OTA Auto-Update from PC!)
        if (req.method === 'GET' && pathname === '/api/mobile/apk-version') {
          const manifestPath = path.join(process.cwd(), 'release', 'android', 'latest.json');
          if (fs.existsSync(manifestPath)) {
            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' });
            res.end(fs.readFileSync(manifestPath, 'utf8'));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ available: false, app: 'Aurex', version: '2.7.0' }));
          return;
        }

        // 6. Direct Signed APK Download (OTA!)
        if (req.method === 'GET' && pathname === '/api/mobile/apk-download') {
          const androidDir = path.join(process.cwd(), 'release', 'android');
          const manifestPath = path.join(androidDir, 'latest.json');
          if (fs.existsSync(manifestPath)) {
            const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
            const apkFile = path.join(androidDir, manifest.assetName || '');
            if (fs.existsSync(apkFile)) {
              res.writeHead(200, {
                'Content-Type': 'application/vnd.android.package-archive',
                'Content-Disposition': `attachment; filename="${manifest.assetName}"`,
              });
              fs.createReadStream(apkFile).pipe(res);
              return;
            }
          }
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'APK_NOT_FOUND' }));
          return;
        }

        // 7. Serve built React PWA (dist/) for iPhone Safari PWA over Tailscale Funnel!
        if (req.method === 'GET') {
          const distDir = path.join(__dirname, '../dist');
          const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
          const candidate = path.join(distDir, relPath);
          const target = fs.existsSync(candidate) && fs.statSync(candidate).isFile()
            ? candidate
            : path.join(distDir, 'index.html');
          if (fs.existsSync(target)) {
            const ext = path.extname(target).toLowerCase();
            const mimeMap: Record<string, string> = {
              '.html': 'text/html; charset=utf-8',
              '.js': 'application/javascript; charset=utf-8',
              '.css': 'text/css; charset=utf-8',
              '.png': 'image/png',
              '.json': 'application/json',
              '.svg': 'image/svg+xml',
            };
            const isHtml = ext === '.html';
            const isSw = path.basename(target) === 'sw.js';
            res.writeHead(200, {
              'Content-Type': mimeMap[ext] || 'application/octet-stream',
              ...(isSw ? { 'Service-Worker-Allowed': '/', 'Cache-Control': 'no-cache' } : {}),
              ...(isHtml ? { 'Cache-Control': 'no-cache' } : {}),
            });
            fs.createReadStream(target).pipe(res);
            return;
          }
        }

        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'NOT_FOUND' }));
      });

      this.server.on('error', () => {
        // Port busy (e.g. second instance) — don't crash app
        resolve();
      });

      this.server.listen(this.port, '0.0.0.0', () => {
        resolve();
      });
    });
  }

  stop(): void {
    for (const c of this.sseClients) {
      try {
        c.end();
      } catch {
        // ignore
      }
    }
    this.sseClients.clear();
    this.server?.close();
    this.server = null;
  }
}
