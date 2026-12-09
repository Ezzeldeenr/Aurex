import { app, BrowserWindow, ipcMain, dialog, shell } from 'electron';
import { execFile } from 'child_process';
import path from 'path';
import fs from 'fs';
import { AurexDatabase } from './database';
import { AurexSyncServer, buildQuickPairingUri } from './syncServer';
import { ensureTailscaleExposure, getCachedExposure, probeAurexUrl } from './tailscale';
import { registerGithubAutoUpdateHandlers } from './githubUpdater';

/** A manually saved URL is only trusted if it carries an explicit port (bare *.ts.net = port 443 = other apps). */
function isTrustedManualUrl(u: string): boolean {
  if (!u?.trim()) return false;
  try {
    const parsed = new URL(u.trim());
    if (parsed.hostname.endsWith('.ts.net') && !parsed.port) return false;
    return true;
  } catch {
    return false;
  }
}

let mainWindow: BrowserWindow | null = null;
let db: AurexDatabase;
let syncServer: AurexSyncServer;

async function createWindow() {
  const dbPath = path.join(app.getPath('userData'), 'aurex.db');
  db = new AurexDatabase(dbPath);
  await db.init();

  syncServer = new AurexSyncServer(db, 4789);
  await syncServer.start();

  // Zero-IP Tailscale auto-exposure on a dedicated HTTPS port (never 443)
  ensureTailscaleExposure(syncServer.getPort())
    .then((exp) => {
      if (exp.mobileUrl) {
        db.updateInstallTopology({ tailscale_ip: exp.tailscaleIp, funnel_url: exp.mobileUrl });
      }
    })
    .catch(() => undefined);

  registerIpcHandlers();
  registerGithubAutoUpdateHandlers(() => mainWindow);

  // Salary payday auto-deposit + Credit Card payday installments + Recurring bills auto-deduct
  const runSalaryCheck = () => {
    try {
      const res = db.processSalaryAutoDeposits();
      const ccCount = db.processCreditCardInstallmentsOnPayday();
      const billsCount = db.processRecurringBillsAutoDeduct();
      if (res.deposited.length || ccCount > 0 || billsCount > 0) {
        mainWindow?.webContents.send('aurex:dataChanged', {
          reason: 'scheduled',
          deposited: res.deposited,
          ccCount,
          billsCount,
        });
      }
    } catch {
      // ignore
    }
  };
  runSalaryCheck();
  setInterval(runSalaryCheck, 30 * 60 * 1000);

  const iconPath = path.join(__dirname, '../public/aurex-logo.png');

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1024,
    minHeight: 680,
    title: 'Aurex — المساعد المالي الذكي وإدارة الثروة',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#020617',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;

  if (devUrl) {
    mainWindow.loadURL(devUrl).catch(() => {
      mainWindow?.loadFile(path.join(__dirname, '../dist/index.html'));
    });
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers() {
  // Auth
  ipcMain.handle('auth:getCurrentUser', () => db.getCurrentUser());
  ipcMain.handle('auth:login', (_e, email: string, password: string) => db.login(email, password));
  ipcMain.handle(
    'auth:register',
    (_e, name: string, email: string, password: string, phone?: string, username?: string) =>
      db.register(name, email, password, phone || '', username || '')
  );
  ipcMain.handle('auth:logout', () => db.logout());

  // Admin RBAC + Licensing + Sync Topology
  ipcMain.handle('admin:listUsers', () => db.adminListUsers());
  ipcMain.handle('admin:createUser', (_e, data) => db.adminCreateUser(data));
  ipcMain.handle('admin:updateUser', (_e, id: number, patch) => db.adminUpdateUser(id, patch));
  ipcMain.handle('admin:deleteUser', (_e, id: number) => db.adminDeleteUser(id));
  ipcMain.handle('admin:getAuditLogs', () => db.adminGetAuditLogs());

  ipcMain.handle('license:get', () => db.getLicenseSettings());
  ipcMain.handle('license:update', (_e, patch) => db.updateLicenseSettings(patch));
  ipcMain.handle('license:verifyPasscode', (_e, passcode: string) => db.verifyAdminPasscode(passcode));
  ipcMain.handle('license:lockForTest', (_e, passcode: string) => db.lockLicenseForTest(passcode));
  ipcMain.handle('license:activate', (_e, code: string) => db.activateLicenseCode(code));
  ipcMain.handle('admin:getUserPermissions', (_e, userId: number) => db.adminGetUserPermissions(userId));
  ipcMain.handle(
    'admin:saveUserPermissions',
    (_e, userId: number, perms: Record<string, boolean>, allowedModules?: string[]) =>
      db.adminSaveUserPermissions(userId, perms, allowedModules)
  );

  const buildTopologyResponse = () => {
    const topo = db.getInstallTopology();
    const exp = getCachedExposure();
    const manual = isTrustedManualUrl(topo.funnel_url) ? topo.funnel_url.trim() : '';
    const resolvedUrl =
      exp?.mobileUrl || manual || (exp?.fallbackUrl ?? '') || `http://${topo.master_ip || '127.0.0.1'}:${syncServer.getPort()}`;
    const resolvedTsIp = exp?.tailscaleIp || topo.tailscale_ip?.trim() || '';
    return {
      ...topo,
      tailscale_ip: resolvedTsIp,
      funnel_url: resolvedUrl,
      lan_url: `http://${topo.master_ip || '127.0.0.1'}:${syncServer.getPort()}`,
      tailscale: exp,
      serverRunning: syncServer.isRunning(),
      serverPort: syncServer.getPort(),
      pairingUri: buildQuickPairingUri(resolvedUrl, topo.sync_passkey),
    };
  };

  ipcMain.handle('sync:getTopology', () => buildTopologyResponse());
  ipcMain.handle('sync:refreshTailscale', async () => {
    const exp = await ensureTailscaleExposure(syncServer.getPort(), true);
    if (exp.mobileUrl) {
      db.updateInstallTopology({ tailscale_ip: exp.tailscaleIp, funnel_url: exp.mobileUrl });
    }
    return buildTopologyResponse();
  });
  ipcMain.handle('sync:probeUrl', (_e, url: string) => probeAurexUrl(url));
  ipcMain.handle('sync:updateTopology', (_e, patch) => {
    db.updateInstallTopology(patch);
    return buildTopologyResponse();
  });
  ipcMain.handle('sync:getDevices', () => db.getSyncDevices());
  ipcMain.handle('sync:registerDevice', (_e, dev) => db.registerSyncDevice(dev));
  ipcMain.handle('sync:deleteDevice', (_e, id: string) => db.deleteSyncDevice(id));
  ipcMain.handle('sync:writeEncryptedSnapshot', async (_e, customDir?: string) => {
    if (customDir) {
      return syncServer.writeEncryptedSnapshotToDisk(customDir);
    }
    const topo = db.getInstallTopology();
    if (topo.onedrive_local_dir) {
      return syncServer.writeEncryptedSnapshotToDisk(topo.onedrive_local_dir);
    }
    const res = await dialog.showOpenDialog({
      title: 'اختر مجلد OneDrive لحفظ اللقطة المشفرة (aurex_latest_snapshot.axenc)',
      properties: ['openDirectory'],
    });
    if (res.canceled || !res.filePaths[0]) return { ok: false, error: 'تم الإلغاء' };
    db.updateInstallTopology({ onedrive_local_dir: res.filePaths[0] });
    return syncServer.writeEncryptedSnapshotToDisk(res.filePaths[0]);
  });

  // RLS Data
  ipcMain.handle('db:getWallets', () => db.getWallets());
  ipcMain.handle('db:addWallet', (_e, w) => db.addWallet(w));
  ipcMain.handle('db:transferWallet', (_e, fromId: number, toId: number, amount: number, note?: string) =>
    db.transferWallet(fromId, toId, amount, note)
  );
  ipcMain.handle('db:updateWalletBalance', (_e, id: number, amount: number, mode: 'set' | 'add') =>
    db.updateWalletBalance(id, amount, mode)
  );
  ipcMain.handle('db:deleteWallet', (_e, id: number) => db.deleteWallet(id));

  ipcMain.handle('db:getObligations', () => db.getObligations());
  ipcMain.handle('db:addObligation', (_e, o) => db.addObligation(o));
  ipcMain.handle('db:markObligationPaid', (_e, id: number) => db.markObligationPaid(id));
  ipcMain.handle('db:deleteObligation', (_e, id: number) => db.deleteObligation(id));

  ipcMain.handle('db:getTransactions', () => db.getTransactions());
  ipcMain.handle('db:addTransaction', (_e, tx) => db.addTransaction(tx));
  ipcMain.handle('db:deleteTransaction', (_e, id: number) => db.deleteTransaction(id));

  ipcMain.handle('db:getBudgets', (_e, month?: string) => db.getBudgets(month));
  ipcMain.handle('db:upsertBudget', (_e, b) => db.upsertBudget(b));
  ipcMain.handle('db:deleteBudget', (_e, id: number) => db.deleteBudget(id));

  ipcMain.handle('db:getGoals', () => db.getGoals());
  ipcMain.handle('db:addGoal', (_e, g) => db.addGoal(g));
  ipcMain.handle('db:contributeGoal', (_e, id: number, amount: number, contributorName?: string) =>
    db.contributeGoal(id, amount, contributorName)
  );
  ipcMain.handle('db:deleteGoal', (_e, id: number) => db.deleteGoal(id));

  ipcMain.handle('db:getInvestments', () => db.getInvestments());
  ipcMain.handle('db:addInvestment', (_e, inv) => db.addInvestment(inv));
  ipcMain.handle('db:updateInvestmentPrice', (_e, id: number, price: number) => db.updateInvestmentPrice(id, price));
  ipcMain.handle('db:deleteInvestment', (_e, id: number) => db.deleteInvestment(id));

  ipcMain.handle('db:getChatMessages', () => db.getChatMessages());
  ipcMain.handle('db:addChatMessage', (_e, role: 'user' | 'assistant', content: string) =>
    db.addChatMessage(role, content)
  );
  ipcMain.handle('db:clearChat', () => db.clearChat());

  ipcMain.handle('db:getSettings', () => db.getSettings());
  ipcMain.handle('db:updateSettings', (_e, patch) => db.updateSettings(patch));
  ipcMain.handle('db:resetAllData', () => db.resetAllData());
  ipcMain.handle('salary:depositNow', () => db.depositSalaryNow());
  ipcMain.handle('salary:runCheck', () => {
    const sal = db.processSalaryAutoDeposits();
    const ccCount = db.processCreditCardInstallmentsOnPayday();
    const billsCount = db.processRecurringBillsAutoDeduct();
    return { ...sal, ccCount, billsCount };
  });

  // Gameyat, Personal Debts, Credit Cards & Recurring Bills
  ipcMain.handle('db:getGameyat', () => db.getGameyat());
  ipcMain.handle('db:addGameya', (_e, g) => db.addGameya(g));
  ipcMain.handle('db:payGameyaMonth', (_e, id: number) => db.payGameyaMonth(id));
  ipcMain.handle('db:receiveGameyaPayout', (_e, id: number, wid?: number) => db.receiveGameyaPayout(id, wid));
  ipcMain.handle('db:deleteGameya', (_e, id: number) => db.deleteGameya(id));

  ipcMain.handle('db:getPersonalDebts', () => db.getPersonalDebts());
  ipcMain.handle('db:addPersonalDebt', (_e, d) => db.addPersonalDebt(d));
  ipcMain.handle('db:settlePersonalDebt', (_e, id: number, amount: number, wid?: number | null) =>
    db.settlePersonalDebt(id, amount, wid)
  );
  ipcMain.handle('db:deletePersonalDebt', (_e, id: number) => db.deletePersonalDebt(id));

  ipcMain.handle('db:getCreditCards', () => db.getCreditCards());
  ipcMain.handle('db:addCreditCard', (_e, c) => db.addCreditCard(c));
  ipcMain.handle('db:chargeCreditCard', (_e, id: number, amount: number, desc: string) =>
    db.chargeCreditCard(id, amount, desc)
  );
  ipcMain.handle('db:payCreditCard', (_e, id: number, amount: number, wid?: number | null) =>
    db.payCreditCard(id, amount, wid)
  );
  ipcMain.handle('db:deleteCreditCard', (_e, id: number) => db.deleteCreditCard(id));
  ipcMain.handle('db:getCardInstallments', () => db.getCardInstallments());
  ipcMain.handle('db:addCardInstallment', (_e, inst) => db.addCardInstallment(inst));
  ipcMain.handle('db:payCardInstallmentNow', (_e, id: number) => db.payCardInstallmentNow(id));
  ipcMain.handle('db:deleteCardInstallment', (_e, id: number) => db.deleteCardInstallment(id));

  ipcMain.handle('db:getRecurringBills', () => db.getRecurringBills());
  ipcMain.handle('db:addRecurringBill', (_e, b) => db.addRecurringBill(b));
  ipcMain.handle('db:toggleRecurringBill', (_e, id: number, isActive: boolean) =>
    db.toggleRecurringBill(id, isActive)
  );
  ipcMain.handle('db:payRecurringBillNow', (_e, id: number) => db.payRecurringBillNow(id));
  ipcMain.handle('db:deleteRecurringBill', (_e, id: number) => db.deleteRecurringBill(id));

  ipcMain.handle('app:getDbPath', () => db.getDbPath());
  ipcMain.handle('app:selectFolder', async (_e, title?: string) => {
    const res = await dialog.showOpenDialog({
      title: title || 'اختر مجلد',
      properties: ['openDirectory'],
    });
    return res.canceled ? null : res.filePaths[0] || null;
  });

  // VitaCore-style Dual Backup (Local + OneDrive + 7-Day Rolling Retention + Encrypted .axenc)
  ipcMain.handle(
    'backup:performDual',
    async (
      _e,
      opts: { localDir: string; oneDriveDir: string; retentionDays?: number }
    ) => {
      const retention = Math.max(1, opts.retentionDays || 7);
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const fileName = `aurex_backup_${stamp}.db`;
      const results: { localPath?: string; oneDrivePath?: string; snapshotPath?: string } = {};

      const pruneOld = (dir: string) => {
        try {
          const files = fs
            .readdirSync(dir)
            .filter((f) => f.startsWith('aurex_backup_') && f.endsWith('.db'))
            .map((f) => ({ f, mtime: fs.statSync(path.join(dir, f)).mtimeMs }))
            .sort((a, b) => b.mtime - a.mtime);
          for (const old of files.slice(retention)) {
            fs.unlinkSync(path.join(dir, old.f));
          }
        } catch {
          // ignore
        }
      };

      if (opts.localDir?.trim()) {
        fs.mkdirSync(opts.localDir, { recursive: true });
        const dest = path.join(opts.localDir, fileName);
        fs.copyFileSync(db.getDbPath(), dest);
        pruneOld(opts.localDir);
        results.localPath = dest;
      }

      if (opts.oneDriveDir?.trim()) {
        fs.mkdirSync(opts.oneDriveDir, { recursive: true });
        const dest = path.join(opts.oneDriveDir, fileName);
        fs.copyFileSync(db.getDbPath(), dest);
        pruneOld(opts.oneDriveDir);
        results.oneDrivePath = dest;
        const snap = syncServer.writeEncryptedSnapshotToDisk(opts.oneDriveDir);
        if (snap.ok) results.snapshotPath = snap.filePath;
      }

      return { ok: true, fileName, ...results };
    }
  );

  ipcMain.handle('backup:restoreDb', async () => {
    const res = await dialog.showOpenDialog({
      title: 'اختر ملف نسخة احتياطية لاستعادتها (.db)',
      filters: [{ name: 'Aurex SQLite Backup', extensions: ['db', 'sqlite'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return { ok: false, error: 'تم الإلغاء' };
    fs.copyFileSync(res.filePaths[0], db.getDbPath());
    await db.init();
    return { ok: true, path: res.filePaths[0] };
  });

  // Real A4 Vector PDF Generation + Copy File to Windows Clipboard + Open WhatsApp
  ipcMain.handle(
    'report:exportDailyPdfToWhatsApp',
    async (_e, params: { html: string; fileName: string; phone?: string; openWhatsApp?: boolean }) => {
      try {
        const printWin = new BrowserWindow({
          show: false,
          width: 900,
          height: 1200,
          webPreferences: { sandbox: true },
        });
        await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(params.html)}`);
        const pdfBuffer = await printWin.webContents.printToPDF({
          pageSize: 'A4',
          printBackground: true,
          margins: { top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 },
        });
        printWin.destroy();

        const downloadsDir = app.getPath('downloads');
        const safeName = (params.fileName || 'Aurex-Daily-Closing.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');
        const outPath = path.join(downloadsDir, safeName);
        fs.writeFileSync(outPath, pdfBuffer);

        // Copy the ACTUAL .pdf file to Windows Clipboard so Ctrl+V in WhatsApp pastes the PDF file directly!
        await new Promise<void>((resolve) => {
          execFile(
            'powershell.exe',
            ['-NoProfile', '-Command', `Set-Clipboard -Path '${outPath.replace(/'/g, "''")}'`],
            { timeout: 5000 },
            () => resolve()
          );
        });

        if (params.openWhatsApp) {
          const waPhone = String(params.phone || '').replace(/\D/g, '');
          const waUrl = waPhone ? `https://wa.me/${waPhone}` : 'https://web.whatsapp.com';
          await shell.openExternal(waUrl);
        } else {
          shell.showItemInFolder(outPath);
        }

        return { ok: true, filePath: outPath };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'تعذر إنشاء ملف PDF' };
      }
    }
  );

  // Node.js Main-Process Egyptian Sagha + Global Spot Gold Fetcher (ZERO CORS!)
  ipcMain.handle('market:fetchGoldSpot', async (_e, apiKey: string) => {
    const out: {
      xauUsd?: number;
      egpPerGram24?: number;
      sagha?: {
        gold24Sell: number;
        gold24Buy: number;
        gold21Sell: number;
        gold21Buy: number;
        gold18Sell: number;
        gold18Buy: number;
        xauUsd?: number;
      };
      provider?: string;
    } = {};

    // 1) Primary: Live Egyptian Sagha (iSagha) exact local Buy & Sell prices!
    try {
      const rSagha = await fetch('https://market.isagha.com/prices', {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
      });
      if (rSagha.ok) {
        const html = await rSagha.text();
        const parts = html.split('prices-strip__name');
        const map: Record<string, { buy: number; sell: number }> = {};
        for (let i = 1; i < parts.length; i++) {
          const p = parts[i].slice(0, 1800);
          const nm = p.match(/^[^>]*>([^<]+)</);
          const buyM = p.match(/price--buy[\s\S]{0,450}price-figure[^>]*>([0-9.,]+)</);
          const sellM = p.match(/price--sell[\s\S]{0,450}price-figure[^>]*>([0-9.,]+)</);
          if (nm && (buyM || sellM)) {
            map[nm[1].trim()] = {
              buy: buyM ? parseFloat(buyM[1].replace(/,/g, '')) : 0,
              sell: sellM ? parseFloat(sellM[1].replace(/,/g, '')) : 0,
            };
          }
        }
        const k21 = map['عيار 21'];
        const k18 = map['عيار 18'];
        const oz = map['أوقية الذهب'];
        if (k21 && k21.sell > 1000) {
          const gold21Sell = Math.round(k21.sell);
          const gold21Buy = Math.round(k21.buy || k21.sell * 0.99);
          const gold24Sell = Math.round((k21.sell * 24) / 21);
          const gold24Buy = Math.round((gold21Buy * 24) / 21);
          const gold18Sell = Math.round(k18?.sell || (k21.sell * 18) / 21);
          const gold18Buy = Math.round(k18?.buy || (gold21Buy * 18) / 21);
          out.sagha = {
            gold24Sell,
            gold24Buy,
            gold21Sell,
            gold21Buy,
            gold18Sell,
            gold18Buy,
            xauUsd: oz?.sell || oz?.buy || undefined,
          };
          if (oz?.sell || oz?.buy) out.xauUsd = oz.sell || oz.buy;
          out.egpPerGram24 = gold24Sell;
          out.provider = 'الصاغة المصرية (iSagha)';
        }
      }
    } catch {
      // fallback to global spot below
    }

    // 2) Global Spot USD/oz via goldprice.dev if not already fetched
    if (!out.xauUsd) {
      try {
        const r1 = await fetch('https://api.goldprice.dev/v1/spot/XAU-USD-SPOT', {
          headers: { 'X-API-Key': apiKey },
        });
        if (r1.ok) {
          const j1 = (await r1.json()) as { price?: string | number };
          const p1 = parseFloat(String(j1?.price ?? '0'));
          if (!isNaN(p1) && p1 > 500) {
            out.xauUsd = p1;
            if (!out.provider) out.provider = 'goldprice.dev';
          }
        }
      } catch {
        // fallback below
      }
    }

    if (!out.xauUsd) {
      try {
        const r2 = await fetch('https://api.gold-api.com/price/XAU');
        if (r2.ok) {
          const j2 = (await r2.json()) as { price?: number };
          if (j2?.price && j2.price > 500) {
            out.xauUsd = Number(j2.price);
            if (!out.provider) out.provider = 'gold-api.com';
          }
        }
      } catch {
        // ignore
      }
    }

    return out;
  });

  ipcMain.handle('app:getVersionInfo', () => ({
    version: app.getVersion() || '2.7.0',
    platform: process.platform,
    arch: process.arch,
  }));
  ipcMain.handle('app:exportDb', async () => {
    const res = await dialog.showSaveDialog({
      title: 'حفظ نسخة احتياطية من قاعدة بيانات Aurex',
      defaultPath: `aurex-backup-${new Date().toISOString().slice(0, 10)}.db`,
      filters: [{ name: 'SQLite Database', extensions: ['db', 'sqlite'] }],
    });
    if (res.canceled || !res.filePath) return { exported: false };
    fs.copyFileSync(db.getDbPath(), res.filePath);
    return { exported: true, path: res.filePath };
  });

  ipcMain.handle('app:exportPdf', async () => {
    if (!mainWindow) return { exported: false };
    const res = await dialog.showSaveDialog({
      title: 'حفظ التقرير المالي Aurex كملف PDF',
      defaultPath: `aurex-report-${new Date().toISOString().slice(0, 10)}.pdf`,
      filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
    });
    if (res.canceled || !res.filePath) return { exported: false };
    const pdfBuffer = await mainWindow.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      landscape: false,
    });
    fs.writeFileSync(res.filePath, pdfBuffer);
    return { exported: true, path: res.filePath };
  });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (mainWindow === null) {
    createWindow();
  }
});
