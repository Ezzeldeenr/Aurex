import React, { useEffect, useState } from 'react';
import {
  Database,
  HardDrive,
  Cloud,
  RefreshCw,
  RotateCcw,
  FolderOpen,
  CheckCircle2,
  Download,
  Smartphone,
  ShieldCheck,
  Rocket,
  GitBranch,
} from 'lucide-react';
import { dataService } from '../lib/dataService';

const DEFAULT_GH_REPO = 'https://github.com/Ezzeldeenr/Aurex.git';

interface DatabaseBackupViewProps {
  onRestored: () => Promise<void>;
}

export const DatabaseBackupView: React.FC<DatabaseBackupViewProps> = ({ onRestored }) => {
  const [localDir, setLocalDir] = useState(
    () => localStorage.getItem('aurex_backup_local_dir') || 'C:\\Aurex_Backups'
  );
  const [oneDriveDir, setOneDriveDir] = useState(
    () => localStorage.getItem('aurex_backup_onedrive_dir') || 'C:\\Users\\user\\OneDrive\\Aurex_Backups'
  );
  const [retentionDays, setRetentionDays] = useState(7);
  const [autoDaily, setAutoDaily] = useState(true);
  const [dbPath, setDbPath] = useState('');
  const [versionInfo, setVersionInfo] = useState({ version: '2.7.0', platform: 'win32', arch: 'x64' });

  // GitHub Auto-Update State (bound to https://github.com/Ezzeldeenr/Aurex.git)
  const [githubRepoUrl, setGithubRepoUrl] = useState(
    () => localStorage.getItem('aurex_github_repo_url') || DEFAULT_GH_REPO
  );
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [downloadingUpdate, setDownloadingUpdate] = useState(false);
  const [downloadPercent, setDownloadPercent] = useState(0);
  const [installOnClose, setInstallOnClose] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<{
    hasUpdate: boolean;
    latestVersion: string;
    releaseName?: string;
    releaseNotes?: string;
    downloadUrl?: string;
    assetName?: string;
    assetSize?: number;
    downloadedPath?: string;
  } | null>(null);

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [updateMsg, setUpdateMsg] = useState('');

  useEffect(() => {
    dataService.getDbPath().then(setDbPath);
    dataService.getVersionInfo().then(setVersionInfo);
    const unsub = window.mizanAPI?.onUpdateDownloadProgress?.((p) => {
      setDownloadPercent(p.percent);
    });
    return () => {
      if (unsub) unsub();
    };
  }, []);

  const handleSavePaths = () => {
    localStorage.setItem('aurex_backup_local_dir', localDir);
    localStorage.setItem('aurex_backup_onedrive_dir', oneDriveDir);
    setStatusMsg('تم حفظ مسارات النسخ الاحتياطي المزدوج (محلي + OneDrive) بنجاح ✓');
  };

  const handleDualBackup = async () => {
    setBusy(true);
    setStatusMsg('');
    try {
      handleSavePaths();
      const res = await dataService.performDualBackup({
        localDir,
        oneDriveDir,
        retentionDays,
      });
      if (res.ok) {
        setStatusMsg(
          `تم تنفيذ النسخ الاحتياطي المزدوج بنجاح (${res.fileName}) + تحديث لقطة OneDrive المشفرة AES-256-GCM ✓`
        );
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'حدث خطأ أثناء النسخ الاحتياطي.');
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async () => {
    if (!window.confirm('هل أنت متأكد من استعادة نسخة احتياطية؟ سيتم استبدال قاعدة البيانات الحالية بالملف المختار.')) {
      return;
    }
    const res = await dataService.restoreBackupDb();
    if (res.ok) {
      setStatusMsg(`تم استعادة قاعدة البيانات بنجاح من: ${res.path}`);
      await onRestored();
    } else if (res.error) {
      setStatusMsg(res.error);
    }
  };

  const handleCheckGithubUpdate = async () => {
    setCheckingUpdate(true);
    setUpdateMsg('جاري فحص أحدث الإصدارات المنشورة على GitHub Releases...');
    setUpdateInfo(null);
    localStorage.setItem('aurex_github_repo_url', githubRepoUrl.trim() || DEFAULT_GH_REPO);
    try {
      const res = await dataService.checkGithubUpdate(githubRepoUrl.trim() || DEFAULT_GH_REPO, versionInfo.version);
      if (res.hasUpdate) {
        setUpdateInfo({
          hasUpdate: true,
          latestVersion: res.latestVersion,
          releaseName: res.releaseName,
          releaseNotes: res.releaseNotes,
          downloadUrl: res.downloadUrl,
          assetName: res.assetName,
          assetSize: res.assetSize,
        });
        setUpdateMsg(`تم العثور على تحديث جديد v${res.latestVersion} على مستودع GitHub!`);
      } else {
        setUpdateMsg(res.message || `أنت تستخدم أحدث إصدار حالياً من Aurex (v${versionInfo.version}) ✓`);
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleDownloadAndPrepare = async () => {
    if (!updateInfo?.downloadUrl) return;
    if (!dataService.isElectron() || !window.mizanAPI?.downloadGithubUpdate) {
      window.open(updateInfo.downloadUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    setDownloadingUpdate(true);
    setDownloadPercent(0);
    setUpdateMsg('جاري تنزيل التحديث في الخلفية دون إيقاف شغلك...');
    try {
      const res = await window.mizanAPI.downloadGithubUpdate({
        downloadUrl: updateInfo.downloadUrl,
        assetName: updateInfo.assetName,
        expectedSize: updateInfo.assetSize,
      });
      if (res.success && res.filePath) {
        setDownloadPercent(100);
        setUpdateInfo({ ...updateInfo, downloadedPath: res.filePath });
        setUpdateMsg('اكتمل تنزيل التحديث بنجاح! اضغط "تثبيت التحديث الآن" للترقية مع حفظ كامل بياناتك ✓');
      } else {
        setUpdateMsg(res.error || 'تعذر تنزيل ملف التحديث.');
      }
    } finally {
      setDownloadingUpdate(false);
    }
  };

  const handleApplyUpdateNow = async () => {
    if (window.mizanAPI?.applyGithubUpdate) {
      await window.mizanAPI.applyGithubUpdate({
        filePath: updateInfo?.downloadedPath,
        silent: true,
      });
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-2xl font-extrabold text-white flex items-center gap-2">
          <Database className="w-6 h-6 text-amber-400" />
          <span>النسخ الاحتياطي المزدوج والتحديث التلقائي من GitHub</span>
        </h2>
        <p className="text-sm text-slate-400">
          نسخ احتياطي مزدوج (القرص المحلي + OneDrive المشفر AES-256-GCM) مع تدوير 7 أيام + تحديث مباشر من مستودع GitHub الرسمي
        </p>
      </div>

      {/* GitHub Releases Auto-Update Center (VITACORE Architecture) */}
      <div className="bg-slate-900 border border-amber-500/30 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-white flex items-center gap-2">
              <GitBranch className="w-5 h-5 text-amber-400" />
              <span>مركز التحديث التلقائي المرتبط بـ GitHub Releases</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              الإصدار المثبت حالياً: <strong className="text-amber-300 font-mono">v{versionInfo.version}</strong> ({versionInfo.platform}) • التحديث يحافظ على قاعدة بيانات SQLite بالكامل
            </p>
          </div>
          <button
            type="button"
            disabled={checkingUpdate}
            onClick={handleCheckGithubUpdate}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs flex items-center gap-2 transition"
          >
            <RefreshCw className={`w-4 h-4 ${checkingUpdate ? 'animate-spin' : ''}`} />
            <span>{checkingUpdate ? 'جاري الفحص...' : 'فحص GitHub الآن'}</span>
          </button>
        </div>

        <div>
          <label className="block text-xs text-slate-400 mb-1.5">رابط مستودع التحديثات الرسمي (GitHub Repository)</label>
          <input
            type="text"
            value={githubRepoUrl}
            onChange={(e) => setGithubRepoUrl(e.target.value)}
            dir="ltr"
            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-emerald-300 font-mono outline-none"
          />
        </div>

        {downloadingUpdate && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-amber-300 font-bold">
              <span>جاري تنزيل التحديث في الخلفية...</span>
              <span>{downloadPercent}%</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-slate-950 overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all"
                style={{ width: `${downloadPercent}%` }}
              />
            </div>
          </div>
        )}

        {updateMsg && (
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-3 text-xs">
            <p className="text-emerald-300 font-bold">{updateMsg}</p>
            {updateInfo?.releaseNotes && (
              <p className="text-slate-400 whitespace-pre-line">{updateInfo.releaseNotes}</p>
            )}

            {updateInfo?.hasUpdate && (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                {!updateInfo.downloadedPath ? (
                  <button
                    type="button"
                    disabled={downloadingUpdate}
                    onClick={handleDownloadAndPrepare}
                    className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold flex items-center gap-1.5"
                  >
                    <Download className="w-4 h-4" />
                    <span>
                      {dataService.isElectron() ? 'تنزيل التحديث في الخلفية' : 'تحميل APK الجديد من GitHub'}
                    </span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleApplyUpdateNow}
                      className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold flex items-center gap-1.5"
                    >
                      <Rocket className="w-4 h-4" />
                      <span>تثبيت التحديث الآن وإعادة التشغيل</span>
                    </button>
                    <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={installOnClose}
                        onChange={async (e) => {
                          setInstallOnClose(e.target.checked);
                          await window.mizanAPI?.setInstallOnClose?.(e.target.checked);
                        }}
                        className="w-4 h-4 accent-amber-500 rounded"
                      />
                      <span>تثبيت التحديث تلقائياً عند إغلاق البرنامج</span>
                    </label>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        <div className="p-3.5 rounded-xl bg-blue-500/10 border border-blue-500/25 text-xs text-blue-200 flex items-start gap-2.5">
          <Smartphone className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
          <div>
            <strong>تحديث تلقائي للويندوز والأندرويد:</strong> يفحص كلاً من الويندوز والأندرويد أحدث إصدار على{' '}
            <code className="font-mono text-amber-300">github.com/Ezzeldeenr/Aurex/releases</code> تلقائياً، كما يتوفر تحديث الأندرويد محلياً من جهاز الكمبيوتر عبر <code className="font-mono text-amber-300">/api/mobile/apk-version</code>.
          </div>
        </div>
      </div>

      {/* Dual Backup Card */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-extrabold text-white flex items-center gap-2">
            <HardDrive className="w-5 h-5 text-emerald-400" />
            <span>النسخ الاحتياطي المزدوج (محلي + OneDrive)</span>
          </h3>
          <span className="text-[11px] font-mono text-slate-400 bg-slate-950 px-3 py-1 rounded-lg border border-slate-800">
            DB: {dbPath}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">مجلد النسخ المحلي (Local Backup Dir)</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={localDir}
                onChange={(e) => setLocalDir(e.target.value)}
                dir="ltr"
                className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white font-mono outline-none"
              />
              {dataService.isElectron() && (
                <button
                  type="button"
                  onClick={async () => {
                    const p = await dataService.selectFolder('اختر مجلد النسخ المحلي');
                    if (p) setLocalDir(p);
                  }}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200"
                >
                  <FolderOpen className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1.5 flex items-center gap-1.5">
              <Cloud className="w-3.5 h-3.5 text-blue-400" />
              <span>مجلد OneDrive (نسخة .db + لقطة .axenc المشفرة)</span>
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={oneDriveDir}
                onChange={(e) => setOneDriveDir(e.target.value)}
                dir="ltr"
                className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white font-mono outline-none"
              />
              {dataService.isElectron() && (
                <button
                  type="button"
                  onClick={async () => {
                    const p = await dataService.selectFolder('اختر مجلد OneDrive');
                    if (p) setOneDriveDir(p);
                  }}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200"
                >
                  <FolderOpen className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6">
          <label className="flex items-center gap-2 text-xs font-bold text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={autoDaily}
              onChange={(e) => setAutoDaily(e.target.checked)}
              className="accent-emerald-500 w-4 h-4"
            />
            <span>تفعيل التدوير التلقائي (الاحتفاظ بآخر {retentionDays} نسخ فقط)</span>
          </label>
          <select
            value={retentionDays}
            onChange={(e) => setRetentionDays(Number(e.target.value))}
            className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white outline-none"
          >
            <option value={3}>آخر 3 أيام</option>
            <option value={7}>آخر 7 أيام (موصى به)</option>
            <option value={14}>آخر 14 يوماً</option>
            <option value={30}>آخر 30 يوماً</option>
          </select>
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={handleDualBackup}
            className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs flex items-center gap-2 transition"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{busy ? 'جاري النسخ الاحتياطي...' : 'تنفيذ نسخ احتياطي مزدوج الآن'}</span>
          </button>

          <button
            type="button"
            onClick={handleRestore}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 font-bold text-xs flex items-center gap-2 transition"
          >
            <RotateCcw className="w-4 h-4" />
            <span>استعادة نسخة احتياطية (.db)</span>
          </button>
        </div>

        {statusMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}
      </div>
    </div>
  );
};
