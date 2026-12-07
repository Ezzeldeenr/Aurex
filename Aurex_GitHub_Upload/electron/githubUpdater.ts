import { app, BrowserWindow, ipcMain } from 'electron';
import https from 'https';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

export const DEFAULT_GITHUB_REPO_URL = 'https://github.com/Ezzeldeenr/Aurex.git';

let pendingUpdateOnClose = false;
let downloadedUpdateFilePath: string | null = null;

export function parseGithubRepo(rawUrl?: string): { owner: string; repo: string } {
  const url = (rawUrl || DEFAULT_GITHUB_REPO_URL).trim();
  const match = url.match(/github\.com[/:]([^/]+)\/([^/.]+)/i);
  if (match) {
    return { owner: match[1], repo: match[2].replace(/\.git$/i, '') };
  }
  return { owner: 'Ezzeldeenr', repo: 'Aurex' };
}

export function extractSemver(raw?: string): string {
  if (!raw) return '';
  const match = String(raw).match(/(\d+\.\d+(?:\.\d+)?)/);
  return match ? match[1] : '';
}

export function isNewerVersion(v1?: string, v2?: string): boolean {
  const s1 = extractSemver(v1);
  const s2 = extractSemver(v2 || '1.0.0') || '1.0.0';
  if (!s1) return false;
  const p1 = s1.split('.').map((n) => parseInt(n, 10) || 0);
  const p2 = s2.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(p1.length, p2.length); i++) {
    const n1 = p1[i] || 0;
    const n2 = p2[i] || 0;
    if (n1 > n2) return true;
    if (n1 < n2) return false;
  }
  return false;
}

function fetchJsonHttps(targetUrl: string, timeoutMs = 8000): Promise<any> {
  return new Promise((resolve, reject) => {
    try {
      const parsed = new URL(targetUrl);
      const req = https.get(
        parsed,
        {
          headers: {
            'User-Agent': 'Aurex-Desktop-Updater (Windows NT 10.0)',
            Accept: 'application/vnd.github.v3+json, application/json, text/plain, */*',
          },
          timeout: timeoutMs,
        },
        (res) => {
          if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            resolve(fetchJsonHttps(res.headers.location, timeoutMs));
            return;
          }
          if (res.statusCode !== 200) {
            reject(new Error(`HTTP ${res.statusCode}`));
            return;
          }
          let data = '';
          res.on('data', (chunk) => {
            data += chunk;
          });
          res.on('end', () => {
            try {
              resolve(JSON.parse(data));
            } catch (e) {
              reject(e);
            }
          });
        }
      );
      req.on('error', reject);
      req.on('timeout', () => {
        req.destroy();
        reject(new Error('Network timeout'));
      });
    } catch (e) {
      reject(e);
    }
  });
}

function downloadFileHttps(
  targetUrl: string,
  destPath: string,
  onProgress?: (p: { percent: number; downloaded: number; total: number }) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    try {
      const parsed = new URL(targetUrl);
      const req = https.get(
        parsed,
        {
          headers: {
            'User-Agent': 'Aurex-Desktop-Updater (Windows NT 10.0)',
          },
        },
        (res) => {
          if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            resolve(downloadFileHttps(res.headers.location, destPath, onProgress));
            return;
          }
          if (res.statusCode !== 200) {
            reject(new Error(`Download HTTP error ${res.statusCode}`));
            return;
          }
          const totalBytes = parseInt(String(res.headers['content-length'] || '0'), 10);
          let downloadedBytes = 0;
          const outStream = fs.createWriteStream(destPath);

          res.on('data', (chunk) => {
            downloadedBytes += chunk.length;
            outStream.write(chunk);
            if (totalBytes > 0 && onProgress) {
              const percent = Math.min(100, Math.round((downloadedBytes / totalBytes) * 100));
              onProgress({ percent, downloaded: downloadedBytes, total: totalBytes });
            }
          });

          res.on('end', () => {
            outStream.end();
            resolve(destPath);
          });

          res.on('error', (err) => {
            outStream.end();
            reject(err);
          });
        }
      );
      req.on('error', reject);
    } catch (err) {
      reject(err);
    }
  });
}

