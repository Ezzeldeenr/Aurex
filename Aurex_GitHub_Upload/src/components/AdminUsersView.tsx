import React, { useEffect, useState } from 'react';
import {
  Shield,
  UserPlus,
  Users,
  Activity,
  Cloud,
  CheckCircle2,
  Ban,
  Crown,
  Unlock,
  KeyRound,
  Wifi,
  Smartphone,
  Copy,
  HardDrive,
  Trash2,
  Pencil,
  X,
  QrCode,
  RefreshCw,
} from 'lucide-react';
import QRCode from 'qrcode';
import {
  AuditLog,
  AuthUser,
  LicenseSettings,
  SyncDevice,
  SyncTopology,
  UserRole,
  UserSettings,
} from '../types';
import { dataService } from '../lib/dataService';
import { buildWhatsAppProUrl, generateAurexLicenseKey } from '../lib/license';
import { testSupabaseCloudLink } from '../lib/cloudSync';
import { SetupWizard } from './SetupWizard';

interface AdminUsersViewProps {
  currentUser: AuthUser;
  settings: UserSettings;
  initialSection?: 'users' | 'license' | 'sync' | 'audit';
  onUpdateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  onSystemLocked?: () => Promise<void>;
}

type AdminSection = 'users' | 'permissions' | 'license' | 'sync' | 'audit';

const PERMISSION_GROUPS: Array<{
  title: string;
  color: string;
  items: Array<{ key: string; label: string; sensitive?: boolean }>;
}> = [
  {
    title: 'المالية والمحافظ والخزينة',
    color: 'from-blue-600/30 to-slate-900',
    items: [
      { key: 'finance.view_dashboard', label: 'عرض بيانات الإدارة المالية' },
      { key: 'finance.disburse', label: 'إنشاء سندات القبض والصرف' },
      { key: 'finance.transfer_wallets', label: 'تنفيذ التحويلات المالية بين المحافظ' },
      { key: 'finance.view_secret_balances', label: 'الاطلاع على أرصدة المحافظ السرية', sensitive: true },
    ],
  },
  {
    title: 'المعاملات والفواتير والأقساط',
    color: 'from-emerald-600/30 to-slate-900',
    items: [
      { key: 'tx.create', label: 'تسجيل معاملات وفواتير جديدة' },
      { key: 'tx.delete', label: 'تعديل وحذف المعاملات المسجلة', sensitive: true },
      { key: 'ocr.scan', label: 'قراءة الفواتير بـ OCR و AI Vision' },
      { key: 'obligations.manage', label: 'إدارة الأقساط والجمعيات وسدادها' },
    ],
  },
  {
    title: 'التقارير والاستثمار والأهداف',
    color: 'from-purple-600/30 to-slate-900',
    items: [
      { key: 'reports.view', label: 'عرض التقارير التحليلية لـ 6 شهور' },
      { key: 'reports.export_pdf', label: 'تصدير التقارير إلى PDF و Excel' },
      { key: 'investments.manage', label: 'إدارة محفظة الاستثمار وتحديث الأسعار' },
      { key: 'goals.manage', label: 'إدارة الميزانيات وأهداف الادخار' },
    ],
  },
  {
    title: 'الإدارة والأمان والنظام (حساس)',
    color: 'from-rose-600/30 to-slate-900',
    items: [
      { key: 'admin.users_manage', label: 'إدارة المستخدمين ومصفوفة الصلاحيات', sensitive: true },
      { key: 'admin.audit_view', label: 'الاطلاع على سجل الرقابة والتدقيق', sensitive: true },
      { key: 'admin.license_manage', label: 'تعديل تاريخ انتهاء الترخيص وإعدادات التفعيل', sensitive: true },
      { key: 'admin.passcode_manage', label: 'إدارة الباسكود وكود التفعيل وإعادة قفل النظام', sensitive: true },
    ],
  },
];

const SYSTEM_MODULES: Array<{ id: string; label: string }> = [
  { id: 'dashboard', label: 'لوحة التحكم (Dashboard)' },
  { id: 'wallets', label: 'المحافظ والحسابات' },
  { id: 'transactions', label: 'المعاملات والمصاريف' },
  { id: 'obligations', label: 'الأقساط والجمعيات والديون' },
  { id: 'ocr', label: 'قراءة الفواتير (OCR)' },
  { id: 'chat', label: 'المساعد الذكي (AI)' },
  { id: 'budgets', label: 'الميزانية وأهداف الادخار' },
  { id: 'investments', label: 'محفظة الاستثمار' },
  { id: 'reports', label: 'التقارير وتصدير PDF' },
  { id: 'settings', label: 'الإعدادات' },
];

