import React, { useEffect, useState } from 'react';
import {
  Lock,
  Mail,
  User,
  ShieldCheck,
  ArrowLeft,
  ShieldAlert,
  MessageCircle,
  Fingerprint,
  Eye,
  EyeOff,
  Wifi,
  Copy,
  QrCode,
  RefreshCw,
  CheckCircle2,
} from 'lucide-react';
import QRCode from 'qrcode';
import { AuthUser, SyncTopology } from '../types';
import {
  dataService,
  bootstrapPairingFromUrl,
  parsePairingPayload,
  resolveMobileServerUrl,
} from '../lib/dataService';
import { buildWhatsAppProUrl } from '../lib/license';
import { hasEnrolledBiometric, verifyBiometric } from '../lib/biometricAuth';

interface AuthScreenProps {
  onLoginSuccess: (user: AuthUser) => Promise<void>;
  onRegister: (
    name: string,
    email: string,
    password: string
  ) => Promise<{ ok: boolean; user?: AuthUser; error?: string }>;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onLoginSuccess, onRegister }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [bioReady, setBioReady] = useState(() => Boolean(hasEnrolledBiometric()));

  // Login-screen Tailscale Linking Panel (PC QR/Link + Mobile Passkey Sync!)
  const [showLinkPanel, setShowLinkPanel] = useState(false);
  const [pcTopo, setPcTopo] = useState<SyncTopology | null>(null);
  const [qrUrl, setQrUrl] = useState('');
  const [linkPasskey, setLinkPasskey] = useState(() => localStorage.getItem('aurex_mobile_sync_key') || '');
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkStatus, setLinkStatus] = useState('');
  const isElectron = dataService.isElectron();

  // VitaCore-style Super Admin 2FA Passcode Modal
  const [pendingAdminUser, setPendingAdminUser] = useState<AuthUser | null>(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [passcodeError, setPasscodeError] = useState('');

  // Anti-Piracy Activation Gate (when is_activated === 0)
  const [isActivated, setIsActivated] = useState(true);
  const [hardwareId, setHardwareId] = useState('');
  const [activationInput, setActivationInput] = useState('');
  const [activationError, setActivationError] = useState('');

  useEffect(() => {
    bootstrapPairingFromUrl();
    setBioReady(Boolean(hasEnrolledBiometric()));
    dataService.getLicenseSettings().then((lic) => {
      if (lic) {
        setIsActivated(Boolean(lic.is_activated));
        setHardwareId(lic.hardware_id || '');
      }
    });
    if (isElectron) {
      dataService.getSyncTopology().then((t) => {
        setPcTopo(t);
        const base = (t.funnel_url || 'https://abdelazizhelmy.tail245dbf.ts.net:8443').replace(/\/$/, '');
        const pair = `${base}/?server=${encodeURIComponent(base)}&key=${encodeURIComponent(t.sync_passkey || '171994')}`;
        QRCode.toDataURL(pair, { width: 180, margin: 2 }).then(setQrUrl).catch(() => undefined);
      });
    }
  }, [isElectron]);

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setActivationError('');
    const res = await dataService.activateLicenseCode(activationInput);
    if (res.ok) {
      setIsActivated(true);
      setActivationInput('');
    } else {
      setActivationError(res.error || 'كود التفعيل غير صحيح.');
    }
  };

  const completeLoginFlow = async (em: string, pw: string) => {
    setError('');
    setBusy(true);
    try {
      const res = await dataService.login(em, pw);
      if (!res.ok || !res.user) {
        setError(res.error || 'حدث خطأ أثناء المصادقة.');
        return;
      }
      // If Super Admin -> trigger VitaCore 2FA Passcode Modal!
      if (res.user.role === 'super_admin' || (res.user.role as string) === 'admin') {
        setPendingAdminUser(res.user);
        setPasscodeInput('');
        setPasscodeError('');
      } else {
        await onLoginSuccess(res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ غير متوقع أثناء تسجيل الدخول.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerify2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingAdminUser) return;
    setPasscodeError('');
    const valid = await dataService.verifyAdminPasscode(passcodeInput);
    if (!valid) {
      setPasscodeError('رمز الدخول الثانوي (Passcode) غير صحيح!');
      return;
    }
    const u = pendingAdminUser;
    setPendingAdminUser(null);
    await onLoginSuccess(u);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'login') {
      await completeLoginFlow(email, password);
    } else {
      setError('');
      setBusy(true);
      try {
        const res = await onRegister(name, email, password);
        if (!res.ok) setError(res.error || 'حدث خطأ أثناء إنشاء الحساب.');
      } finally {
        setBusy(false);
      }
    }
  };

  // Full-Screen Anti-Piracy Activation Lock Screen (same as VitaCore lock test!)
  if (!isActivated) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-slate-950">
        <div className="w-full max-w-md bg-slate-900 border border-amber-500/40 rounded-3xl p-8 shadow-2xl space-y-5 text-center">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-8 h-8 text-amber-400" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-white">تفعيل ترخيص Aurex</h1>
            <p className="text-xs text-slate-400 mt-1">
              النظام مقفول حالياً لحماية الترخيص. أدخل كود التفعيل المعتمد لفتح النظام.
            </p>
          </div>
          {hardwareId && (
            <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-amber-300">
              Hardware ID: {hardwareId}
            </div>
          )}
          <form onSubmit={handleActivate} className="space-y-3 text-right">
            <input
              type="password"
              required
              autoComplete="off"
              value={activationInput}
              onChange={(e) => setActivationInput(e.target.value)}
              placeholder="أدخل كود التفعيل (مُخفى للأمان)..."
              dir="ltr"
              className="w-full bg-slate-950 border border-slate-700 focus:border-amber-500 rounded-xl px-4 py-3 text-sm text-white font-mono text-center tracking-widest outline-none"
            />
            {activationError && (
              <p className="text-xs font-bold text-rose-400 text-center">{activationError}</p>
            )}
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm transition"
            >
              تفعيل وفتح النظام
            </button>
          </form>
          <a
            href={buildWhatsAppProUrl('طلب تفعيل Aurex', hardwareId)}
            target="_blank"
            rel="noreferrer"
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs flex items-center justify-center gap-2 transition"
          >
            <MessageCircle className="w-4 h-4" />
            <span>طلب كود التفعيل عبر واتساب (01016047775)</span>
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-slate-950 relative">
      {/* VitaCore-Style Super Admin 2FA Passcode Modal */}
      {pendingAdminUser && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-amber-500/35 rounded-3xl p-7 shadow-2xl text-center space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center mx-auto">
              <ShieldCheck className="w-7 h-7 text-amber-400" />
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-white">التحقق الثنائي للسوبر أدمن</h2>
              <p className="text-xs text-slate-400 mt-1">
                أدخل رمز الدخول الثانوي (Passcode) لتأكيد هويتك والدخول لحسابك
              </p>
              <p className="text-xs font-bold text-amber-300 mt-1.5">{pendingAdminUser.name}</p>
            </div>
            <form onSubmit={handleVerify2FA} className="space-y-4">
              <input
                type="password"
                autoFocus
                required
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder="••••••••"
                dir="ltr"
                className="w-full bg-slate-950 border border-amber-500/50 focus:border-amber-400 rounded-2xl px-4 py-3.5 text-center text-lg tracking-widest text-white outline-none"
              />
              {passcodeError && (
                <p className="text-xs font-bold text-rose-400">{passcodeError}</p>
              )}
              <div className="flex gap-2.5">
                <button
                  type="submit"
                  className="flex-1 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm transition"
                >
                  تأكيد الدخول
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await dataService.logout();
                    setPendingAdminUser(null);
                  }}
                  className="px-5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-sm transition"
                >
                  إلغاء
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                محمي برمز الدخول الثانوي (Passcode) الخاص بمدير النظام
              </p>
            </form>
          </div>
        </div>
      )}

      <div className="w-full max-w-md bg-slate-900/90 backdrop-blur-xl border border-slate-800 rounded-3xl p-8 shadow-2xl shadow-amber-500/5 space-y-6">
        <div className="text-center space-y-3">
          <img
            src="./aurex-logo.png"
            alt="Aurex"
            className="w-20 h-20 rounded-3xl mx-auto shadow-xl shadow-amber-500/20 border border-amber-500/30"
          />
          <div>
            <h1 className="text-3xl font-extrabold text-white tracking-tight">Aurex</h1>
            <p className="text-xs text-amber-400 font-bold mt-1">
              المساعد المالي الذكي وإدارة الثروة • محمي بـ RBAC + RLS
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-950 border border-slate-800">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`py-2.5 rounded-xl text-xs font-extrabold transition ${
              mode === 'login' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            تسجيل الدخول
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setEmail('');
              setPassword('');
              setError('');
            }}
            className={`py-2.5 rounded-xl text-xs font-extrabold transition ${
              mode === 'register' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            إنشاء حساب جديد
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">الاسم الكامل</label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="مثال: أحمد محمد"
                  className="w-full bg-slate-950 border border-slate-700 focus:border-amber-500 rounded-xl pr-10 pl-4 py-3 text-sm text-white outline-none"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs text-slate-400 mb-1.5">اسم المستخدم أو البريد الإلكتروني</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="أدخل اسم المستخدم..."
                className="w-full bg-slate-950 border border-slate-700 focus:border-amber-500 rounded-xl pr-10 pl-4 py-3 text-sm text-white outline-none"
                dir="ltr"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1.5">كلمة المرور</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-slate-950 border border-slate-700 focus:border-amber-500 rounded-xl pr-10 pl-10 py-3 text-sm text-white outline-none"
                dir="ltr"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                tabIndex={-1}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-300 font-bold">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-3 rounded-xl bg-gradient-to-l from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition shadow-lg shadow-amber-500/20"
          >
            <span>{mode === 'login' ? 'دخول إلى Aurex' : 'إنشاء حساب معزول (RLS)'}</span>
            <ArrowLeft className="w-4 h-4" />
          </button>
        </form>

        <div className="pt-4 border-t border-slate-800 space-y-2.5">
          {/* Direct Tailscale Link / Sync Button right on Login Screen! */}
          <button
            type="button"
            onClick={() => {
              setShowLinkPanel((v) => !v);
              setLinkStatus('');
            }}
            className="w-full py-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-emerald-500/40 text-xs font-extrabold text-emerald-300 flex items-center justify-center gap-2 transition"
          >
            <Wifi className="w-4 h-4 text-emerald-400" />
            <span>
              {isElectron
                ? 'ربط الموبايل (لينك Tailscale + كود QR السريع)'
                : 'ربط ومزامنة مع الكمبيوتر عبر Tailscale'}
            </span>
          </button>

          {showLinkPanel && (
            <div className="p-3.5 rounded-2xl bg-slate-950 border border-emerald-500/30 space-y-3">
              {isElectron ? (
                <>
                  <p className="text-[11px] text-slate-300 font-bold text-center">
                    انسخ اللينك أو صوّر الـ QR من الموبايل ليربط تلقائياً بدون تعارض مع برامجك الأخرى:
                  </p>
                  {qrUrl && (
                    <img
                      src={qrUrl}
                      alt="QR Link"
                      className="w-32 h-32 mx-auto rounded-xl bg-white p-1.5 shadow"
                    />
                  )}
                  <div className="flex items-center gap-1.5 p-2 rounded-xl bg-slate-900 border border-slate-800">
                    <code className="flex-1 text-[11px] text-emerald-300 font-mono break-all" dir="ltr">
                      {pcTopo?.funnel_url || 'https://abdelazizhelmy.tail245dbf.ts.net:8443'}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(
                          pcTopo?.funnel_url || 'https://abdelazizhelmy.tail245dbf.ts.net:8443'
                        );
                        setLinkStatus('تم نسخ رابط الموبايل! ✓');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-[11px] font-extrabold flex items-center gap-1 shrink-0"
                    >
                      <Copy className="w-3 h-3" />
                      <span>نسخ</span>
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={linkBusy}
                      onClick={async () => {
                        setLinkBusy(true);
                        setLinkStatus('');
                        try {
                          const url = pcTopo?.funnel_url || 'https://abdelazizhelmy.tail245dbf.ts.net:8443';
                          const r = await dataService.probeUrl(url);
                          setLinkStatus(
                            r.ok
                              ? `الرابط شغّال ويفتح Aurex (${r.ms || 0}ms) ✓`
                              : `تنبيه: ${r.error || 'اضغط إعادة تفعيل التيل سكيل'}`
                          );
                        } finally {
                          setLinkBusy(false);
                        }
                      }}
                      className="flex-1 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-amber-300 flex items-center justify-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>اختبار الرابط</span>
                    </button>
                    <button
                      type="button"
                      disabled={linkBusy}
                      onClick={async () => {
                        setLinkBusy(true);
                        setLinkStatus('');
                        try {
                          const updated = await dataService.refreshTailscale();
                          setPcTopo(updated);
                          const base = (updated.funnel_url || '').replace(/\/$/, '');
                          if (base) {
                            const pair = `${base}/?server=${encodeURIComponent(base)}&key=${encodeURIComponent(updated.sync_passkey || '171994')}`;
                            QRCode.toDataURL(pair, { width: 180, margin: 2 }).then(setQrUrl).catch(() => undefined);
                          }
                          setLinkStatus(
                            updated.tailscale?.mobileUrl
                              ? `تم تفعيل منفذ Tailscale: ${updated.tailscale.mobileUrl} ✓`
                              : updated.tailscale?.error || 'تأكد من تشغيل Tailscale'
                          );
                        } finally {
                          setLinkBusy(false);
                        }
                      }}
                      className="flex-1 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-[11px] font-bold text-emerald-300 flex items-center justify-center gap-1"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${linkBusy ? 'animate-spin' : ''}`} />
                      <span>تفعيل المنفذ</span>
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-[11px] text-slate-300 font-bold">
                    أدخل باسورد الربط (Passkey) أو الصق كود الربط السريع لمزامنة الحسابات والبيانات قبل الدخول:
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={linkPasskey}
                      onChange={(e) => {
                        const v = e.target.value;
                        const parsed = parsePairingPayload(v);
                        if (parsed) {
                          localStorage.setItem('aurex_mobile_server_url', parsed.server);
                          if (parsed.key) setLinkPasskey(parsed.key);
                          setLinkStatus(`تم ضبط عنوان الكمبيوتر (${parsed.server}) تلقائياً!`);
                        } else {
                          setLinkPasskey(v);
                        }
                      }}
                      placeholder="باسورد الربط (Tailscale Passkey)..."
                      dir="ltr"
                      className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
                    />
                    <button
                      type="button"
                      disabled={linkBusy}
                      onClick={async () => {
                        setLinkBusy(true);
                        setLinkStatus('');
                        try {
                          const res = await dataService.mobileSyncWithTailscale(
                            linkPasskey,
                            resolveMobileServerUrl()
                          );
                          setLinkStatus(res.message);
                        } finally {
                          setLinkBusy(false);
                        }
                      }}
                      className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold shrink-0"
                    >
                      {linkBusy ? 'جاري...' : 'ربط الآن'}
                    </button>
                  </div>
                </>
              )}
              {linkStatus && <p className="text-[11px] font-bold text-emerald-400 text-center">{linkStatus}</p>}
            </div>
          )}

          {mode === 'login' && bioReady && (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setError('');
                setBusy(true);
                try {
                  const res = await verifyBiometric();
                  if (!res.ok || !res.user) {
                    setError(res.error || 'تعذر الدخول بالبصمة.');
                    return;
                  }
                  if (res.user.role === 'super_admin' || (res.user.role as string) === 'admin') {
                    setPendingAdminUser(res.user);
                    setPasscodeInput('');
                    setPasscodeError('');
                  } else {
                    await onLoginSuccess(res.user);
                  }
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-xs font-extrabold text-emerald-300 flex items-center justify-center gap-2 transition"
            >
              <Fingerprint className="w-4 h-4" />
              <span>الدخول السريع بالبصمة / التعرف على الوجه</span>
            </button>
          )}

          <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Salted SHA-256 (256x) + 2FA Passcode + Financial RLS</span>
          </div>
        </div>
      </div>
    </div>
  );
};