export function registerGithubAutoUpdateHandlers(getMainWindow: () => BrowserWindow | null): void {
  ipcMain.handle('githubUpdate:check', async (_e, customRepoUrl?: string) => {
    const currentVersion = app.getVersion() || '2.6.0';
    const { owner, repo } = parseGithubRepo(customRepoUrl);

    try {
      const releasesApiUrl = `https://api.github.com/repos/${owner}/${repo}/releases/latest`;
      let releaseData: any = null;
      try {
        releaseData = await fetchJsonHttps(releasesApiUrl);
      } catch {
        releaseData = null;
      }

      if (releaseData && (releaseData.tag_name || releaseData.name)) {
        const rawTag = String(releaseData.tag_name || releaseData.name || '');
        const assets: Array<{ name: string; browser_download_url: string; size: number }> = Array.isArray(
          releaseData.assets
        )
          ? releaseData.assets
          : [];
        // Prefer Setup installer .exe over portable .exe
        const setupAsset =
          assets.find((a) => /setup.*\.exe$/i.test(a.name || '')) ||
          assets.find((a) => /\.exe$/i.test(a.name || ''));
        const apkAsset = assets.find((a) => /\.apk$/i.test(a.name || ''));

        const remoteVersion =
          extractSemver(rawTag) ||
          extractSemver(releaseData.name) ||
          extractSemver(setupAsset?.name) ||
          rawTag.replace(/^[vV]/, '').trim();

        if (isNewerVersion(remoteVersion, currentVersion)) {
          const chosen = setupAsset || assets[0];
          return {
            success: true,
            hasUpdate: true,
            currentVersion,
            latestVersion: remoteVersion,
            releaseName: releaseData.name || `Aurex v${remoteVersion}`,
            releaseNotes: releaseData.body || 'تحديث رسمي جديد لمنظومة Aurex من مستودع GitHub',
            downloadUrl:
              chosen?.browser_download_url ||
              releaseData.html_url ||
              `https://github.com/${owner}/${repo}/releases/tag/${rawTag}`,
            assetName: chosen?.name || `Aurex Setup ${remoteVersion}.exe`,
            assetSize: chosen?.size || 0,
            apkDownloadUrl: apkAsset?.browser_download_url || '',
            publishedAt: releaseData.published_at
              ? String(releaseData.published_at).slice(0, 10)
              : new Date().toISOString().slice(0, 10),
          };
        }
      }

      return {
        success: true,
        hasUpdate: false,
        currentVersion,
        latestVersion: currentVersion,
        message:
          'البرنامج يعمل بأحدث إصدار رسمي مستقر ومحمي بالكامل. لا توجد إصدارات أحدث منشورة على GitHub حالياً.',
      };
    } catch (err) {
      return {
        success: false,
        hasUpdate: false,
        currentVersion,
        latestVersion: currentVersion,
        error: err instanceof Error ? err.message : 'تعذر الاتصال بـ GitHub',
      };
    }
  });

  ipcMain.handle(
    'githubUpdate:download',
    async (_e, params: { downloadUrl: string; assetName?: string; expectedSize?: number }) => {
      const downloadUrl = params?.downloadUrl;
      const expectedSize = Number(params?.expectedSize || 0);
      if (!downloadUrl) return { success: false, error: 'رابط التحميل غير متوفر.' };

      try {
        const updatesDir = path.join(app.getPath('userData'), 'Updates');
        fs.mkdirSync(updatesDir, { recursive: true });
        const fileName =
          params.assetName || decodeURIComponent(path.basename(new URL(downloadUrl).pathname)) || 'Aurex_Update.exe';
        const destPath = path.join(updatesDir, fileName);

        const win = getMainWindow();
        if (expectedSize > 0 && fs.existsSync(destPath)) {
          const existingSize = fs.statSync(destPath).size;
          if (existingSize === expectedSize) {
            if (win && !win.isDestroyed()) {
              win.webContents.send('githubUpdate:progress', {
                percent: 100,
                downloaded: existingSize,
                total: expectedSize,
              });
            }
            downloadedUpdateFilePath = destPath;
            return { success: true, filePath: destPath, fileName, alreadyDownloaded: true };
          }
        }

        await downloadFileHttps(downloadUrl, destPath, (progress) => {
          const w = getMainWindow();
          if (w && !w.isDestroyed()) {
            w.webContents.send('githubUpdate:progress', progress);
          }
        });

        const finalSize = fs.existsSync(destPath) ? fs.statSync(destPath).size : 0;
        if (finalSize === 0 || (expectedSize > 0 && finalSize < expectedSize * 0.99)) {
          try {
            fs.unlinkSync(destPath);
          } catch {
            // ignore
          }
          return { success: false, error: 'حجم الملف المحمّل غير مكتمل، يرجى إعادة المحاولة.' };
        }

        downloadedUpdateFilePath = destPath;
        return { success: true, filePath: destPath, fileName };
      } catch (err) {
        return {
          success: false,
          error: err instanceof Error ? err.message : 'فشل تنزيل التحديث.',
        };
      }
    }
  );

  ipcMain.handle('githubUpdate:apply', async (_e, params?: { filePath?: string; silent?: boolean }) => {
    const targetFile = params?.filePath || downloadedUpdateFilePath;
    if (targetFile && fs.existsSync(targetFile) && path.extname(targetFile).toLowerCase() === '.exe') {
      try {
        const args = params?.silent === false ? [] : ['/S'];
        const child = spawn(targetFile, args, {
          detached: true,
          stdio: 'ignore',
        });
        child.unref();
        setTimeout(() => {
          app.quit();
        }, 800);
        return { success: true, action: 'installer_launched' };
      } catch {
        // fallback below
      }
    }
    app.relaunch();
    app.exit(0);
    return { success: true, action: 'relaunch' };
  });

  ipcMain.handle('githubUpdate:setInstallOnClose', (_e, shouldInstall: boolean) => {
    pendingUpdateOnClose = Boolean(shouldInstall);
    return { success: true, installOnClose: pendingUpdateOnClose };
  });

  app.on('before-quit', () => {
    if (pendingUpdateOnClose && downloadedUpdateFilePath && fs.existsSync(downloadedUpdateFilePath)) {
      try {
        const child = spawn(downloadedUpdateFilePath, ['/S'], { detached: true, stdio: 'ignore' });
        child.unref();
        pendingUpdateOnClose = false;
      } catch {
        // ignore
      }
    }
  });
}