export const AdminUsersView: React.FC<AdminUsersViewProps> = ({
  currentUser,
  settings,
  initialSection = 'users',
  onUpdateSettings,
  onSystemLocked,
}) => {
  const [section, setSection] = useState<AdminSection>(initialSection);
  const [showWizard, setShowWizard] = useState(false);

  // VitaCore-style User Create/Edit Modal state
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AuthUser | null>(null);
  const [uName, setUName] = useState('');
  const [uUsername, setUUsername] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uAvatar, setUAvatar] = useState('');
  const [uPassword, setUPassword] = useState('');
  const [uRole, setURole] = useState<UserRole>('family_member');
  const [uPlan, setUPlan] = useState<'free' | 'pro'>('free');
  const [uApproveLedger, setUApproveLedger] = useState(false);
  const [uDisburse, setUDisburse] = useState(true);
  const [uSecretBal, setUSecretBal] = useState(true);
  const [uPostingRules, setUPostingRules] = useState(false);
  const [uMaxCeiling, setUMaxCeiling] = useState('0');
  const [uModules, setUModules] = useState<string[]>(SYSTEM_MODULES.map((m) => m.id));

  // Granular Permissions Matrix state
  const [selectedPermUserId, setSelectedPermUserId] = useState<number>(currentUser.id);
  const [userPerms, setUserPerms] = useState<Record<string, boolean>>({});
  const [permSavedMsg, setPermSavedMsg] = useState('');

  // Passcode Confirmation Modal state (same as VitaCore 01:01 & 01:11!)
  const [passcodeModal, setPasscodeModal] = useState<null | {
    title: string;
    subtitle: string;
    action: 'save_license' | 'lock_system';
  }>(null);
  const [modalPasscode, setModalPasscode] = useState('');
  const [modalPasscodeErr, setModalPasscodeErr] = useState('');
  const [newPasscode, setNewPasscode] = useState('');

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [license, setLicense] = useState<LicenseSettings | null>(null);
  const [topology, setTopology] = useState<SyncTopology | null>(null);
  const [devices, setDevices] = useState<SyncDevice[]>([]);

  // New user form
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('family_member');
  const [plan, setPlan] = useState<'free' | 'pro'>('free');
  const [maxLimit, setMaxLimit] = useState('0');
  const [msg, setMsg] = useState('');
  const [proKeyMonths, setProKeyMonths] = useState<1 | 3 | 6 | 12>(1);
  const [proKeyDeviceId, setProKeyDeviceId] = useState('');
  const [generatedProKey, setGeneratedProKey] = useState('');
  const [proKeyError, setProKeyError] = useState('');

  // License form
  const [activationCode, setActivationCode] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [isPerpetual, setIsPerpetual] = useState(false);

  // Sync / Topology form
  const [installRole, setInstallRole] = useState<'main_server' | 'client'>('main_server');
  const [tailscaleIp, setTailscaleIp] = useState('');
  const [funnelUrl, setFunnelUrl] = useState('');
  const [syncPasskey, setSyncPasskey] = useState('');
  const [cloudUrl, setCloudUrl] = useState('');
  const [oneDriveDir, setOneDriveDir] = useState('');
  const [snapshotStatus, setSnapshotStatus] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [probingLink, setProbingLink] = useState(false);
  const [probeStatus, setProbeStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [refreshingTs, setRefreshingTs] = useState(false);

  // New device form
  const [devName, setDevName] = useState('');
  const [devPlatform, setDevPlatform] = useState<'android' | 'ios_pwa' | 'windows' | 'web'>('android');

  // Supabase optional cloud link
  const [sbUrl, setSbUrl] = useState(settings.supabase_url || '');
  const [sbKey, setSbKey] = useState(settings.supabase_anon_key || '');
  const [sbStatus, setSbStatus] = useState('');

  const refreshAll = async () => {
    const [u, l, lic, topo, devs] = await Promise.all([
      dataService.adminListUsers(),
      dataService.adminGetAuditLogs(),
      dataService.getLicenseSettings(),
      dataService.getSyncTopology(),
      dataService.getSyncDevices(),
    ]);
    setUsers(u);
    setLogs(l);
    setLicense(lic);
    setExpiryDate(lic.license_expiry_date);
    setIsPerpetual(Boolean(lic.is_perpetual));

    setTopology(topo);
    setInstallRole(topo.install_role);
    setTailscaleIp(topo.tailscale_ip);
    setFunnelUrl(topo.funnel_url);
    setSyncPasskey(topo.sync_passkey);
    setCloudUrl(topo.cloud_snapshot_url);
    setOneDriveDir(topo.onedrive_local_dir);
    setDevices(devs);
  };

  useEffect(() => {
    refreshAll();
  }, []);

  useEffect(() => {
    const base = (topology?.funnel_url || 'https://abdelazizhelmy.tail245dbf.ts.net:8443').replace(/\/$/, '');
    const key = syncPasskey || topology?.sync_passkey || '171994';
    const fullPairUrl = `${base}/?server=${encodeURIComponent(base)}&key=${encodeURIComponent(key)}`;
    QRCode.toDataURL(fullPairUrl, {
      width: 220,
      margin: 2,
      color: { dark: '#020617', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [topology?.funnel_url, topology?.sync_passkey, syncPasskey]);

  useEffect(() => {
    if (selectedPermUserId) {
      dataService.adminGetUserPermissions(selectedPermUserId).then(setUserPerms);
    }
  }, [selectedPermUserId]);

  const extendExpiryByDays = (days: number) => {
    const base = expiryDate ? new Date(expiryDate) : new Date();
    const start = isNaN(base.getTime()) || base.getTime() < Date.now() ? new Date() : base;
    start.setDate(start.getDate() + days);
    setExpiryDate(start.toISOString().slice(0, 10));
    setIsPerpetual(false);
  };

  const daysRemainingOnLicense = () => {
    if (!license?.license_expiry_date) return 0;
    const diff = new Date(license.license_expiry_date).getTime() - Date.now();
    return Math.max(0, Math.ceil(diff / 86400000));
  };

  const openCreateUserModal = () => {
    setEditingUser(null);
    setUName('');
    setUUsername('');
    setUEmail('');
    setUAvatar('');
    setUPassword('');
    setURole('family_member');
    setUPlan('free');
    setUApproveLedger(false);
    setUDisburse(true);
    setUSecretBal(true);
    setUPostingRules(false);
    setUMaxCeiling('0');
    setUModules(SYSTEM_MODULES.map((m) => m.id));
    setUserModalOpen(true);
  };

  const openEditUserModal = (u: AuthUser) => {
    setEditingUser(u);
    setUName(u.name);
    setUUsername(u.username || u.email.split('@')[0]);
    setUEmail(u.email);
    setUAvatar(u.avatar_url || '');
    setUPassword('');
    setURole(u.role);
    setUPlan(u.plan);
    setUApproveLedger(Boolean(u.rls_policy?.can_approve_ledger));
    setUDisburse(u.rls_policy ? Boolean(u.rls_policy.can_disburse_treasury) : true);
    setUSecretBal(u.rls_policy ? Boolean(u.rls_policy.can_view_secret_balances) : true);
    setUPostingRules(Boolean(u.rls_policy?.can_manage_posting_rules));
    setUMaxCeiling(String(u.rls_policy?.max_disbursement_limit ?? 0));
    try {
      const parsed = u.allowed_modules ? JSON.parse(u.allowed_modules) : [];
      setUModules(Array.isArray(parsed) && parsed.length > 0 ? parsed : SYSTEM_MODULES.map((m) => m.id));
    } catch {
      setUModules(SYSTEM_MODULES.map((m) => m.id));
    }
    setUserModalOpen(true);
  };

  const handleAvatarUpload = (file: File) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 160;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const side = Math.min(img.width, img.height);
      const sx = (img.width - side) / 2;
      const sy = (img.height - side) / 2;
      ctx.drawImage(img, sx, sy, side, side, 0, 0, 160, 160);
      setUAvatar(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.src = url;
  };

  const handleSaveUserModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    try {
      const rlsPolicy = {
        can_approve_ledger: uApproveLedger ? 1 : 0,
        can_disburse_treasury: uDisburse ? 1 : 0,
        can_view_secret_balances: uSecretBal ? 1 : 0,
        can_manage_posting_rules: uPostingRules ? 1 : 0,
        max_disbursement_limit: parseFloat(uMaxCeiling) || 0,
      };
      if (editingUser) {
        const updated = await dataService.adminUpdateUser(editingUser.id, {
          name: uName,
          username: uUsername,
          email: uEmail,
          avatar_url: uAvatar,
          password: uPassword.trim() || undefined,
          role: uRole,
          plan: uPlan,
          allowed_modules: uModules,
          rls_policy: rlsPolicy,
        });
        setUsers(updated);
        setMsg(`تم تحديث بيانات وصلاحيات المستخدم "${uName}" بنجاح! ✓`);
      } else {
        const created = await dataService.adminCreateUser({
          name: uName,
          username: uUsername || undefined,
          email: uEmail || undefined,
          avatar_url: uAvatar,
          password: uPassword,
          role: uRole,
          plan: uPlan,
          max_disbursement_limit: parseFloat(uMaxCeiling) || 0,
        });
        const newest = created[created.length - 1];
        if (newest) {
          const finalUsers = await dataService.adminUpdateUser(newest.id, {
            username: uUsername || undefined,
            avatar_url: uAvatar,
            allowed_modules: uModules,
            rls_policy: rlsPolicy,
          });
          setUsers(finalUsers);
        } else {
          setUsers(created);
        }
        setMsg(`تم إنشاء حساب المستخدم "${uName}" وتطبيق سياسات Financial RLS بنجاح! ✓`);
      }
      setUserModalOpen(false);
      setLogs(await dataService.adminGetAuditLogs());
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'حدث خطأ أثناء حفظ المستخدم.');
    }
  };

  const handleDeleteUser = async (u: AuthUser) => {
    if (!window.confirm(`هل أنت متأكد من حذف حساب "${u.name}" (${u.email})؟`)) return;
    try {
      const updated = await dataService.adminDeleteUser(u.id);
      setUsers(updated);
      setMsg(`تم حذف المستخدم "${u.name}" وتسجيل العملية في سجل الأمان.`);
      setLogs(await dataService.adminGetAuditLogs());
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'تعذر حذف المستخدم.');
    }
  };

  const handleConfirmPasscodeAction = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalPasscodeErr('');
    if (!passcodeModal) return;
    try {
      if (passcodeModal.action === 'save_license') {
        const updated = await dataService.updateLicenseSettings({
          license_expiry_date: expiryDate,
          is_perpetual: isPerpetual ? 1 : 0,
          confirm_passcode: modalPasscode,
        });
        setLicense(updated);
        setPasscodeModal(null);
        setModalPasscode('');
        setMsg('تم حفظ وتثبيت تاريخ صلاحية الترخيص بعد التحقق من الباسكود! ✓');
        setLogs(await dataService.adminGetAuditLogs());
      } else if (passcodeModal.action === 'lock_system') {
        const res = await dataService.lockLicenseForTest(modalPasscode);
        if (!res.ok) {
          setModalPasscodeErr(res.error || 'الباسكود غير صحيح!');
          return;
        }
        setPasscodeModal(null);
        setModalPasscode('');
        if (onSystemLocked) await onSystemLocked();
      }
    } catch (err) {
      setModalPasscodeErr(err instanceof Error ? err.message : 'رمز الباسكود غير صحيح!');
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    try {
      const updated = await dataService.adminCreateUser({
        name,
        email,
        password,
        role,
        plan,
        max_disbursement_limit: parseFloat(maxLimit) || 0,
      });
      setUsers(updated);
      setName('');
      setEmail('');
      setPassword('');
      setMaxLimit('0');
      setMsg('تم إنشاء الحساب وتطبيق سياسة Financial RLS بنجاح!');
      setLogs(await dataService.adminGetAuditLogs());
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'تعذر إنشاء المستخدم.');
    }
  };

  const handleSaveLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    const updated = await dataService.updateLicenseSettings({
      activation_code: activationCode || undefined,
      license_expiry_date: expiryDate,
      is_perpetual: isPerpetual ? 1 : 0,
    });
    setLicense(updated);
    setActivationCode('');
    setMsg('تم تحديث إعدادات الترخيص والصلاحية بنجاح!');
    setLogs(await dataService.adminGetAuditLogs());
  };

  const handleSaveTopology = async (e: React.FormEvent) => {
    e.preventDefault();
    const updated = await dataService.updateSyncTopology({
      install_role: installRole,
      tailscale_ip: tailscaleIp,
      funnel_url: funnelUrl,
      sync_passkey: syncPasskey,
      cloud_snapshot_url: cloudUrl,
      onedrive_local_dir: oneDriveDir,
    });
    setTopology(updated);
    setMsg('تم حفظ إعدادات التوبولوجي والباس كي والربط!');
    setLogs(await dataService.adminGetAuditLogs());
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-white flex items-center gap-2">
            <Shield className="w-6 h-6 text-amber-400" />
            <span>مركز الأمان والربط والمزامنة — Aurex Security Core</span>
          </h2>
          <p className="text-sm text-slate-400">
            معمارية VitaCore الكاملة: RBAC + Financial RLS + القفل التدريجي + التراخيص + سيرفر LAN/SSE + تشفير OneDrive AES-256-GCM
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
              topology?.serverRunning
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : 'bg-slate-800 border-slate-700 text-slate-400'
            }`}
          >
            {topology?.serverRunning
              ? `سيرفر المزامنة شغال (Port ${topology.serverPort}) • Rev #${topology.sync_revision}`
              : 'سيرفر المزامنة متوقف'}
          </span>
        </div>
      </div>

      {/* Section Tabs (App License Lock removed — Pro keys managed cleanly inside Users tab!) */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'users', label: 'سجل المستخدمين واشتراكات Pro', icon: <Users className="w-4 h-4" /> },
            { id: 'permissions', label: 'مصفوفة الصلاحيات التفصيلية', icon: <Shield className="w-4 h-4" /> },
            { id: 'sync', label: 'الربط والمزامنة (Tailscale / OneDrive)', icon: <Wifi className="w-4 h-4" /> },
            { id: 'audit', label: `سجل الرقابة والتدقيق (${logs.length})`, icon: <Activity className="w-4 h-4" /> },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            onClick={() => {
              setSection(t.id);
              setMsg('');
            }}
            className={`px-4 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-2 border transition ${
              section === t.id
                ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {msg && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-bold">
          {msg}
        </div>
      )}

      {/* ==================== TAB 1: USERS & PRO SUBSCRIPTIONS ==================== */}
      {section === 'users' && (
        <div className="space-y-5">
          {/* Super-Admin-Only Device-Bound Pro Key Issuer */}
          <div className="bg-gradient-to-l from-amber-950/35 via-slate-900 to-slate-900 border border-amber-500/35 rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-amber-300 flex items-center gap-2">
                  <KeyRound className="w-4 h-4" />
                  <span>إصدار كود اشتراك Aurex Pro حصري لجهاز العميل (للأدمن فقط)</span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  أدخل كود جهاز العميل (اللي بعتهولك على واتساب زي AX-7F3K) واختر الباقة — الكود هيشتغل على جهازه فقط ولمرة واحدة!
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={proKeyDeviceId}
                onChange={(e) => {
                  setProKeyDeviceId(e.target.value.toUpperCase());
                  setProKeyError('');
                }}
                placeholder="كود جهاز العميل (مثال: AX-7F3K)"
                dir="ltr"
                className="flex-1 min-w-[200px] bg-slate-950 border border-slate-700 focus:border-amber-500 rounded-xl px-3.5 py-2 text-xs font-mono font-bold text-amber-300 outline-none"
              />
              <select
                value={proKeyMonths}
                onChange={(e) => setProKeyMonths(Number(e.target.value) as 1 | 3 | 6 | 12)}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none"
              >
                <option value={1}>شهري — 70 ج.م (30 يوماً)</option>
                <option value={3}>ربع سنوي — 200 ج.م (خصم 5%)</option>
                <option value={6}>نصف سنوي — 378 ج.م (خصم 10%)</option>
                <option value={12}>سنوي — 714 ج.م (خصم 15%)</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  try {
                    setProKeyError('');
                    const k = generateAurexLicenseKey(proKeyMonths, proKeyDeviceId);
                    setGeneratedProKey(k);
                  } catch (e) {
                    setProKeyError(e instanceof Error ? e.message : 'أدخل كود جهاز العميل أولاً');
                  }
                }}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold transition"
              >
                توليد كود حصري للجهاز
              </button>
            </div>
            {proKeyError && <p className="text-xs font-bold text-rose-400">{proKeyError}</p>}
            {generatedProKey && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-950 border border-amber-500/40">
                <div>
                  <code className="text-sm font-mono font-extrabold text-amber-300 tracking-wider" dir="ltr">
                    {generatedProKey}
                  </code>
                  <p className="text-[10px] text-emerald-400 mt-0.5">
                    مقفول حصرياً على الجهاز: {proKeyDeviceId.trim()} • يُستخدم مرة واحدة فقط ✓
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(generatedProKey);
                    setMsg('تم نسخ كود اشتراك Pro الحصري بنجاح ✓');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white"
                >
                  نسخ الكود
                </button>
              </div>
            )}
          </div>

          {/* Top Action Bar */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-extrabold text-white">
                سجلات مستخدمي النظام، الصلاحيات، وسياسات Financial RLS
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                إجمالي المستخدمين: {users.length} • مستوى الأمان: آمن بالكامل (RBAC + RLS)
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateUserModal}
              className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs flex items-center gap-2 transition shadow-lg shadow-amber-500/20"
            >
              <UserPlus className="w-4 h-4" />
              <span>+ إضافة مستخدم جديد (Add User)</span>
            </button>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right">
                <thead className="bg-slate-950/80 text-slate-400">
                  <tr>
                    <th className="py-3.5 px-4">الاسم والمستخدم</th>
                    <th className="py-3.5 px-4">الدور الوظيفي</th>
                    <th className="py-3.5 px-4">الباقة</th>
                    <th className="py-3.5 px-4">أمان RLS المالي والسقف</th>
                    <th className="py-3.5 px-4">حالة الحساب</th>
                    <th className="py-3.5 px-4 text-center">الإجراءات والتعديل</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-800/40 transition">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          {u.avatar_url ? (
                            <img
                              src={u.avatar_url}
                              alt={u.name}
                              className="w-9 h-9 rounded-full object-cover border border-amber-500/40 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-slate-800 text-amber-300 font-extrabold flex items-center justify-center shrink-0">
                              {u.name.slice(0, 1)}
                            </div>
                          )}
                          <div>
                            <p className="font-bold text-white">{u.name}</p>
                            <p className="text-[11px] text-slate-400 font-mono">
                              @{u.username || u.email.split('@')[0]}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="px-2.5 py-1 rounded-lg bg-slate-800 text-amber-300 font-bold">
                          {u.role_name_ar || u.role}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <button
                          onClick={async () =>
                            setUsers(
                              await dataService.adminUpdateUser(u.id, {
                                plan: u.plan === 'pro' ? 'free' : 'pro',
                              })
                            )
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold ${
                            u.plan === 'pro'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          <Crown className="w-3 h-3" />
                          {u.plan === 'pro' ? 'Pro' : 'Free'}
                        </button>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              u.rls_policy?.can_disburse_treasury
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-rose-500/15 text-rose-300'
                            }`}
                          >
                            {u.rls_policy?.can_disburse_treasury ? 'صرف مسموح' : 'صرف ممنوع'}
                          </span>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-500/15 text-blue-300">
                            السقف:{' '}
                            {u.rls_policy?.max_disbursement_limit
                              ? u.rls_policy.max_disbursement_limit.toLocaleString()
                              : 'مفتوح'}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        {u.is_locked ? (
                          <span className="px-2.5 py-1 rounded-full bg-rose-500/20 text-rose-300 font-bold">
                            مقفول (9 محاولات!)
                          </span>
                        ) : u.is_active ? (
                          <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 font-bold">
                            نشط
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-full bg-slate-800 text-slate-400 font-bold">
                            موقوف
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => openEditUserModal(u)}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 text-blue-300 inline-flex items-center gap-1 font-bold transition"
                            title="تعديل بيانات وصلاحيات المستخدم"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>تعديل</span>
                          </button>

                          {u.is_locked && (
                            <button
                              onClick={async () =>
                                setUsers(await dataService.adminUpdateUser(u.id, { unlock: true }))
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 inline-flex items-center gap-1 font-bold"
                            >
                              <Unlock className="w-3.5 h-3.5" />
                              <span>فك</span>
                            </button>
                          )}

                          {u.id !== currentUser.id && u.id !== 1 && (
                            <>
                              <button
                                onClick={async () =>
                                  setUsers(
                                    await dataService.adminUpdateUser(u.id, {
                                      is_active: u.is_active ? 0 : 1,
                                    })
                                  )
                                }
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                                title={u.is_active ? 'إيقاف الحساب' : 'تفعيل الحساب'}
                              >
                                {u.is_active ? (
                                  <Ban className="w-3.5 h-3.5 text-amber-400" />
                                ) : (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                                )}
                              </button>
                              <button
                                onClick={() => handleDeleteUser(u)}
                                className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 inline-flex items-center gap-1 font-bold transition"
                                title="حذف المستخدم"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>حذف</span>
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* VitaCore-Style Create/Edit User Modal */}
          {userModalOpen && (
            <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
              <form
                onSubmit={handleSaveUserModal}
                className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-slate-900 border border-amber-500/35 rounded-3xl p-6 shadow-2xl space-y-5"
              >
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <h3 className="text-base font-extrabold text-white">
                    {editingUser
                      ? `تعديل بيانات المستخدم وصلاحيات الشاشات: ${editingUser.name}`
                      : 'تسجيل مستخدم جديد وتخصيص صلاحيات الشاشات و RLS'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setUserModalOpen(false)}
                    className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Avatar Upload (same as VitaCore video!) */}
                <div className="flex items-center gap-4 p-3.5 rounded-2xl bg-slate-950 border border-slate-800">
                  {uAvatar ? (
                    <img
                      src={uAvatar}
                      alt="الصورة الشخصية"
                      className="w-14 h-14 rounded-2xl object-cover border border-amber-500/40 shrink-0"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-2xl bg-slate-800 text-amber-400 font-extrabold text-xl flex items-center justify-center shrink-0">
                      {(uName || 'A').slice(0, 1)}
                    </div>
                  )}
                  <div className="flex-1">
                    <p className="text-xs font-bold text-white mb-1.5">الصورة الشخصية للمستخدم</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="px-3.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-bold cursor-pointer transition">
                        <span>رفع صورة من جهاز الكمبيوتر</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleAvatarUpload(f);
                          }}
                        />
                      </label>
                      {uAvatar && (
                        <button
                          type="button"
                          onClick={() => setUAvatar('')}
                          className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold"
                        >
                          الصورة الافتراضية
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Basic Info (Accepts 1-char username & 1-char password!) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">الاسم الكامل للمستخدم *</label>
                    <input
                      type="text"
                      required
                      value={uName}
                      onChange={(e) => setUName(e.target.value)}
                      placeholder="مثال: محمود علي"
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">اسم الدخول (Username — يقبل رقم أو حرف واحد) *</label>
                    <input
                      type="text"
                      required
                      value={uUsername}
                      onChange={(e) => setUUsername(e.target.value)}
                      placeholder="مثال: 1 أو a أو ahmed"
                      dir="ltr"
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white font-mono outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">البريد الإلكتروني (اختياري)</label>
                    <input
                      type="text"
                      value={uEmail}
                      onChange={(e) => setUEmail(e.target.value)}
                      placeholder="اختياري..."
                      dir="ltr"
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white font-mono outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      كلمة المرور (تقبل رقم أو حرف واحد) {editingUser ? '(اتركها فارغة بدون تغيير)' : '*'}
                    </label>
                    <input
                      type="password"
                      required={!editingUser}
                      minLength={editingUser ? 0 : 1}
                      value={uPassword}
                      onChange={(e) => setUPassword(e.target.value)}
                      placeholder="مثال: 1"
                      dir="ltr"
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">الدور الوظيفي بالمنظومة</label>
                    <select
                      value={uRole}
                      onChange={(e) => setURole(e.target.value as UserRole)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
                    >
                      <option value="super_admin">المدير الأعلى (Super Admin)</option>
                      <option value="financial_manager">المدير المالي (Financial Manager)</option>
                      <option value="accountant">محاسب (Accountant)</option>
                      <option value="family_member">عضو / شريك (Family Member)</option>
                      <option value="viewer">مشاهد فقط (Viewer)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">الباقة</label>
                    <select
                      value={uPlan}
                      onChange={(e) => setUPlan(e.target.value as 'free' | 'pro')}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
                    >
                      <option value="free">مجانية (Free)</option>
                      <option value="pro">احترافية (Aurex Pro)</option>
                    </select>
                  </div>
                </div>

                {/* Financial Row-Level Security (RLS) */}
                <div className="p-4 rounded-2xl bg-slate-950 border border-emerald-500/30 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-white">
                      سياسات الأمان المالي RLS (Financial Row-Level Security)
                    </span>
                    <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
                      RLS ACTIVE
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <label className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={uApproveLedger}
                        onChange={(e) => setUApproveLedger(e.target.checked)}
                        className="accent-amber-500 w-4 h-4"
                      />
                      <span className="text-slate-200 font-semibold">اعتماد قيود اليومية ودفتر الأستاذ</span>
                    </label>
                    <label className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={uDisburse}
                        onChange={(e) => setUDisburse(e.target.checked)}
                        className="accent-amber-500 w-4 h-4"
                      />
                      <span className="text-slate-200 font-semibold">إجراء عمليات الصرف النقدي</span>
                    </label>
                    <label className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={uSecretBal}
                        onChange={(e) => setUSecretBal(e.target.checked)}
                        className="accent-amber-500 w-4 h-4"
                      />
                      <span className="text-slate-200 font-semibold">الاطلاع على الأرصدة السرية للخزينة</span>
                    </label>
                    <label className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={uPostingRules}
                        onChange={(e) => setUPostingRules(e.target.checked)}
                        className="accent-amber-500 w-4 h-4"
                      />
                      <span className="text-slate-200 font-semibold">إدارة قواعد الترحيل الآلي</span>
                    </label>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      الحد الأقصى لمبلغ الصرف النقدي المعتمد (RLS Disbursement Ceiling — 0 يعني مفتوح)
                    </label>
                    <input
                      type="number"
                      value={uMaxCeiling}
                      onChange={(e) => setUMaxCeiling(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-white outline-none"
                    />
                  </div>
                </div>

                {/* Allowed System Modules */}
                <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-white">
                      صلاحيات القوائم والشاشات المكونة (Allowed System Modules)
                    </span>
                    <div className="flex gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setUModules(SYSTEM_MODULES.map((m) => m.id))}
                        className="text-emerald-400 hover:underline font-bold"
                      >
                        تحديد الكل
                      </button>
                      <button
                        type="button"
                        onClick={() => setUModules([])}
                        className="text-rose-400 hover:underline font-bold"
                      >
                        إلغاء الكل
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                    {SYSTEM_MODULES.map((m) => (
                      <label
                        key={m.id}
                        className="flex items-center gap-2 p-2 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={uModules.includes(m.id)}
                          onChange={(e) => {
                            if (e.target.checked) setUModules([...uModules, m.id]);
                            else setUModules(uModules.filter((x) => x !== m.id));
                          }}
                          className="accent-amber-500"
                        />
                        <span className="text-slate-200 truncate">{m.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setUserModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold"
                  >
                    حفظ المستخدم والصلاحيات
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 1.5: GRANULAR PERMISSIONS MATRIX ==================== */}
      {section === 'permissions' && (
        <div className="space-y-5">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="text-xs font-bold text-slate-400">اختر المستخدم لتعديل صلاحياته:</span>
              <select
                value={selectedPermUserId}
                onChange={(e) => setSelectedPermUserId(Number(e.target.value))}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-xs font-bold text-white outline-none"
              >
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.role})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const all: Record<string, boolean> = {};
                  for (const g of PERMISSION_GROUPS) {
                    for (const it of g.items) all[it.key] = true;
                  }
                  setUserPerms(all);
                }}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-emerald-300"
              >
                منح الكل
              </button>
              <button
                type="button"
                onClick={() => setUserPerms({})}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-rose-300"
              >
                إلغاء الكل
              </button>
              <button
                type="button"
                onClick={async () => {
                  await dataService.adminSaveUserPermissions(selectedPermUserId, userPerms);
                  setPermSavedMsg('تم حفظ مصفوفة الصلاحيات بنجاح! ✓');
                  setTimeout(() => setPermSavedMsg(''), 3000);
                }}
                className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold"
              >
                حفظ الصلاحيات المفعلة
              </button>
            </div>
          </div>

          {permSavedMsg && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-bold">
              {permSavedMsg}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {PERMISSION_GROUPS.map((group) => (
              <div
                key={group.title}
                className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden"
              >
                <div className={`px-4 py-3 bg-gradient-to-l ${group.color} border-b border-slate-800`}>
                  <h3 className="text-sm font-extrabold text-white">{group.title}</h3>
                </div>
                <div className="p-4 space-y-2.5">
                  {group.items.map((item) => (
                    <label
                      key={item.key}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-950/70 border border-slate-800/80 hover:border-slate-700 cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5 text-xs font-semibold text-slate-200">
                        <input
                          type="checkbox"
                          checked={Boolean(userPerms[item.key])}
                          onChange={(e) =>
                            setUserPerms({ ...userPerms, [item.key]: e.target.checked })
                          }
                          className="accent-amber-500 w-4 h-4"
                        />
                        <span>{item.label}</span>
                      </span>
                      {item.sensitive && (
                        <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-400 border border-rose-500/30">
                          حساس
                        </span>
                      )}
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== TAB 2: LICENSING & ANTI-PIRACY ENGINE ==================== */}
      {section === 'license' && license && (
        <div className="space-y-5 max-w-4xl">
          {/* Status Banner + 3 KPI Cards (same as VitaCore 00:56!) */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-extrabold text-white">
                  إدارة التراخيص وحماية المنظومة — LICENSE & ANTI-PIRACY ENGINE
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  حالة ترخيص النظام، تاريخ انتهاء الصلاحية، وحماية الباسكود ضد التلاعب
                </p>
              </div>
              <span className="px-4 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-extrabold">
                الترخيص سارٍ ومعتمد ✓
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800">
                <p className="text-[11px] text-slate-400">كود التفعيل المعتمد (Master Key)</p>
                <p className="text-base font-extrabold font-mono text-amber-300 mt-1" dir="ltr">
                  ••••••••••••7775
                </p>
                <p className="text-[10px] text-slate-500 mt-1 font-mono">
                  Hardware ID: {license.hardware_id}
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800">
                <p className="text-[11px] text-slate-400">تاريخ انتهاء الصلاحية الحالي</p>
                <p className="text-lg font-extrabold text-white mt-1">
                  {license.is_perpetual ? 'ترخيص دائم ∞' : license.license_expiry_date}
                </p>
                <p className="text-[11px] text-emerald-400 font-bold mt-0.5">
                  {license.is_perpetual ? 'Lifetime License' : `متبقي ${daysRemainingOnLicense()} يوماً`}
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800">
                <p className="text-[11px] text-slate-400">سلطة التعديل والحماية</p>
                <p className="text-sm font-extrabold text-amber-400 mt-1">المدير الأعلى (Super Admin)</p>
                <p className="text-[10px] text-slate-500 mt-1">محمي برمز التحقق الثنائي (Passcode)</p>
              </div>
            </div>

            {/* Expiry & Quick Extend Buttons (Clean VitaCore layout — NO generator or passcode edit) */}
            <div className="p-5 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-4">
              <h4 className="text-sm font-bold text-white">تمديد وتحديد تاريخ انتهاء صلاحية تشغيل النظام</h4>
              <label className="flex items-center gap-2 text-xs font-bold text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPerpetual}
                  onChange={(e) => setIsPerpetual(e.target.checked)}
                  className="accent-amber-500 w-4 h-4"
                />
                <span>تفعيل ترخيص دائم مفتوح بدون تاريخ انتهاء صلاحية (Lifetime License)</span>
              </label>

              <div className="max-w-sm">
                <label className="block text-xs text-slate-400 mb-1.5">تاريخ انتهاء صلاحية النظام (YYYY-MM-DD)</label>
                <input
                  type="date"
                  disabled={isPerpetual}
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none disabled:opacity-40"
                />
              </div>

              {/* Quick Extend Pills (+30 / +90 / +180 / +365 / +730) */}
              <div className="space-y-1.5">
                <p className="text-[11px] text-slate-400">أزرار التمديد السريع من اليوم:</p>
                <div className="flex flex-wrap gap-2">
                  {[
                    { d: 30, label: '+ 30 يوماً (شهر)' },
                    { d: 90, label: '+ 90 يوماً (3 شهور)' },
                    { d: 180, label: '+ 180 يوماً (6 شهور)' },
                    { d: 365, label: '+ سنة كاملة (365 يوماً)' },
                    { d: 730, label: '+ سنتين (730 يوماً)' },
                  ].map((btn) => (
                    <button
                      key={btn.d}
                      type="button"
                      onClick={() => extendExpiryByDays(btn.d)}
                      className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-amber-500/15 border border-slate-700 hover:border-amber-500/40 text-xs font-bold text-slate-200 hover:text-amber-300 transition"
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setModalPasscode('');
                    setModalPasscodeErr('');
                    setPasscodeModal({
                      title: 'تأكيد تعديل الترخيص والصلاحية',
                      subtitle: 'أي تغيير في تاريخ الصلاحية أو الترخيص يتطلب إدخال الباسكود (Passcode) لمنع التلاعب الأمني.',
                      action: 'save_license',
                    });
                  }}
                  className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs transition"
                >
                  حفظ وتثبيت تاريخ صلاحية الترخيص
                </button>
                <button
                  type="button"
                  onClick={() => setShowWizard(true)}
                  className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-amber-500/30 text-amber-300 font-bold text-xs transition"
                >
                  فتح معالج التسطيب والباس كي (Setup Wizard)
                </button>
              </div>
            </div>

            {/* Anti-Piracy Lock Test + Owner Support Banner */}
            <div className="p-4 rounded-2xl bg-gradient-to-l from-slate-950 via-slate-900 to-amber-950/30 border border-amber-500/30 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-extrabold text-white">
                  جهة التطوير وإصدار التراخيص — م. عبد العزيز حلمي (Aurex / IET AXIS)
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  لطلب كود تفعيل أو الاشتراك في باقة Pro تواصل واتساب:{' '}
                  <a
                    href={buildWhatsAppProUrl(currentUser.name, license.hardware_id)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-emerald-400 font-bold underline"
                  >
                    01016047775
                  </a>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalPasscode('');
                  setModalPasscodeErr('');
                  setPasscodeModal({
                    title: 'تأكيد قفل النظام لاختبار التفعيل',
                    subtitle: 'أدخل الباسكود (Passcode) لتأكيد قفل ترخيص النظام واختبار شاشة التفعيل.',
                    action: 'lock_system',
                  });
                }}
                className="px-4 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 font-extrabold text-xs transition shrink-0"
              >
                إعادة قفل النظام لاختبار شاشة التفعيل
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Passcode Confirmation Modal (VitaCore 01:01 & 01:11) */}
      {passcodeModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmPasscodeAction}
            className="w-full max-w-md bg-slate-900 border border-amber-500/35 rounded-2xl p-6 shadow-2xl space-y-4"
          >
            <h3 className="text-base font-extrabold text-white">{passcodeModal.title}</h3>
            <p className="text-xs text-slate-400 leading-relaxed">{passcodeModal.subtitle}</p>
            <input
              type="password"
              autoFocus
              required
              value={modalPasscode}
              onChange={(e) => setModalPasscode(e.target.value)}
              placeholder="أدخل الباسكود (Passcode)..."
              dir="ltr"
              className="w-full bg-slate-950 border border-slate-700 focus:border-amber-500 rounded-xl px-4 py-3 text-sm text-white outline-none"
            />
            {modalPasscodeErr && <p className="text-xs font-bold text-rose-400">{modalPasscodeErr}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPasscodeModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold"
              >
                تأكيد ومتابعة
              </button>
            </div>
          </form>
        </div>
      )}

      {showWizard && license && topology && (
        <SetupWizard
          license={license}
          topology={topology}
          onCancel={() => setShowWizard(false)}
          onComplete={async () => {
            setShowWizard(false);
            await refreshAll();
            setMsg('تم إكمال معالج التفعيل والباس كي وحفظ التشفير بنجاح! ✓');
          }}
        />
      )}

      {/* ==================== TAB 3: TOPOLOGY, PASSKEY, ONEDRIVE & DEVICES ==================== */}
      {section === 'sync' && topology && (
        <div className="space-y-6">
          {/* Zero-IP Ready Mobile Link + Dedicated Port + QR Code Card */}
          <div className="bg-gradient-to-l from-emerald-950/50 via-slate-900 to-slate-900 border border-emerald-500/35 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-emerald-300 flex items-center gap-2">
                  <Smartphone className="w-4 h-4" />
                  <span>لينك الموبايل و QR الجاهز عبر Tailscale (منفذ مستقل بدون تعارض مع برامجك الأخرى)</span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  يعمل Aurex على منفذ خاص ({topology.tailscale?.httpsPort || 8443}) حتى لا يتعارض نهائياً مع VITACORE أو أي برنامج يستخدم المنفذ 443.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[11px] font-extrabold text-emerald-300">
                {topology.tailscale?.mode === 'funnel'
                  ? `Tailscale Funnel نشط (:${topology.tailscale.httpsPort})`
                  : topology.tailscale?.mode === 'serve'
                  ? `Tailscale Serve نشط (:${topology.tailscale.httpsPort})`
                  : topology.tailscale?.mode === 'ip'
                  ? 'رابط Tailscale IP مباشر'
                  : 'منفذ محلي / جاهز للتفعيل'}
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-center">
              <div className="lg:col-span-2 space-y-3">
                <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <code className="flex-1 text-xs text-emerald-300 font-mono break-all" dir="ltr">
                    {topology.funnel_url || 'https://abdelazizhelmy.tail245dbf.ts.net:8443'}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(
                        topology.funnel_url || 'https://abdelazizhelmy.tail245dbf.ts.net:8443'
                      );
                      setProbeStatus({ ok: true, text: 'تم نسخ رابط الموبايل بنجاح! ✓' });
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center gap-1 shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>نسخ لينك الموبايل</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={probingLink}
                    onClick={async () => {
                      const targetUrl = topology.funnel_url || 'https://abdelazizhelmy.tail245dbf.ts.net:8443';
                      setProbingLink(true);
                      setProbeStatus(null);
                      try {
                        const r = await dataService.probeUrl(targetUrl);
                        setProbeStatus(
                          r.ok
                            ? { ok: true, text: `الرابط شغّال ويفتح Aurex مباشرة (${r.ms || 0}ms)! ✓` }
                            : { ok: false, text: `تنبيه: ${r.error || 'تعذر فتح الرابط'} — اضغط "إعادة تفعيل منفذ Tailscale".` }
                        );
                      } finally {
                        setProbingLink(false);
                      }
                    }}
                    className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-extrabold text-amber-300 flex items-center gap-1.5 transition"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{probingLink ? 'جاري فحص الرابط...' : 'اختبار الرابط الآن'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={refreshingTs}
                    onClick={async () => {
                      setRefreshingTs(true);
                      setProbeStatus(null);
                      try {
                        const updated = await dataService.refreshTailscale();
                        setTopology(updated);
                        setFunnelUrl(updated.funnel_url);
                        setTailscaleIp(updated.tailscale_ip);
                        setProbeStatus({
                          ok: Boolean(updated.tailscale?.mobileUrl),
                          text: updated.tailscale?.mobileUrl
                            ? `تم تفعيل منفذ Tailscale المستقل بنجاح: ${updated.tailscale.mobileUrl} ✓`
                            : updated.tailscale?.error || 'تأكد من تشغيل Tailscale وتسجيل الدخول.',
                        });
                      } finally {
                        setRefreshingTs(false);
                      }
                    }}
                    className="px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-xs font-extrabold text-emerald-300 flex items-center gap-1.5 transition"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${refreshingTs ? 'animate-spin' : ''}`} />
                    <span>{refreshingTs ? 'جاري ضبط Tailscale...' : 'إعادة تفعيل منفذ Tailscale'}</span>
                  </button>
                </div>

                {topology.tailscale_ip && (
                  <p className="text-[11px] text-slate-400 font-mono" dir="ltr">
                    Backup Direct Tailscale IP: http://{topology.tailscale_ip}:{topology.serverPort || 4789}
                  </p>
                )}

                {probeStatus && (
                  <p className={`text-xs font-bold ${probeStatus.ok ? 'text-emerald-400' : 'text-amber-300'}`}>
                    {probeStatus.text}
                  </p>
                )}
              </div>

              {/* Instant QR Pairing Box */}
              <div className="bg-slate-950/90 border border-slate-800 rounded-2xl p-4 flex flex-col items-center text-center space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-300">
                  <QrCode className="w-4 h-4" />
                  <span>امسح الكود للربط الفوري</span>
                </div>
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="Aurex QR Pairing"
                    className="w-36 h-36 rounded-xl bg-white p-1.5 shadow-lg"
                  />
                ) : (
                  <div className="w-36 h-36 rounded-xl bg-slate-900 flex items-center justify-center text-xs text-slate-500">
                    جاري توليد QR...
                  </div>
                )}
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  صوّر الكود بكاميرا الأندرويد أو الآيفون ليفتح ويربط تلقائياً بدون كتابة IP أو باسورد
                </p>
              </div>
            </div>
          </div>

          <form
            onSubmit={handleSaveTopology}
            className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Wifi className="w-5 h-5 text-emerald-400" />
              <span>إعدادات السيرفر والربط (LAN / Tailscale Funnel + Passkey + OneDrive)</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">دور الجهاز (Install Role)</label>
                <select
                  value={installRole}
                  onChange={(e) => setInstallRole(e.target.value as 'main_server' | 'client')}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
                >
                  <option value="main_server">سيرفر رئيسي (Main Server)</option>
                  <option value="client">جهاز فرعي (Client)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">IP المحلي / Tailscale IP</label>
                <input
                  type="text"
                  value={tailscaleIp}
                  onChange={(e) => setTailscaleIp(e.target.value)}
                  placeholder={topology.master_ip || '100.x.x.x'}
                  dir="ltr"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white font-mono outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">رابط Tailscale Funnel (للموبايل)</label>
                <input
                  type="text"
                  value={funnelUrl}
                  onChange={(e) => setFunnelUrl(e.target.value)}
                  placeholder="https://my-pc.tailnet.ts.net"
                  dir="ltr"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white font-mono outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">
                  الباس كي (Passkey — للمزامنة وتشفير AES-256)
                </label>
                <input
                  type="text"
                  value={syncPasskey}
                  onChange={(e) => setSyncPasskey(e.target.value)}
                  dir="ltr"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-amber-300 font-mono outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">مجلد OneDrive المحلي (للقطة .axenc)</label>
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
                <label className="block text-xs text-slate-400 mb-1.5">رابط مشاركة OneDrive (Offline Fallback)</label>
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

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs transition"
              >
                حفظ إعدادات الربط
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await dataService.writeEncryptedSnapshot(oneDriveDir || undefined);
                  setSnapshotStatus(
                    res.ok
                      ? `تم تشفير وكتابة اللقطة بنجاح (AES-256-GCM): ${res.filePath}`
                      : res.error || 'تعذر حفظ اللقطة.'
                  );
                }}
                className="px-4 py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 font-bold text-xs flex items-center gap-2 transition"
              >
                <HardDrive className="w-4 h-4" />
                <span>تصدير لقطة OneDrive المشفرة (.axenc) الآن</span>
              </button>
            </div>
            {snapshotStatus && <p className="text-xs font-bold text-emerald-400">{snapshotStatus}</p>}
          </form>

          {/* Quick Pairing URI + Live Endpoints */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">كود الربط السريع للموبايل (Quick Pairing Protocol)</h3>
            <div className="flex items-center gap-2 p-3 rounded-xl bg-slate-950 border border-slate-800">
              <code className="flex-1 text-xs text-amber-300 font-mono break-all" dir="ltr">
                {topology.pairingUri}
              </code>
              <button
                type="button"
                onClick={() => navigator.clipboard?.writeText(topology.pairingUri || '')}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white flex items-center gap-1 shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>نسخ</span>
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[11px] font-mono text-slate-400" dir="ltr">
              <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                GET http://{topology.master_ip}:{topology.serverPort}/api/lan/info
              </div>
              <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                GET /api/lan/sync-pull (Header: x-aurex-sync-key)
              </div>
              <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                GET /api/lan/sync-events?key=PASSKEY (SSE)
              </div>
            </div>
          </div>

          {/* Paired Devices */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-amber-400" />
              <span>الأجهزة المقترنة (Android / iOS / Windows)</span>
            </h3>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={devName}
                onChange={(e) => setDevName(e.target.value)}
                placeholder="اسم الجهاز (مثال: iPhone 15 / Samsung S24)"
                className="flex-1 min-w-[200px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
              />
              <select
                value={devPlatform}
                onChange={(e) => setDevPlatform(e.target.value as 'android' | 'ios_pwa' | 'windows' | 'web')}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
              >
                <option value="android">Android APK</option>
                <option value="ios_pwa">iOS / PWA</option>
                <option value="windows">Windows PC</option>
              </select>
              <button
                type="button"
                onClick={async () => {
                  if (!devName.trim()) return;
                  setDevices(await dataService.registerSyncDevice({ device_name: devName.trim(), platform: devPlatform }));
                  setDevName('');
                }}
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs"
              >
                إضافة جهاز
              </button>
            </div>
            {devices.length === 0 ? (
              <p className="text-xs text-slate-500">لا توجد أجهزة مقترنة مسجلة بعد.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {devices.map((d) => (
                  <div
                    key={d.id}
                    className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between"
                  >
                    <div>
                      <p className="text-xs font-bold text-white">{d.device_name}</p>
                      <p className="text-[11px] text-slate-400 font-mono">
                        {d.platform} • {d.device_code} • {d.last_sync_at}
                      </p>
                    </div>
                    <button
                      onClick={async () => setDevices(await dataService.deleteSyncDevice(d.id))}
                      className="text-slate-500 hover:text-rose-400 p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Optional Supabase Cloud Link */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Cloud className="w-4 h-4 text-blue-400" />
              <span>ربط سحابي إضافي بـ Supabase (اختياري)</span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <input
                type="text"
                value={sbUrl}
                onChange={(e) => setSbUrl(e.target.value)}
                placeholder="https://xxxxx.supabase.co"
                dir="ltr"
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none"
              />
              <input
                type="password"
                value={sbKey}
                onChange={(e) => setSbKey(e.target.value)}
                placeholder="Supabase Anon Key"
                dir="ltr"
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none"
              />
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={async () => {
                  await onUpdateSettings({ supabase_url: sbUrl, supabase_anon_key: sbKey });
                  const res = await testSupabaseCloudLink(sbUrl, sbKey);
                  setSbStatus(res.message);
                }}
                className="px-4 py-2 rounded-xl bg-blue-500 hover:bg-blue-400 text-slate-950 text-xs font-extrabold"
              >
                اختبار ربط Supabase
              </button>
              {sbStatus && <span className="text-xs font-bold text-blue-300">{sbStatus}</span>}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: IMMUTABLE AUDIT TRAIL ==================== */}
      {section === 'audit' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <p className="text-xs text-slate-400">
            سجل التدقيق محمي بنظام Append-Only ولا يتم مسحه نهائياً حتى عند تصفير البيانات.
          </p>
          <div className="space-y-1.5 max-h-[520px] overflow-y-auto pl-1">
            {logs.map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-950/70 border border-slate-800/80 text-xs"
              >
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 font-mono font-bold text-[10px]">
                    {log.action}
                  </span>
                  {log.module && (
                    <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 text-[10px]">
                      {log.module}
                    </span>
                  )}
                  <span className="text-slate-200">{log.details}</span>
                </div>
                <span className="text-[11px] text-slate-500">
                  {log.actor_name || log.user_email || `#${log.user_id}`} ({log.actor_role || 'user'}) •{' '}
                  {log.created_at}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
