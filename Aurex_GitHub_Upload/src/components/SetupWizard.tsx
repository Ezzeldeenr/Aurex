import React, { useState } from 'react';
import {
  Server,
  Laptop,
  KeyRound,
  ShieldCheck,
  Lock,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  HardDrive,
  Sparkles,
} from 'lucide-react';
import { LicenseSettings, SyncTopology } from '../types';
import { generateAurexLicenseKey, validateAurexLicenseKey } from '../lib/license';
import { dataService } from '../lib/dataService';

interface SetupWizardProps {
  license: LicenseSettings;
  topology: SyncTopology;
  onComplete: () => Promise<void>;
  onCancel?: () => void;
}

export const SetupWizard: React.FC<SetupWizardProps> = ({
  license,
  topology,
  onComplete,
  onCancel,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1: Role
  const [installRole, setInstallRole] = useState<'main_server' | 'client'>(
    topology.install_role || 'main_server'
  );
  const [masterIp, setMasterIp] = useState(topology.master_ip || '');
  const [funnelUrl, setFunnelUrl] = useState(topology.funnel_url || '');

  // Step 2: Activation Code & Expiry
  const [activationCode, setActivationCode] = useState('');
  const [expiryDate, setExpiryDate] = useState(license.license_expiry_date || '2027-12-31');
  const [isPerpetual, setIsPerpetual] = useState(Boolean(license.is_perpetual));
  const [codeError, setCodeError] = useState('');

  // Step 3: Passkey & OneDrive
  const [passkey, setPasskey] = useState(topology.sync_passkey || 'AUREX-SYNC-2026');
  const [oneDriveDir, setOneDriveDir] = useState(topology.onedrive_local_dir || '');
  const [cloudUrl, setCloudUrl] = useState(topology.cloud_snapshot_url || '');
  const [saving, setSaving] = useState(false);

  const handleNextFromStep2 = () => {
    setCodeError('');
    if (activationCode.trim() && !validateAurexLicenseKey(activationCode)) {
      setCodeError('صيغة كود التفعيل غير صحيحة. يرجى إدخال كود التفعيل المعتمد.');
      return;
    }
    setStep(3);
  };

  const handleFinish = async () => {
    if (!passkey.trim() || passkey.trim().length < 6) {
      setCodeError('الباس كي يجب أن يكون 6 أحرف على الأقل لحماية تشفير AES-256-GCM.');
      return;
    }
    setSaving(true);
    try {
      await dataService.updateLicenseSettings({
        activation_code: activationCode.trim() || undefined,
        license_expiry_date: expiryDate,
        is_perpetual: isPerpetual ? 1 : 0,
      });
      await dataService.updateSyncTopology({
        install_role: installRole,
        master_ip: masterIp.trim() || topology.master_ip,
        funnel_url: funnelUrl.trim(),
        sync_passkey: passkey.trim(),
        onedrive_local_dir: oneDriveDir.trim(),
        cloud_snapshot_url: cloudUrl.trim(),
      });
      if (oneDriveDir.trim()) {
        await dataService.writeEncryptedSnapshot(oneDriveDir.trim());
      }
      await onComplete();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-slate-900 border border-amber-500/30 rounded-3xl p-7 shadow-2xl space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <img src="./aurex-logo.png" alt="Aurex" className="w-12 h-12 rounded-2xl border border-amber-500/30" />
            <div>
              <h2 className="text-xl font-extrabold text-white">معالج التسطيب والتفعيل والباس كي — Aurex</h2>
              <p className="text-xs text-amber-400 font-semibold">
                نفس مسار أمان VITACORE (Master/Client + Activation Code + AES-256 Passkey)
              </p>
            </div>
          </div>
          {onCancel && (
            <button
              onClick={onCancel}
              className="text-xs text-slate-400 hover:text-white px-3 py-1.5 rounded-lg bg-slate-800"
            >
              إغلاق
            </button>
          )}
        </div>

        {/* Step Indicator */}
        <div className="grid grid-cols-3 gap-2">
          {[
            { n: 1, title: '1. دور الجهاز (Topology)' },
            { n: 2, title: '2. Activation Code' },
            { n: 3, title: '3. Passkey + OneDrive' },
          ].map((s) => (
            <div
              key={s.n}
              className={`p-2.5 rounded-xl text-center text-xs font-extrabold border ${
                step === s.n
                  ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                  : step > s.n
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-slate-950 border-slate-800 text-slate-500'
              }`}
            >
              {s.title}
            </div>
          ))}
        </div>

        {/* STEP 1 */}
        {step === 1 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setInstallRole('main_server')}
                className={`text-right p-4 rounded-2xl border transition ${
                  installRole === 'main_server'
                    ? 'bg-amber-500/10 border-amber-500 text-white'
                    : 'bg-slate-950 border-slate-800 text-slate-300'
                }`}
              >
                <Server className="w-6 h-6 text-amber-400 mb-2" />
                <p className="font-extrabold text-sm">سيرفر رئيسي (Main Server / Master)</p>
                <p className="text-xs text-slate-400 mt-1">
                  يستضيف قاعدة البيانات وسيرفر المزامنة اللحظية (LAN / Tailscale + SSE).
                </p>
              </button>

              <button
                type="button"
                onClick={() => setInstallRole('client')}
                className={`text-right p-4 rounded-2xl border transition ${
                  installRole === 'client'
                    ? 'bg-amber-500/10 border-amber-500 text-white'
                    : 'bg-slate-950 border-slate-800 text-slate-300'
                }`}
              >
                <Laptop className="w-6 h-6 text-emerald-400 mb-2" />
                <p className="font-extrabold text-sm">جهاز فرعي (Client Workstation)</p>
                <p className="text-xs text-slate-400 mt-1">
                  يتصل بالسيرفر الرئيسي عبر الشبكة أو Tailscale Funnel للمزامنة.
                </p>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">IP السيرفر الرئيسي</label>
                <input
                  type="text"
                  value={masterIp}
                  onChange={(e) => setMasterIp(e.target.value)}
                  placeholder="192.168.1.10"
                  dir="ltr"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white font-mono outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">رابط Tailscale Funnel (اختياري)</label>
                <input
                  type="text"
                  value={funnelUrl}
                  onChange={(e) => setFunnelUrl(e.target.value)}
                  placeholder="https://my-pc.tailnet.ts.net"
                  dir="ltr"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white font-mono outline-none"
                />
              </div>
            </div>
          </div>
        )}

        {/* STEP 2 */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between text-xs">
              <span className="text-slate-400 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                بصمة الجهاز المرتبطة بالترخيص (Hardware Fingerprint):
              </span>
              <span className="font-mono font-bold text-amber-300">{license.hardware_id}</span>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">كود التفعيل (Activation Code)</label>
              <div className="flex gap-2">
                <input
                  type="password"
                  autoComplete="off"
                  value={activationCode}
                  onChange={(e) => {
                    setActivationCode(e.target.value);
                    setCodeError('');
                  }}
                  placeholder="••••••••••••"
                  dir="ltr"
                  className="flex-1 bg-slate-950 border border-slate-700 focus:border-amber-500 rounded-xl px-4 py-3 text-sm text-white font-mono tracking-widest outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">تاريخ انتهاء الترخيص</label>
                <input
                  type="date"
                  disabled={isPerpetual}
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none disabled:opacity-40"
                />
              </div>
              <label className="flex items-center gap-2 text-xs font-bold text-slate-200 cursor-pointer pt-4">
                <input
                  type="checkbox"
                  checked={isPerpetual}
                  onChange={(e) => setIsPerpetual(e.target.checked)}
                  className="accent-amber-500 w-4 h-4"
                />
                <span>ترخيص دائم مدى الحياة (Perpetual)</span>
              </label>
            </div>

            {codeError && <p className="text-xs font-bold text-rose-400">{codeError}</p>}
          </div>
        )}

        {/* STEP 3 */}
        {step === 3 && (
          <div className="space-y-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-amber-400" />
                <span>الباس كي الرئيسي (Passkey / Sync Key — للتشفير AES-256-GCM وربط الموبايل)</span>
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={passkey}
                  onChange={(e) => setPasskey(e.target.value)}
                  dir="ltr"
                  className="flex-1 bg-slate-950 border border-slate-700 focus:border-amber-500 rounded-xl px-4 py-3 text-sm text-amber-300 font-mono outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    setPasskey(
                      `AX-PK-${Math.random().toString(36).slice(2, 6).toUpperCase()}-${Math.random()
                        .toString(36)
                        .slice(2, 6)
                        .toUpperCase()}`
                    )
                  }
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-300 text-xs font-bold shrink-0"
                >
                  توليد باس كي قوي
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1.5 flex items-center gap-1">
                  <HardDrive className="w-3.5 h-3.5 text-emerald-400" />
                  <span>مجلد OneDrive المحلي (لتصدير .axenc)</span>
                </label>
                <input
                  type="text"
                  value={oneDriveDir}
                  onChange={(e) => setOneDriveDir(e.target.value)}
                  placeholder="C:\Users\...\OneDrive"
                  dir="ltr"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white font-mono outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">رابط مشاركة OneDrive (اختياري)</label>
                <input
                  type="text"
                  value={cloudUrl}
                  onChange={(e) => setCloudUrl(e.target.value)}
                  placeholder="https://1drv.ms/..."
                  dir="ltr"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white font-mono outline-none"
                />
              </div>
            </div>
            {codeError && <p className="text-xs font-bold text-rose-400">{codeError}</p>}
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex items-center justify-between pt-4 border-t border-slate-800">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((step - 1) as 1 | 2)}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5"
            >
              <ArrowRight className="w-4 h-4" />
              <span>السابق</span>
            </button>
          ) : (
            <span className="text-xs text-slate-500 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-amber-400" />
              تشفير AES-256-GCM + PBKDF2-100K
            </span>
          )}

          {step === 1 && (
            <button
              type="button"
              onClick={() => setStep(2)}
              className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs flex items-center gap-1.5"
            >
              <span>التالي: Activation Code</span>
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          {step === 2 && (
            <button
              type="button"
              onClick={handleNextFromStep2}
              className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs flex items-center gap-1.5"
            >
              <span>التالي: الباس كي (Passkey)</span>
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          {step === 3 && (
            <button
              type="button"
              disabled={saving}
              onClick={handleFinish}
              className="px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{saving ? 'جاري التفعيل والتشفير...' : 'إنهاء التفعيل وحفظ الباس كي'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
