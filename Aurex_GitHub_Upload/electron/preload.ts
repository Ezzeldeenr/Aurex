import { contextBridge, ipcRenderer } from 'electron';

const aurexAPI = {
  isElectron: true,
  // Auth
  getCurrentUser: () => ipcRenderer.invoke('auth:getCurrentUser'),
  login: (email: string, password: string) => ipcRenderer.invoke('auth:login', email, password),
  register: (name: string, email: string, password: string, phone?: string, username?: string) =>
    ipcRenderer.invoke('auth:register', name, email, password, phone || '', username || ''),
  logout: () => ipcRenderer.invoke('auth:logout'),

  // Admin RBAC + Licensing + Sync Topology
  adminListUsers: () => ipcRenderer.invoke('admin:listUsers'),
  adminCreateUser: (data: unknown) => ipcRenderer.invoke('admin:createUser', data),
  adminUpdateUser: (id: number, patch: unknown) => ipcRenderer.invoke('admin:updateUser', id, patch),
  adminDeleteUser: (id: number) => ipcRenderer.invoke('admin:deleteUser', id),
  adminGetAuditLogs: () => ipcRenderer.invoke('admin:getAuditLogs'),

  getLicenseSettings: () => ipcRenderer.invoke('license:get'),
  updateLicenseSettings: (patch: unknown) => ipcRenderer.invoke('license:update', patch),
  verifyAdminPasscode: (passcode: string) => ipcRenderer.invoke('license:verifyPasscode', passcode),
  lockLicenseForTest: (passcode: string) => ipcRenderer.invoke('license:lockForTest', passcode),
  activateLicenseCode: (code: string) => ipcRenderer.invoke('license:activate', code),
  adminGetUserPermissions: (userId: number) => ipcRenderer.invoke('admin:getUserPermissions', userId),
  adminSaveUserPermissions: (userId: number, perms: Record<string, boolean>, allowedModules?: string[]) =>
    ipcRenderer.invoke('admin:saveUserPermissions', userId, perms, allowedModules),

  getSyncTopology: () => ipcRenderer.invoke('sync:getTopology'),
  updateSyncTopology: (patch: unknown) => ipcRenderer.invoke('sync:updateTopology', patch),
  getSyncDevices: () => ipcRenderer.invoke('sync:getDevices'),
  registerSyncDevice: (dev: unknown) => ipcRenderer.invoke('sync:registerDevice', dev),
  deleteSyncDevice: (id: string) => ipcRenderer.invoke('sync:deleteDevice', id),
  writeEncryptedSnapshot: (customDir?: string) => ipcRenderer.invoke('sync:writeEncryptedSnapshot', customDir),
  refreshTailscale: () => ipcRenderer.invoke('sync:refreshTailscale'),
  probeUrl: (url: string) => ipcRenderer.invoke('sync:probeUrl', url),
  depositSalaryNow: () => ipcRenderer.invoke('salary:depositNow'),
  runSalaryCheck: () => ipcRenderer.invoke('salary:runCheck'),
  getGameyat: () => ipcRenderer.invoke('db:getGameyat'),
  addGameya: (g: unknown) => ipcRenderer.invoke('db:addGameya', g),
  payGameyaMonth: (id: number) => ipcRenderer.invoke('db:payGameyaMonth', id),
  receiveGameyaPayout: (id: number, wid?: number) => ipcRenderer.invoke('db:receiveGameyaPayout', id, wid),
  deleteGameya: (id: number) => ipcRenderer.invoke('db:deleteGameya', id),
  getPersonalDebts: () => ipcRenderer.invoke('db:getPersonalDebts'),
  addPersonalDebt: (d: unknown) => ipcRenderer.invoke('db:addPersonalDebt', d),
  settlePersonalDebt: (id: number, amount: number, wid?: number | null) =>
    ipcRenderer.invoke('db:settlePersonalDebt', id, amount, wid),
  deletePersonalDebt: (id: number) => ipcRenderer.invoke('db:deletePersonalDebt', id),
  getCreditCards: () => ipcRenderer.invoke('db:getCreditCards'),
  addCreditCard: (c: unknown) => ipcRenderer.invoke('db:addCreditCard', c),
  chargeCreditCard: (id: number, amount: number, desc: string) =>
    ipcRenderer.invoke('db:chargeCreditCard', id, amount, desc),
  payCreditCard: (id: number, amount: number, wid?: number | null) =>
    ipcRenderer.invoke('db:payCreditCard', id, amount, wid),
  deleteCreditCard: (id: number) => ipcRenderer.invoke('db:deleteCreditCard', id),
  getCardInstallments: () => ipcRenderer.invoke('db:getCardInstallments'),
  addCardInstallment: (inst: unknown) => ipcRenderer.invoke('db:addCardInstallment', inst),
  payCardInstallmentNow: (id: number) => ipcRenderer.invoke('db:payCardInstallmentNow', id),
  deleteCardInstallment: (id: number) => ipcRenderer.invoke('db:deleteCardInstallment', id),
  getRecurringBills: () => ipcRenderer.invoke('db:getRecurringBills'),
  addRecurringBill: (b: unknown) => ipcRenderer.invoke('db:addRecurringBill', b),
  toggleRecurringBill: (id: number, isActive: boolean) =>
    ipcRenderer.invoke('db:toggleRecurringBill', id, isActive),
  payRecurringBillNow: (id: number) => ipcRenderer.invoke('db:payRecurringBillNow', id),
  deleteRecurringBill: (id: number) => ipcRenderer.invoke('db:deleteRecurringBill', id),
  onDataChanged: (cb: (payload: unknown) => void) => {
    const listener = (_e: unknown, payload: unknown) => cb(payload);
    ipcRenderer.on('aurex:dataChanged', listener);
    return () => ipcRenderer.removeListener('aurex:dataChanged', listener);
  },

  // RLS Data
  getWallets: () => ipcRenderer.invoke('db:getWallets'),
  addWallet: (w: unknown) => ipcRenderer.invoke('db:addWallet', w),
  transferWallet: (fromId: number, toId: number, amount: number, note?: string) =>
    ipcRenderer.invoke('db:transferWallet', fromId, toId, amount, note),
  updateWalletBalance: (id: number, amount: number, mode: 'set' | 'add') =>
    ipcRenderer.invoke('db:updateWalletBalance', id, amount, mode),
  deleteWallet: (id: number) => ipcRenderer.invoke('db:deleteWallet', id),

  getObligations: () => ipcRenderer.invoke('db:getObligations'),
  addObligation: (o: unknown) => ipcRenderer.invoke('db:addObligation', o),
  markObligationPaid: (id: number) => ipcRenderer.invoke('db:markObligationPaid', id),
  deleteObligation: (id: number) => ipcRenderer.invoke('db:deleteObligation', id),

  getTransactions: () => ipcRenderer.invoke('db:getTransactions'),
  addTransaction: (tx: unknown) => ipcRenderer.invoke('db:addTransaction', tx),
  deleteTransaction: (id: number) => ipcRenderer.invoke('db:deleteTransaction', id),

  getBudgets: (month?: string) => ipcRenderer.invoke('db:getBudgets', month),
  upsertBudget: (b: unknown) => ipcRenderer.invoke('db:upsertBudget', b),
  deleteBudget: (id: number) => ipcRenderer.invoke('db:deleteBudget', id),

  getGoals: () => ipcRenderer.invoke('db:getGoals'),
  addGoal: (g: unknown) => ipcRenderer.invoke('db:addGoal', g),
  contributeGoal: (id: number, amount: number, contributorName?: string) =>
    ipcRenderer.invoke('db:contributeGoal', id, amount, contributorName),
  deleteGoal: (id: number) => ipcRenderer.invoke('db:deleteGoal', id),

  getInvestments: () => ipcRenderer.invoke('db:getInvestments'),
  addInvestment: (inv: unknown) => ipcRenderer.invoke('db:addInvestment', inv),
  updateInvestmentPrice: (id: number, price: number) => ipcRenderer.invoke('db:updateInvestmentPrice', id, price),
  deleteInvestment: (id: number) => ipcRenderer.invoke('db:deleteInvestment', id),

  getChatMessages: () => ipcRenderer.invoke('db:getChatMessages'),
  addChatMessage: (role: 'user' | 'assistant', content: string) => ipcRenderer.invoke('db:addChatMessage', role, content),
  clearChat: () => ipcRenderer.invoke('db:clearChat'),

  getSettings: () => ipcRenderer.invoke('db:getSettings'),
  updateSettings: (patch: unknown) => ipcRenderer.invoke('db:updateSettings', patch),
  resetAllData: () => ipcRenderer.invoke('db:resetAllData'),

  getDbPath: () => ipcRenderer.invoke('app:getDbPath'),
  selectFolder: (title?: string) => ipcRenderer.invoke('app:selectFolder', title),
  performDualBackup: (opts: { localDir: string; oneDriveDir: string; retentionDays?: number }) =>
    ipcRenderer.invoke('backup:performDual', opts),
  restoreBackupDb: () => ipcRenderer.invoke('backup:restoreDb'),
  getVersionInfo: () => ipcRenderer.invoke('app:getVersionInfo'),
  checkGithubUpdate: (repoUrl?: string) => ipcRenderer.invoke('githubUpdate:check', repoUrl),
  downloadGithubUpdate: (params: { downloadUrl: string; assetName?: string; expectedSize?: number }) =>
    ipcRenderer.invoke('githubUpdate:download', params),
  applyGithubUpdate: (params?: { filePath?: string; silent?: boolean }) =>
    ipcRenderer.invoke('githubUpdate:apply', params),
  setInstallOnClose: (shouldInstall: boolean) => ipcRenderer.invoke('githubUpdate:setInstallOnClose', shouldInstall),
  onUpdateDownloadProgress: (cb: (p: { percent: number; downloaded: number; total: number }) => void) => {
    const listener = (_e: unknown, p: { percent: number; downloaded: number; total: number }) => cb(p);
    ipcRenderer.on('githubUpdate:progress', listener);
    return () => ipcRenderer.removeListener('githubUpdate:progress', listener);
  },
  exportDb: () => ipcRenderer.invoke('app:exportDb'),
  exportPdf: () => ipcRenderer.invoke('app:exportPdf'),
  exportDailyPdfToWhatsApp: (params: { html: string; fileName: string; phone?: string; openWhatsApp?: boolean }) =>
    ipcRenderer.invoke('report:exportDailyPdfToWhatsApp', params),
  fetchGoldSpot: (apiKey: string) => ipcRenderer.invoke('market:fetchGoldSpot', apiKey),
};

contextBridge.exposeInMainWorld('mizanAPI', aurexAPI);
contextBridge.exposeInMainWorld('aurexAPI', aurexAPI);
