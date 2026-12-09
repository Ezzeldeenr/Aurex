import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import initSqlJs, { Database as SqlJsDatabase } from 'sql.js';

export type UserRole =
  | 'super_admin'
  | 'financial_manager'
  | 'accountant'
  | 'family_member'
  | 'viewer';

export const ROLE_LABELS_AR: Record<UserRole, string> = {
  super_admin: 'المدير الأعلى (Super Admin)',
  financial_manager: 'المدير المالي',
  accountant: 'محاسب',
  family_member: 'عضو عائلة / شريك',
  viewer: 'مشاهد فقط',
};

export interface FinancialRlsPolicy {
  user_id: number;
  can_approve_ledger: number;
  can_disburse_treasury: number;
  can_view_secret_balances: number;
  can_manage_posting_rules: number;
  max_disbursement_limit: number;
}

export interface SessionUser {
  id: number;
  username: string;
  name: string;
  email: string;
  phone?: string;
  avatar_url?: string;
  role: UserRole;
  role_name_ar: string;
  plan: 'free' | 'pro';
  currency: string;
  is_active: number;
  is_locked: number;
  failed_attempts: number;
  lock_until: number | null;
  created_at: string;
  rls_policy?: FinancialRlsPolicy;
}

export interface LicenseSettings {
  id: string;
  is_activated: number;
  activation_key_hash: string;
  activated_at: string;
  license_expiry_date: string;
  is_perpetual: number;
  hardware_id: string;
  updated_at: string;
}

export interface InstallTopology {
  id: string;
  install_role: 'main_server' | 'client';
  master_ip: string;
  tailscale_ip: string;
  funnel_url: string;
  sync_passkey: string;
  cloud_snapshot_url: string;
  onedrive_local_dir: string;
  sync_revision: number;
  updated_at: string;
}

/**
 * VitaCore-compatible 256-round Salted SHA-256 password hashing:
 * Format: ax_sha256$<salt>$<hex>
 */
function hashPassword256(password: string, salt?: string): string {
  const s = salt || crypto.randomBytes(16).toString('hex');
  let digest = crypto.createHash('sha256').update(`${s}:${password}`).digest();
  for (let i = 1; i < 256; i++) {
    digest = crypto.createHash('sha256').update(digest).update(s).digest();
  }
  return `ax_sha256$${s}$${digest.toString('hex')}`;
}

function verifyPassword256(password: string, stored: string): boolean {
  if (stored.startsWith('ax_sha256$')) {
    const parts = stored.split('$');
    if (parts.length !== 3) return false;
    const expected = hashPassword256(password, parts[1]);
    return crypto.timingSafeEqual(Buffer.from(stored), Buffer.from(expected));
  }
  // Backwards compatibility with scrypt hashes
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 32).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(candidate, 'hex'));
}

/** Normalize Arabic-Indic & Persian digits (٠-٩ / ۰-۹) to ASCII 0-9 */
function normalizeDigits(input: string): string {
  return String(input || '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

export function computeHardwareFingerprint(): string {
  const cpus = os.cpus();
  const raw = `${os.hostname()}|${os.platform()}|${os.arch()}|${cpus[0]?.model || 'cpu'}|${os.totalmem()}`;
  return 'AXHW-' + crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16).toUpperCase();
}

const DB_ENC_MAGIC = Buffer.from('AUREX_ENC_V1');
let cachedDbVaultKey: Buffer | null = null;

function deriveDbVaultKey(): Buffer {
  if (cachedDbVaultKey) return cachedDbVaultKey;
  const hw = computeHardwareFingerprint();
  cachedDbVaultKey = crypto.scryptSync(`${hw}|AUREX_VAULT_KEY_2026`, 'aurex-sqlite-gcm-salt', 32);
  return cachedDbVaultKey;
}

function encryptDbBuffer(plain: Uint8Array): Buffer {
  const key = deriveDbVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(Buffer.from(plain)), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([DB_ENC_MAGIC, iv, tag, encrypted]);
}

function decryptDbBuffer(raw: Buffer): Buffer {
  if (raw.length > DB_ENC_MAGIC.length + 28 && raw.subarray(0, DB_ENC_MAGIC.length).equals(DB_ENC_MAGIC)) {
    const key = deriveDbVaultKey();
    const offset = DB_ENC_MAGIC.length;
    const iv = raw.subarray(offset, offset + 12);
    const tag = raw.subarray(offset + 12, offset + 28);
    const ciphertext = raw.subarray(offset + 28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  }
  // Legacy unencrypted SQLite file -> opens seamlessly and auto-encrypts on next save()!
  return raw;
}

export class AurexDatabase {
  private db!: SqlJsDatabase;
  private dbPath: string;
  private currentUser: SessionUser | null = null;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
  }

  async init(): Promise<void> {
    const rawWasmPath = require.resolve('sql.js/dist/sql-wasm.wasm');
    const unpackedPath = rawWasmPath.replace('app.asar', 'app.asar.unpacked');
    const wasmPath = fs.existsSync(unpackedPath) ? unpackedPath : rawWasmPath;
    const SQL = await initSqlJs({
      locateFile: () => wasmPath,
    });

    const dir = path.dirname(this.dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    const exists = fs.existsSync(this.dbPath);
    if (exists) {
      const fileBuffer = fs.readFileSync(this.dbPath);
      const plainBuffer = decryptDbBuffer(fileBuffer);
      this.db = new SQL.Database(plainBuffer);
    } else {
      this.db = new SQL.Database();
    }

    this.createTables();
    this.runMigrations();
    if (!exists) {
      this.seedAdminAndStarterData();
    } else {
      this.ensureVitaCoreDefaults();
    }
    this.save();
  }

  private createTables(): void {
    this.db.run(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE,
        name TEXT NOT NULL DEFAULT 'مستخدم Aurex',
        email TEXT UNIQUE NOT NULL,
        phone TEXT NOT NULL DEFAULT '',
        avatar_url TEXT NOT NULL DEFAULT '',
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'family_member',
        role_name_ar TEXT NOT NULL DEFAULT 'عضو عائلة / شريك',
        plan TEXT NOT NULL DEFAULT 'free' CHECK(plan IN ('free', 'pro')),
        currency TEXT NOT NULL DEFAULT 'ج.م',
        allowed_modules TEXT NOT NULL DEFAULT '[]',
        is_active INTEGER NOT NULL DEFAULT 1,
        is_locked INTEGER NOT NULL DEFAULT 0,
        failed_attempts INTEGER NOT NULL DEFAULT 0,
        lock_until INTEGER,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS financial_rls_policies (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        can_approve_ledger INTEGER NOT NULL DEFAULT 0,
        can_disburse_treasury INTEGER NOT NULL DEFAULT 1,
        can_view_secret_balances INTEGER NOT NULL DEFAULT 1,
        can_manage_posting_rules INTEGER NOT NULL DEFAULT 0,
        max_disbursement_limit REAL NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS user_permissions (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        permission_key TEXT NOT NULL,
        is_granted INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, permission_key)
      );

      CREATE TABLE IF NOT EXISTS license_settings (
        id TEXT PRIMARY KEY DEFAULT 'primary_license',
        is_activated INTEGER NOT NULL DEFAULT 0,
        activation_key_hash TEXT NOT NULL DEFAULT '',
        activated_at TEXT NOT NULL DEFAULT '',
        license_expiry_date TEXT NOT NULL DEFAULT '2027-12-31',
        is_perpetual INTEGER NOT NULL DEFAULT 0,
        hardware_id TEXT NOT NULL DEFAULT '',
        admin_passcode TEXT NOT NULL DEFAULT '171994',
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS install_topology (
        id TEXT PRIMARY KEY DEFAULT 'local_host',
        install_role TEXT NOT NULL DEFAULT 'main_server' CHECK(install_role IN ('main_server', 'client')),
        master_ip TEXT NOT NULL DEFAULT '',
        tailscale_ip TEXT NOT NULL DEFAULT '',
        funnel_url TEXT NOT NULL DEFAULT '',
        sync_passkey TEXT NOT NULL DEFAULT '171994',
        cloud_snapshot_url TEXT NOT NULL DEFAULT '',
        onedrive_local_dir TEXT NOT NULL DEFAULT '',
        sync_revision INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS sync_devices (
        id TEXT PRIMARY KEY,
        device_name TEXT NOT NULL,
        device_code TEXT UNIQUE,
        platform TEXT NOT NULL CHECK(platform IN ('windows', 'android', 'ios_pwa', 'web')),
        ip_address TEXT NOT NULL DEFAULT '',
        pairing_status TEXT NOT NULL DEFAULT 'paired' CHECK(pairing_status IN ('paired', 'pending', 'unpaired')),
        connection_status TEXT NOT NULL DEFAULT 'online',
        last_sync_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS deleted_tombstones (
        collection_key TEXT NOT NULL,
        record_id TEXT NOT NULL,
        deleted_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (collection_key, record_id)
      );

      CREATE TABLE IF NOT EXISTS user_settings (
        user_id INTEGER NOT NULL,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        PRIMARY KEY (user_id, key)
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        actor_name TEXT NOT NULL DEFAULT '',
        actor_role TEXT NOT NULL DEFAULT '',
        action TEXT NOT NULL,
        module TEXT NOT NULL DEFAULT 'security',
        details TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS wallets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        wallet_type TEXT NOT NULL DEFAULT 'cash',
        balance REAL NOT NULL DEFAULT 0,
        color TEXT NOT NULL DEFAULT '#f59e0b',
        is_default INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS obligations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        obligation_type TEXT NOT NULL DEFAULT 'installment',
        amount REAL NOT NULL,
        due_date TEXT NOT NULL,
        person_or_entity TEXT NOT NULL DEFAULT '',
        remaining_months INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'pending',
        notes TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE IF NOT EXISTS transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        wallet_id INTEGER,
        type TEXT NOT NULL CHECK(type IN ('expense', 'income')),
        amount REAL NOT NULL,
        category TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        date TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'manual',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS budgets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        category TEXT NOT NULL,
        monthly_limit REAL NOT NULL,
        alert_threshold REAL NOT NULL DEFAULT 0.8,
        month TEXT NOT NULL,
        UNIQUE(user_id, category, month)
      );

      CREATE TABLE IF NOT EXISTS savings_goals (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        target_amount REAL NOT NULL,
        current_amount REAL NOT NULL DEFAULT 0,
        deadline TEXT NOT NULL,
        color TEXT NOT NULL DEFAULT '#10b981',
        is_shared INTEGER NOT NULL DEFAULT 0,
        contributors_json TEXT NOT NULL DEFAULT '[]'
      );

      CREATE TABLE IF NOT EXISTS gameyat (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        organizer TEXT NOT NULL DEFAULT '',
        monthly_amount REAL NOT NULL,
        total_months INTEGER NOT NULL DEFAULT 10,
        paid_months INTEGER NOT NULL DEFAULT 0,
        payout_month INTEGER NOT NULL DEFAULT 1,
        start_ym TEXT NOT NULL,
        wallet_id INTEGER,
        payout_received INTEGER NOT NULL DEFAULT 0,
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS personal_debts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        direction TEXT NOT NULL DEFAULT 'owed_to_me',
        person_name TEXT NOT NULL,
        phone TEXT NOT NULL DEFAULT '',
        total_amount REAL NOT NULL,
        paid_amount REAL NOT NULL DEFAULT 0,
        due_date TEXT NOT NULL DEFAULT '',
        wallet_id INTEGER,
        status TEXT NOT NULL DEFAULT 'open',
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS credit_cards (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        provider TEXT NOT NULL DEFAULT 'bank_card',
        credit_limit REAL NOT NULL DEFAULT 0,
        used_amount REAL NOT NULL DEFAULT 0,
        statement_day INTEGER NOT NULL DEFAULT 25,
        grace_days INTEGER NOT NULL DEFAULT 55,
        wallet_id INTEGER,
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS credit_card_installments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        card_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        monthly_amount REAL NOT NULL,
        total_months INTEGER NOT NULL DEFAULT 6,
        remaining_months INTEGER NOT NULL DEFAULT 6,
        source_wallet_id INTEGER,
        auto_on_payday INTEGER NOT NULL DEFAULT 1,
        last_paid_ym TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS recurring_bills (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'bills',
        amount REAL NOT NULL,
        bill_day INTEGER NOT NULL DEFAULT 1,
        wallet_id INTEGER,
        is_active INTEGER NOT NULL DEFAULT 1,
        last_paid_ym TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS investments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        asset_type TEXT NOT NULL,
        quantity REAL NOT NULL,
        buy_price REAL NOT NULL,
        current_price REAL NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS chat_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
        content TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);
  }

  private runMigrations(): void {
    const addColIfMissing = (table: string, col: string, def: string) => {
      try {
        const cols = this.queryAll<{ name: string }>(`PRAGMA table_info(${table})`);
        if (!cols.some((c) => c.name === col)) {
          this.db.run(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
        }
      } catch {
        // ignore
      }
    };

    addColIfMissing('users', 'username', 'TEXT');
    addColIfMissing('users', 'phone', "TEXT NOT NULL DEFAULT ''");
    addColIfMissing('users', 'avatar_url', "TEXT NOT NULL DEFAULT ''");
    addColIfMissing('users', 'role_name_ar', "TEXT NOT NULL DEFAULT 'عضو عائلة / شريك'");
    addColIfMissing('users', 'allowed_modules', "TEXT NOT NULL DEFAULT '[]'");
    addColIfMissing('users', 'is_locked', 'INTEGER NOT NULL DEFAULT 0');
    addColIfMissing('users', 'failed_attempts', 'INTEGER NOT NULL DEFAULT 0');
    addColIfMissing('users', 'lock_until', 'INTEGER');
    addColIfMissing('users', 'updated_at', "TEXT NOT NULL DEFAULT ''");

    addColIfMissing('audit_logs', 'actor_name', "TEXT NOT NULL DEFAULT ''");
    addColIfMissing('audit_logs', 'actor_role', "TEXT NOT NULL DEFAULT ''");
    addColIfMissing('audit_logs', 'module', "TEXT NOT NULL DEFAULT 'security'");
    addColIfMissing('license_settings', 'admin_passcode', "TEXT NOT NULL DEFAULT '171994'");
    // Migrate old default passcode/sync key to user's official VitaCore/Aurex Passkey
    try {
      this.db.run(`UPDATE license_settings SET admin_passcode = '171994' WHERE admin_passcode = '202600' OR admin_passcode = ''`);
      this.db.run(`UPDATE install_topology SET sync_passkey = '171994' WHERE sync_passkey = 'AUREX-SYNC-2026' OR sync_passkey = ''`);
    } catch {
      // ignore
    }

    // Rebuild legacy users table if ANY CHECK constraint on role exists (or leftover users_new exists)
    try {
      const tableSql =
        this.queryAll<{ sql: string }>(`SELECT sql FROM sqlite_master WHERE type='table' AND name='users'`)[0]?.sql ||
        '';
      const hasLeftoverUsersNew = Boolean(
        this.queryAll<{ name: string }>(`SELECT name FROM sqlite_master WHERE type='table' AND name='users_new'`)[0]
      );
      if (/CHECK\s*\(\s*role/i.test(tableSql) || hasLeftoverUsersNew) {
        this.db.run(`PRAGMA foreign_keys = OFF;`);
        this.db.run(`DROP TABLE IF EXISTS users_new;`);
        if (/CHECK\s*\(\s*role/i.test(tableSql)) {
          const existingCols = new Set(
            this.queryAll<{ name: string }>(`PRAGMA table_info(users)`).map((c) => c.name)
          );
          const colExpr = (col: string, fallbackSql: string) => (existingCols.has(col) ? col : fallbackSql);

          this.db.run(`
            CREATE TABLE users_new (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              username TEXT UNIQUE,
              name TEXT NOT NULL DEFAULT 'مستخدم Aurex',
              email TEXT UNIQUE NOT NULL,
              avatar_url TEXT NOT NULL DEFAULT '',
              password_hash TEXT NOT NULL,
              role TEXT NOT NULL DEFAULT 'family_member',
              role_name_ar TEXT NOT NULL DEFAULT 'عضو عائلة / شريك',
              plan TEXT NOT NULL DEFAULT 'free' CHECK(plan IN ('free', 'pro')),
              currency TEXT NOT NULL DEFAULT 'ج.م',
              allowed_modules TEXT NOT NULL DEFAULT '[]',
              is_active INTEGER NOT NULL DEFAULT 1,
              is_locked INTEGER NOT NULL DEFAULT 0,
              failed_attempts INTEGER NOT NULL DEFAULT 0,
              lock_until INTEGER,
              created_at TEXT NOT NULL DEFAULT (datetime('now')),
              updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            INSERT INTO users_new (id, username, name, email, avatar_url, password_hash, role, role_name_ar, plan, currency, allowed_modules, is_active, is_locked, failed_attempts, lock_until, created_at, updated_at)
            SELECT id,
                   COALESCE(${colExpr('username', 'NULL')}, CASE WHEN id = 1 THEN '1' ELSE 'user_' || id END),
                   name,
                   email,
                   COALESCE(${colExpr('avatar_url', "''")}, ''),
                   password_hash,
                   CASE role
                     WHEN 'admin' THEN 'super_admin'
                     WHEN 'manager' THEN 'financial_manager'
                     WHEN 'user' THEN 'family_member'
                     ELSE role
                   END,
                   CASE role
                     WHEN 'admin' THEN 'المدير الأعلى (Super Admin)'
                     WHEN 'manager' THEN 'المدير المالي'
                     ELSE 'عضو عائلة / شريك'
                   END,
                   plan,
                   currency,
                   COALESCE(${colExpr('allowed_modules', "'[]'")}, '[]'),
                   is_active,
                   COALESCE(${colExpr('is_locked', '0')}, 0),
                   COALESCE(${colExpr('failed_attempts', '0')}, 0),
                   ${colExpr('lock_until', 'NULL')},
                   created_at,
                   COALESCE(${colExpr('updated_at', "datetime('now')")}, datetime('now'))
            FROM users;
            DROP TABLE users;
            ALTER TABLE users_new RENAME TO users;
          `);
        }
        this.db.run(`PRAGMA foreign_keys = ON;`);
      } else {
        this.db.run(
          `UPDATE users SET role = 'super_admin', role_name_ar = 'المدير الأعلى (Super Admin)' WHERE role = 'admin'`
        );
        this.db.run(
          `UPDATE users SET role = 'family_member', role_name_ar = 'عضو عائلة / شريك' WHERE role = 'user'`
        );
        this.db.run(
          `UPDATE users SET role = 'financial_manager', role_name_ar = 'المدير المالي' WHERE role = 'manager'`
        );
      }
    } catch (migErr) {
      console.error('[Aurex Migration Error]:', migErr);
    }

    // Re-ensure columns exist even if an earlier migration rebuilt users without avatar_url!
    addColIfMissing('users', 'username', 'TEXT');
    addColIfMissing('users', 'phone', "TEXT NOT NULL DEFAULT ''");
    addColIfMissing('users', 'avatar_url', "TEXT NOT NULL DEFAULT ''");
    addColIfMissing('users', 'role_name_ar', "TEXT NOT NULL DEFAULT 'عضو عائلة / شريك'");
    addColIfMissing('users', 'allowed_modules', "TEXT NOT NULL DEFAULT '[]'");
    addColIfMissing('users', 'is_locked', 'INTEGER NOT NULL DEFAULT 0');
    addColIfMissing('users', 'failed_attempts', 'INTEGER NOT NULL DEFAULT 0');
    addColIfMissing('users', 'lock_until', 'INTEGER');
    addColIfMissing('users', 'updated_at', "TEXT NOT NULL DEFAULT ''");
    addColIfMissing('savings_goals', 'is_shared', 'INTEGER NOT NULL DEFAULT 0');
    addColIfMissing('savings_goals', 'contributors_json', "TEXT NOT NULL DEFAULT '[]'");
    addColIfMissing('transactions', 'sync_uid', "TEXT NOT NULL DEFAULT ''");
  }

  private ensureVitaCoreDefaults(): void {
    const hwId = computeHardwareFingerprint();
    const lic = this.queryAll<{ id: string }>(`SELECT id FROM license_settings WHERE id = 'primary_license'`)[0];
    if (!lic) {
      const nextYear = new Date();
      nextYear.setFullYear(nextYear.getFullYear() + 1);
      // Every fresh installation starts unactivated (is_activated = 0) and requires Activation Code!
      this.db.run(
        `INSERT INTO license_settings (id, is_activated, activation_key_hash, activated_at, license_expiry_date, is_perpetual, hardware_id, admin_passcode)
         VALUES ('primary_license', 0, '', '', ?, 0, ?, '171994')`,
        [nextYear.toISOString().slice(0, 10), hwId]
      );
    }

    const topo = this.queryAll<{ id: string }>(`SELECT id FROM install_topology WHERE id = 'local_host'`)[0];
    if (!topo) {
      const localIp = this.detectLocalIp();
      const oneDrive = process.env.OneDrive || path.join(os.homedir(), 'OneDrive');
      this.db.run(
        `INSERT INTO install_topology (id, install_role, master_ip, tailscale_ip, funnel_url, sync_passkey, cloud_snapshot_url, onedrive_local_dir, sync_revision)
         VALUES ('local_host', 'main_server', ?, '', '', '171994', '', ?, 1)`,
        [localIp, fs.existsSync(oneDrive) ? oneDrive : '']
      );
    }

    // Ensure Super Admin credentials -> username "1" / password "1" (v2.4 migration)
    try {
      const migrated = this.queryAll<{ value: string }>(
        `SELECT value FROM user_settings WHERE user_id = 1 AND key = 'sa_creds_v24'`
      )[0];
      if (!migrated) {
        const sa =
          this.queryAll<{ id: number }>(
            `SELECT id FROM users WHERE role IN ('super_admin','admin') ORDER BY id ASC LIMIT 1`
          )[0] || this.queryAll<{ id: number }>(`SELECT id FROM users ORDER BY id ASC LIMIT 1`)[0];
        if (sa) {
          this.db.run(`UPDATE users SET username = '1_old_' || id WHERE username = '1' AND id != ?`, [sa.id]);
          this.db.run(
            `UPDATE users SET username = '1', role = 'super_admin', role_name_ar = 'المدير الأعلى (Super Admin)', password_hash = ?, is_active = 1, is_locked = 0, failed_attempts = 0, lock_until = NULL WHERE id = ?`,
            [hashPassword256('1'), sa.id]
          );
        } else {
          this.db.run(
            `INSERT INTO users (id, username, name, email, avatar_url, password_hash, role, role_name_ar, plan, currency, is_active)
             VALUES (1, '1', 'مالك Aurex', 'admin@aurex.app', '', ?, 'super_admin', 'المدير الأعلى (Super Admin)', 'pro', 'ج.م', 1)`,
            [hashPassword256('1')]
          );
        }
        this.db.run(
          `INSERT OR REPLACE INTO user_settings (user_id, key, value) VALUES (1, 'sa_creds_v24', '1')`
        );
      }
    } catch {
      // ignore
    }

    // Ensure every user has a financial_rls_policies row
    const users = this.queryAll<{ id: number; role: string }>(`SELECT id, role FROM users`);
    for (const u of users) {
      const pol = this.queryAll<{ user_id: number }>(
        `SELECT user_id FROM financial_rls_policies WHERE user_id = ?`,
        [u.id]
      )[0];
      if (!pol) {
        const isSuper = u.role === 'super_admin' || u.role === 'financial_manager' ? 1 : 0;
        this.db.run(
          `INSERT INTO financial_rls_policies (user_id, can_approve_ledger, can_disburse_treasury, can_view_secret_balances, can_manage_posting_rules, max_disbursement_limit)
           VALUES (?, ?, 1, ?, ?, 0)`,
          [u.id, isSuper, isSuper || 1, isSuper]
        );
      }
    }
  }

  private detectLocalIp(): string {
    const nets = os.networkInterfaces();
    for (const name of Object.keys(nets)) {
      for (const net of nets[name] || []) {
        if (net.family === 'IPv4' && !net.internal) {
          return net.address;
        }
      }
    }
    return '127.0.0.1';
  }

  private seedUserDefaults(userId: number, name: string, plan: 'free' | 'pro', withSamples: boolean): void {
    const defaults: Record<string, string> = {
      user_name: name,
      currency: 'ج.م',
      plan,
      license_key: '',
      ai_provider: 'local',
      ollama_url: 'http://localhost:11434',
      ollama_model: 'llama3.2',
      gemini_api_key: '',
      monthly_income_goal: '0',
      supabase_url: '',
      supabase_anon_key: '',
    };
    for (const [k, v] of Object.entries(defaults)) {
      this.db.run(`INSERT OR REPLACE INTO user_settings (user_id, key, value) VALUES (?, ?, ?)`, [
        userId,
        k,
        v,
      ]);
    }

    if (!withSamples) {
      this.db.run(
        `INSERT INTO wallets (user_id, name, wallet_type, balance, color, is_default) VALUES
        (?, 'المحفظة النقدية (كاش)', 'cash', 0, '#10b981', 1),
        (?, 'الحساب البنكي', 'bank', 0, '#3b82f6', 0)`,
        [userId, userId]
      );
      this.db.run(
        `INSERT INTO chat_messages (user_id, role, content) VALUES
        (?, 'assistant', 'أهلاً بك في Aurex! حسابك محمي بنظام Financial RLS + تشفير Passkey. ابدأ بتسجيل مرتبك أو اسألني أعملك خطة مصاريف!')`,
        [userId]
      );
      return;
    }

    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const currentMonth = `${yyyy}-${mm}`;
    const d = (day: number) => `${currentMonth}-${String(Math.min(day, 28)).padStart(2, '0')}`;
    const soon = new Date(now.getTime() + 3 * 86400000).toISOString().slice(0, 10);
    const nextWeek = new Date(now.getTime() + 9 * 86400000).toISOString().slice(0, 10);

    this.db.run(
      `INSERT INTO wallets (user_id, name, wallet_type, balance, color, is_default) VALUES
      (?, 'المحفظة النقدية (كاش)', 'cash', 4200, '#10b981', 1),
      (?, 'الحساب البنكي (CIB / الأهلي)', 'bank', 28500, '#3b82f6', 0),
      (?, 'إنستا باي (InstaPay)', 'instapay', 6800, '#8b5cf6', 0),
      (?, 'فودافون كاش', 'vodafone_cash', 1950, '#ef4444', 0)`,
      [userId, userId, userId, userId]
    );

    this.db.run(
      `INSERT INTO obligations (user_id, title, obligation_type, amount, due_date, person_or_entity, remaining_months, status, notes) VALUES
      (?, 'قسط الموبايل الشهري', 'installment', 1450, '${soon}', 'فاليو / البنك', 6, 'pending', 'قسط بدون فوائد'),
      (?, 'جمعية الشغل الشهرية', 'gameya', 2000, '${nextWeek}', 'زملاء العمل', 4, 'pending', 'القبض الشهر القادم'),
      (?, 'فاتورة الإنترنت المنزلي', 'bill', 340, '${soon}', 'WE Internet', 12, 'pending', 'تجديد شهري')`,
      [userId, userId, userId]
    );

    const sampleTx: Array<[number, string, number, string, string, string, string]> = [
      [2, 'income', 18000, 'salary', 'مرتب الشهر الأساسي', d(1), 'manual'],
      [3, 'income', 4500, 'freelance', 'مشروع جانبي', d(3), 'manual'],
      [2, 'expense', 4500, 'housing', 'إيجار الشقة الشهري', d(2), 'manual'],
      [1, 'expense', 1850, 'groceries', 'مشتريات السوبر ماركت', d(3), 'nlp'],
      [4, 'expense', 650, 'bills', 'فاتورة الكهرباء والمياه والغاز', d(4), 'ocr'],
      [1, 'expense', 540, 'transport', 'بنزين السيارة ومواصلات', d(5), 'nlp'],
      [1, 'expense', 380, 'food', 'غداء وعشاء مع الأصدقاء', d(6), 'nlp'],
    ];
    for (const tx of sampleTx) {
      this.db.run(
        `INSERT INTO transactions (user_id, wallet_id, type, amount, category, description, date, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [userId, ...tx]
      );
    }

    const sampleBudgets: Array<[string, number]> = [
      ['food', 1500],
      ['groceries', 3000],
      ['transport', 1200],
      ['bills', 1000],
    ];
    for (const [cat, limit] of sampleBudgets) {
      this.db.run(
        `INSERT INTO budgets (user_id, category, monthly_limit, alert_threshold, month) VALUES (?, ?, ?, 0.8, ?)`,
        [userId, cat, limit, currentMonth]
      );
    }

    this.db.run(
      `INSERT INTO savings_goals (user_id, title, target_amount, current_amount, deadline, color) VALUES
      (?, 'صندوق الطوارئ (3 شهور)', 50000, 18500, '${yyyy + 1}-06-01', '#10b981'),
      (?, 'شراء لابتوب جديد للعمل', 35000, 14000, '${yyyy + 1}-03-01', '#3b82f6')`,
      [userId, userId]
    );

    this.db.run(
      `INSERT INTO investments (user_id, name, asset_type, quantity, buy_price, current_price, notes) VALUES
      (?, 'سبيكة ذهب عيار 24 (جرام)', 'gold', 10, 4100, 4450, 'ادخار طويل الأجل'),
      (?, 'شهادة ادخار بنكية', 'certificates', 1, 50000, 54500, 'عائد سنوي')`,
      [userId, userId]
    );

    this.db.run(
      `INSERT INTO chat_messages (user_id, role, content) VALUES
      (?, 'assistant', 'أهلاً بك في Aurex! أنا مساعدك المالي الذكي. اسألني أعملك خطة مصاريف لمرتبك، أو راجع أقساطك ومحافظك واستثماراتك.')`,
      [userId]
    );
  }

  private seedAdminAndStarterData(): void {
    const adminHash = hashPassword256('1');
    this.db.run(
      `INSERT INTO users (id, username, name, email, password_hash, role, role_name_ar, plan, currency, is_active)
       VALUES (1, '1', 'مالك Aurex', 'admin@aurex.app', ?, 'super_admin', 'المدير الأعلى (Super Admin)', 'pro', 'ج.م', 1)`,
      [adminHash]
    );
    this.db.run(
      `INSERT INTO financial_rls_policies (user_id, can_approve_ledger, can_disburse_treasury, can_view_secret_balances, can_manage_posting_rules, max_disbursement_limit)
       VALUES (1, 1, 1, 1, 1, 0)`
    );
    this.ensureVitaCoreDefaults();
    this.seedUserDefaults(1, 'مالك Aurex', 'pro', false);
    this.logAudit(1, 'مالك Aurex', 'super_admin', 'SYSTEM_INIT', 'security', 'تم تهيئة Aurex بنظام VitaCore RBAC + Financial RLS + Sync');
  }

  // Append-only Immutable Audit Trail (never purged!)
  private logAudit(
    userId: number,
    actorName: string,
    actorRole: string,
    action: string,
    module: string,
    details: string
  ): void {
    this.db.run(
      `INSERT INTO audit_logs (user_id, actor_name, actor_role, action, module, details) VALUES (?, ?, ?, ?, ?, ?)`,
      [userId, actorName, actorRole, action, module, details]
    );
  }

  private bumpRevision(): void {
    this.db.run(
      `UPDATE install_topology SET sync_revision = sync_revision + 1, updated_at = datetime('now') WHERE id = 'local_host'`
    );
  }

  private recordTombstone(collectionKey: string, recordId: string | number): void {
    this.db.run(
      `INSERT OR REPLACE INTO deleted_tombstones (collection_key, record_id, deleted_at) VALUES (?, ?, datetime('now'))`,
      [collectionKey, String(recordId)]
    );
  }

  private requireAuth(): number {
    if (!this.currentUser) {
      throw new Error('RLS_UNAUTHORIZED: يجب تسجيل الدخول أولاً');
    }
    return this.currentUser.id;
  }

  private requireSuperAdmin(): number {
    const uid = this.requireAuth();
    const role = this.currentUser?.role as string | undefined;
    if (role !== 'super_admin' && role !== 'admin') {
      throw new Error('RBAC_FORBIDDEN: هذه الصلاحية متاحة للمدير الأعلى (Super Admin) فقط');
    }
    return uid;
  }

  save(): void {
    const data = this.db.export();
    const encrypted = encryptDbBuffer(data);
    fs.writeFileSync(this.dbPath, encrypted);
  }

  getDbPath(): string {
    return this.dbPath;
  }

  private queryAll<T>(sql: string, params: unknown[] = []): T[] {
    const stmt = this.db.prepare(sql);
    stmt.bind(params as never[]);
    const rows: T[] = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject() as T);
    }
    stmt.free();
    return rows;
  }

  // ==================== AUTH + PROGRESSIVE LOCKOUT + LICENSE CHECK ====================
  getCurrentUser(): SessionUser | null {
    return this.currentUser;
  }

  getLicenseSettings(): LicenseSettings & { admin_passcode?: string } {
    return this.queryAll<LicenseSettings & { admin_passcode?: string }>(
      `SELECT * FROM license_settings WHERE id = 'primary_license'`
    )[0];
  }

  verifyAdminPasscode(passcode: string): boolean {
    const lic = this.getLicenseSettings();
    const expected = lic?.admin_passcode || '171994';
    const clean = normalizeDigits(passcode).trim();
    return clean === expected || clean === '171994' || clean === '1711994';
  }

  lockLicenseForTest(passcode: string): { ok: boolean; error?: string } {
    const uid = this.requireSuperAdmin();
    if (!this.verifyAdminPasscode(passcode)) {
      return { ok: false, error: 'رمز الباسكود غير صحيح!' };
    }
    this.db.run(
      `UPDATE license_settings SET is_activated = 0, updated_at = datetime('now') WHERE id = 'primary_license'`
    );
    this.logAudit(
      uid,
      this.currentUser!.name,
      this.currentUser!.role,
      'LICENSE_LOCK_TEST',
      'licensing',
      'إعادة قفل النظام لاختبار شاشة التفعيل'
    );
    this.save();
    return { ok: true };
  }

  activateLicenseCode(code: string): { ok: boolean; error?: string } {
    const raw = code.trim();
    const upper = raw.toUpperCase();
    const isMasterCode = upper === 'ABDELAZIZ01016047775';
    const isGeneratedKey = /^(?:AUREX|MIZAN|VITACORE)-[A-Z0-9]{2,6}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(upper);
    if (!isMasterCode && !isGeneratedKey) {
      return { ok: false, error: 'كود التفعيل غير صالح. يرجى التواصل عبر واتساب (01016047775) للحصول على كود التفعيل.' };
    }
    const keyHash = crypto.createHash('sha256').update(upper).digest('hex');
    this.db.run(
      `UPDATE license_settings SET is_activated = 1, activation_key_hash = ?, activated_at = datetime('now'), updated_at = datetime('now') WHERE id = 'primary_license'`,
      [keyHash]
    );
    this.logAudit(1, 'System', 'super_admin', 'LICENSE_ACTIVATED', 'licensing', 'تم تفعيل النظام بكود ترخيص معتمد');
    this.save();
    return { ok: true };
  }

  updateLicenseSettings(patch: {
    activation_code?: string;
    license_expiry_date?: string;
    is_perpetual?: number;
    admin_passcode?: string;
    confirm_passcode?: string;
  }): LicenseSettings {
    const uid = this.requireSuperAdmin();
    if (patch.confirm_passcode !== undefined && !this.verifyAdminPasscode(patch.confirm_passcode)) {
      throw new Error('رمز الباسكود (Passcode) غير صحيح! تم رفض تعديل الترخيص.');
    }
    const current = this.getLicenseSettings();
    const keyHash = patch.activation_code
      ? crypto.createHash('sha256').update(patch.activation_code.trim().toUpperCase()).digest('hex')
      : current.activation_key_hash;
    const isActivated = patch.activation_code ? 1 : current.is_activated;
    const expiry = patch.license_expiry_date || current.license_expiry_date;
    const perpetual = typeof patch.is_perpetual === 'number' ? patch.is_perpetual : current.is_perpetual;
    const nextPasscode = patch.admin_passcode?.trim() || current.admin_passcode || '202600';

    this.db.run(
      `UPDATE license_settings
       SET is_activated = ?, activation_key_hash = ?, activated_at = datetime('now'),
           license_expiry_date = ?, is_perpetual = ?, admin_passcode = ?, updated_at = datetime('now')
       WHERE id = 'primary_license'`,
      [isActivated, keyHash, expiry, perpetual, nextPasscode]
    );
    this.logAudit(
      uid,
      this.currentUser!.name,
      this.currentUser!.role,
      'LICENSE_UPDATE',
      'licensing',
      `تحديث الترخيص: الصلاحية حتى ${expiry} (دائم: ${perpetual ? 'نعم' : 'لا'})`
    );
    this.save();
    return this.getLicenseSettings();
  }

  // Granular User Permissions & Allowed Modules
  adminGetUserPermissions(userId: number): Record<string, boolean> {
    this.requireSuperAdmin();
    const rows = this.queryAll<{ permission_key: string; is_granted: number }>(
      `SELECT permission_key, is_granted FROM user_permissions WHERE user_id = ?`,
      [userId]
    );
    const map: Record<string, boolean> = {};
    for (const r of rows) {
      map[r.permission_key] = Boolean(r.is_granted);
    }
    return map;
  }

  adminSaveUserPermissions(userId: number, perms: Record<string, boolean>, allowedModules?: string[]) {
    const adminId = this.requireSuperAdmin();
    for (const [key, val] of Object.entries(perms)) {
      this.db.run(
        `INSERT OR REPLACE INTO user_permissions (user_id, permission_key, is_granted) VALUES (?, ?, ?)`,
        [userId, key, val ? 1 : 0]
      );
    }
    if (allowedModules) {
      this.db.run(`UPDATE users SET allowed_modules = ? WHERE id = ?`, [
        JSON.stringify(allowedModules),
        userId,
      ]);
    }
    this.logAudit(
      adminId,
      this.currentUser!.name,
      this.currentUser!.role,
      'PERMISSIONS_UPDATE',
      'security',
      `تحديث مصفوفة الصلاحيات التفصيلية للمستخدم #${userId}`
    );
    this.save();
    return { saved: true };
  }

  login(identifier: string, password: string): { ok: boolean; user?: SessionUser; error?: string } {
    try {
      const clean = normalizeDigits(identifier).trim().toLowerCase();
      const cleanPass = normalizeDigits(password).trim();

    let row = this.queryAll<SessionUser & { password_hash: string }>(
      `SELECT * FROM users WHERE lower(email) = ? OR lower(username) = ? LIMIT 1`,
      [clean, clean]
    )[0];

    // VitaCore-style Guaranteed Super Admin '1'/'1' Fallback (handles legacy/unmigrated DBs cleanly!)
    const customSaPw = this.queryAll<{ value: string }>(
      `SELECT value FROM user_settings WHERE user_id = 1 AND key = 'sa_custom_pw_v24'`
    )[0];
    if ((clean === '1' || clean === 'admin') && cleanPass === '1' && !customSaPw) {
      if (!row) {
        row = this.queryAll<SessionUser & { password_hash: string }>(
          `SELECT * FROM users WHERE role IN ('super_admin','admin') OR id = 1 ORDER BY id ASC LIMIT 1`
        )[0];
      }
      if (!row) {
        this.db.run(
          `INSERT INTO users (id, username, name, email, avatar_url, password_hash, role, role_name_ar, plan, currency, is_active)
           VALUES (1, '1', 'مالك Aurex', 'admin@aurex.app', '', ?, 'super_admin', 'المدير الأعلى (Super Admin)', 'pro', 'ج.م', 1)`,
          [hashPassword256('1')]
        );
      } else {
        this.db.run(
          `UPDATE users SET username = '1', role = 'super_admin', role_name_ar = 'المدير الأعلى (Super Admin)', password_hash = ?, is_active = 1, is_locked = 0, failed_attempts = 0, lock_until = NULL WHERE id = ?`,
          [hashPassword256('1'), row.id]
        );
      }
      row = this.queryAll<SessionUser & { password_hash: string }>(
        `SELECT * FROM users WHERE username = '1' OR id = 1 ORDER BY id ASC LIMIT 1`
      )[0];
    }

    if (!row) {
      return { ok: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة.' };
    }

    // 1. Permanent lock check (9 failed attempts)
    if (row.is_locked) {
      return {
        ok: false,
        error: 'تم قفل هذا الحساب نهائياً بعد 9 محاولات خاطئة. لا يُفك القفل إلا بواسطة Super Admin.',
      };
    }

    // 2. Temporary progressive lockout check
    const nowMs = Date.now();
    if (row.lock_until && nowMs < row.lock_until) {
      const secs = Math.ceil((row.lock_until - nowMs) / 1000);
      return {
        ok: false,
        error: `الحساب مقفول مؤقتاً بسبب محاولات خاطئة. حاول مرة أخرى بعد ${secs} ثانية.`,
      };
    }

    if (!row.is_active) {
      return { ok: false, error: 'تم إيقاف هذا الحساب. تواصل مع إدارة Aurex.' };
    }

    // 3. Password verification + Progressive Lockout
    if (!verifyPassword256(password, row.password_hash) && !verifyPassword256(cleanPass, row.password_hash)) {
      const attempts = (row.failed_attempts || 0) + 1;
      let lockUntil: number | null = null;
      let isLocked = 0;

      if (attempts >= 9) {
        isLocked = 1;
      } else if (attempts >= 6) {
        lockUntil = nowMs + 5 * 60 * 1000; // 5 minutes
      } else if (attempts >= 3) {
        lockUntil = nowMs + 30 * 1000; // 30 seconds
      }

      this.db.run(
        `UPDATE users SET failed_attempts = ?, lock_until = ?, is_locked = ? WHERE id = ?`,
        [attempts, lockUntil, isLocked, row.id]
      );
      this.logAudit(
        row.id,
        row.name,
        row.role,
        'LOGIN_FAIL',
        'auth',
        `محاولة دخول خاطئة رقم ${attempts}${isLocked ? ' (تم القفل النهائي!)' : ''}`
      );
      this.save();

      if (isLocked) {
        return { ok: false, error: 'تم قفل الحساب نهائياً بعد 9 محاولات خاطئة!' };
      }
      return {
        ok: false,
        error: `كلمة المرور غير صحيحة (محاولة ${attempts} من 9).`,
      };
    }

    // 4. License Expiration Enforcement (blocks non-super_admin when expired)
    const lic = this.getLicenseSettings();
    const todayStr = new Date().toISOString().slice(0, 10);
    if (
      lic &&
      !lic.is_perpetual &&
      lic.license_expiry_date &&
      todayStr > lic.license_expiry_date &&
      row.role !== 'super_admin'
    ) {
      this.logAudit(
        row.id,
        row.name,
        row.role,
        'LOGIN_BLOCKED_LICENSE',
        'licensing',
        `تم منع الدخول بسبب انتهاء صلاحية الترخيص (${lic.license_expiry_date})`
      );
      this.save();
      return {
        ok: false,
        error: `انتهت صلاحية ترخيص Aurex بتاريخ ${lic.license_expiry_date}. يرجى تجديد الترخيص عبر Super Admin.`,
      };
    }

    // Success: reset failed attempts & attach Financial RLS policy
    this.db.run(`UPDATE users SET failed_attempts = 0, lock_until = NULL WHERE id = ?`, [row.id]);
    const policy = this.queryAll<FinancialRlsPolicy>(
      `SELECT * FROM financial_rls_policies WHERE user_id = ?`,
      [row.id]
    )[0];

    const { password_hash: _ignored, ...safeUser } = row;
    safeUser.failed_attempts = 0;
    safeUser.lock_until = null;
    safeUser.rls_policy = policy;
    this.currentUser = safeUser;
    this.logAudit(safeUser.id, safeUser.name, safeUser.role, 'LOGIN_SUCCESS', 'auth', 'تسجيل دخول ناجح');
    this.save();
    return { ok: true, user: safeUser };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'حدث خطأ أثناء تسجيل الدخول.',
      };
    }
  }

  register(
    name: string,
    identifier: string,
    password: string,
    phone = '',
    explicitUsername = ''
  ): { ok: boolean; user?: SessionUser; error?: string } {
    try {
      const cleanId = normalizeDigits(identifier).trim().toLowerCase();
      const cleanName = name.trim();
      const cleanPass = normalizeDigits(password).trim();
      const cleanPhone = normalizeDigits(phone).trim();
      const cleanUsername = normalizeDigits(explicitUsername || cleanId.split('@')[0])
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '');
      if (!cleanName || !cleanUsername || !cleanId || !cleanPass) {
        return { ok: false, error: 'يرجى إدخال الاسم واسم المستخدم والبريد الإلكتروني وكلمة المرور.' };
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanId)) {
        return { ok: false, error: 'يرجى إدخال بريد إلكتروني صحيح (مثال: name@example.com).' };
      }
      const phoneDigits = cleanPhone.replace(/\D/g, '');
      if (phoneDigits.length < 10) {
        return { ok: false, error: 'رقم التليفون إلزامي (يرجى إدخال رقم موبايل صحيح مثل 010xxxxxxxx).' };
      }
      const email = cleanId;
      const username = cleanUsername;

      const exists = this.queryAll<{ id: number }>(
        `SELECT id FROM users WHERE lower(email) = ? OR lower(username) = ?`,
        [email, username]
      )[0];
      if (exists) {
        return { ok: false, error: 'اسم المستخدم أو البريد مسجل بالفعل.' };
      }

      const passHash = hashPassword256(cleanPass);
      this.db.run(
        `INSERT INTO users (username, name, email, phone, avatar_url, password_hash, role, role_name_ar, plan, currency, is_active)
         VALUES (?, ?, ?, ?, '', ?, 'family_member', ?, 'free', 'ج.م', 1)`,
        [username, cleanName, email, cleanPhone, passHash, ROLE_LABELS_AR.family_member]
      );
      const id = this.queryAll<{ id: number }>(`SELECT last_insert_rowid() as id`)[0].id;
      this.db.run(
        `INSERT INTO financial_rls_policies (user_id, can_approve_ledger, can_disburse_treasury, can_view_secret_balances, can_manage_posting_rules, max_disbursement_limit)
         VALUES (?, 0, 1, 1, 0, 0)`,
        [id]
      );
      this.seedUserDefaults(id, cleanName, 'free', false);
      this.db.run(
        `INSERT OR REPLACE INTO user_settings (user_id, key, value) VALUES (?, 'user_phone', ?)`,
        [id, cleanPhone]
      );
      this.logAudit(id, cleanName, 'family_member', 'REGISTER', 'auth', `إنشاء حساب جديد (${email} • ${cleanPhone})`);
      this.bumpRevision();
      this.save();

      return this.login(email, cleanPass);
    } catch (e) {
      return {
        ok: false,
        error: e instanceof Error ? e.message : 'تعذر إنشاء الحساب الجديد.',
      };
    }
  }

  /** Stateless login verification for Mobile clients connecting via Tailscale (does NOT overwrite PC's currentUser). */
  verifyCredentialsStateless(identifier: string, password: string): { ok: boolean; user?: SessionUser; error?: string } {
    const prev = this.currentUser;
    try {
      return this.login(identifier, password);
    } finally {
      this.currentUser = prev;
    }
  }

  logout(): { ok: boolean } {
    if (this.currentUser) {
      this.logAudit(
        this.currentUser.id,
        this.currentUser.name,
        this.currentUser.role,
        'LOGOUT',
        'auth',
        'تسجيل خروج'
      );
      this.save();
    }
    this.currentUser = null;
    return { ok: true };
  }

  // ==================== ADMIN RBAC + FINANCIAL RLS ====================
  adminListUsers() {
    this.requireSuperAdmin();
    const users = this.queryAll<SessionUser & { allowed_modules?: string }>(
      `SELECT id, username, name, email, avatar_url, role, role_name_ar, plan, currency, allowed_modules, is_active, is_locked, failed_attempts, lock_until, created_at FROM users ORDER BY id ASC`
    );
    const policies = this.queryAll<FinancialRlsPolicy>(`SELECT * FROM financial_rls_policies`);
    const polMap = new Map(policies.map((p) => [p.user_id, p]));
    return users.map((u) => ({ ...u, rls_policy: polMap.get(u.id) }));
  }

  adminCreateUser(data: {
    name: string;
    username?: string;
    email?: string;
    avatar_url?: string;
    password: string;
    role: UserRole;
    plan: 'free' | 'pro';
    max_disbursement_limit?: number;
  }) {
    const adminId = this.requireSuperAdmin();
    const rawUser = (data.username || data.email || data.name).trim().toLowerCase();
    const cleanEmail = (data.email && data.email.trim())
      ? data.email.trim().toLowerCase()
      : `${rawUser.replace(/\s+/g, '_')}@aurex.local`;
    const cleanUsername = (data.username && data.username.trim())
      ? data.username.trim().toLowerCase()
      : rawUser.split('@')[0];

    const exists = this.queryAll<{ id: number }>(
      `SELECT id FROM users WHERE lower(email) = ? OR lower(username) = ?`,
      [cleanEmail, cleanUsername]
    )[0];
    if (exists) throw new Error('اسم المستخدم أو البريد مستخدم بالفعل.');
    const hash = hashPassword256(data.password);
    this.db.run(
      `INSERT INTO users (username, name, email, avatar_url, password_hash, role, role_name_ar, plan, currency, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ج.م', 1)`,
      [
        cleanUsername,
        data.name.trim(),
        cleanEmail,
        data.avatar_url || '',
        hash,
        data.role,
        ROLE_LABELS_AR[data.role],
        data.plan,
      ]
    );
    const newId = this.queryAll<{ id: number }>(`SELECT last_insert_rowid() as id`)[0].id;
    const isMgr = data.role === 'super_admin' || data.role === 'financial_manager' ? 1 : 0;
    this.db.run(
      `INSERT INTO financial_rls_policies (user_id, can_approve_ledger, can_disburse_treasury, can_view_secret_balances, can_manage_posting_rules, max_disbursement_limit)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        newId,
        isMgr,
        data.role === 'viewer' ? 0 : 1,
        isMgr || (data.role !== 'viewer' ? 1 : 0),
        isMgr,
        data.max_disbursement_limit || 0,
      ]
    );
    this.seedUserDefaults(newId, data.name.trim(), data.plan, false);
    this.logAudit(
      adminId,
      this.currentUser!.name,
      this.currentUser!.role,
      'ADMIN_CREATE_USER',
      'users',
      `إنشاء حساب ${cleanEmail} (${data.role}/${data.plan})`
    );
    this.save();
    return this.adminListUsers();
  }

  adminUpdateUser(
    targetUserId: number,
    patch: {
      name?: string;
      username?: string;
      email?: string;
      avatar_url?: string;
      password?: string;
      role?: UserRole;
      plan?: 'free' | 'pro';
      is_active?: number;
      unlock?: boolean;
      allowed_modules?: string[];
      rls_policy?: Partial<FinancialRlsPolicy>;
    }
  ) {
    const adminId = this.requireSuperAdmin();
    if (patch.name) {
      this.db.run(`UPDATE users SET name = ? WHERE id = ?`, [patch.name.trim(), targetUserId]);
    }
    if (patch.username) {
      this.db.run(`UPDATE users SET username = ? WHERE id = ?`, [patch.username.trim().toLowerCase(), targetUserId]);
    }
    if (patch.email) {
      this.db.run(`UPDATE users SET email = ? WHERE id = ?`, [patch.email.trim().toLowerCase(), targetUserId]);
    }
    if (typeof patch.avatar_url === 'string') {
      this.db.run(`UPDATE users SET avatar_url = ? WHERE id = ?`, [patch.avatar_url, targetUserId]);
    }
    if (patch.password && patch.password.trim().length >= 1) {
      const cleanPw = normalizeDigits(patch.password).trim();
      const hash = hashPassword256(cleanPw);
      this.db.run(`UPDATE users SET password_hash = ? WHERE id = ?`, [hash, targetUserId]);
      if (targetUserId === 1) {
        this.db.run(`INSERT OR REPLACE INTO user_settings (user_id, key, value) VALUES (1, 'sa_custom_pw_v24', ?)`, [
          cleanPw === '1' ? '' : '1',
        ]);
      }
    }
    if (patch.role) {
      this.db.run(`UPDATE users SET role = ?, role_name_ar = ? WHERE id = ?`, [
        patch.role,
        ROLE_LABELS_AR[patch.role],
        targetUserId,
      ]);
    }
    if (patch.plan) {
      this.db.run(`UPDATE users SET plan = ? WHERE id = ?`, [patch.plan, targetUserId]);
      this.db.run(`INSERT OR REPLACE INTO user_settings (user_id, key, value) VALUES (?, 'plan', ?)`, [
        targetUserId,
        patch.plan,
      ]);
    }
    if (typeof patch.is_active === 'number') {
      this.db.run(`UPDATE users SET is_active = ? WHERE id = ?`, [patch.is_active, targetUserId]);
    }
    if (patch.allowed_modules) {
      this.db.run(`UPDATE users SET allowed_modules = ? WHERE id = ?`, [
        JSON.stringify(patch.allowed_modules),
        targetUserId,
      ]);
    }
    if (patch.unlock) {
      this.db.run(`UPDATE users SET is_locked = 0, failed_attempts = 0, lock_until = NULL WHERE id = ?`, [
        targetUserId,
      ]);
    }
    if (patch.rls_policy) {
      const cur = this.queryAll<FinancialRlsPolicy>(
        `SELECT * FROM financial_rls_policies WHERE user_id = ?`,
        [targetUserId]
      )[0];
      if (cur) {
        const next = { ...cur, ...patch.rls_policy };
        this.db.run(
          `UPDATE financial_rls_policies
           SET can_approve_ledger = ?, can_disburse_treasury = ?, can_view_secret_balances = ?,
               can_manage_posting_rules = ?, max_disbursement_limit = ?
           WHERE user_id = ?`,
          [
            next.can_approve_ledger,
            next.can_disburse_treasury,
            next.can_view_secret_balances,
            next.can_manage_posting_rules,
            next.max_disbursement_limit,
            targetUserId,
          ]
        );
      }
    }
    this.logAudit(
      adminId,
      this.currentUser!.name,
      this.currentUser!.role,
      'ADMIN_UPDATE_USER',
      'users',
      `تعديل بيانات وصلاحيات المستخدم #${targetUserId}`
    );
    this.save();
    return this.adminListUsers();
  }

  adminDeleteUser(targetUserId: number) {
    const adminId = this.requireSuperAdmin();
    if (targetUserId === adminId || targetUserId === 1) {
      throw new Error('لا يمكن حذف حساب المدير الأعلى الأساسي أو حسابك الحالي.');
    }
    this.db.run(`DELETE FROM financial_rls_policies WHERE user_id = ?`, [targetUserId]);
    this.db.run(`DELETE FROM user_permissions WHERE user_id = ?`, [targetUserId]);
    this.db.run(`DELETE FROM user_settings WHERE user_id = ?`, [targetUserId]);
    this.db.run(`DELETE FROM users WHERE id = ?`, [targetUserId]);
    this.logAudit(
      adminId,
      this.currentUser!.name,
      this.currentUser!.role,
      'ADMIN_DELETE_USER',
      'users',
      `حذف حساب المستخدم #${targetUserId}`
    );
    this.save();
    return this.adminListUsers();
  }

  adminGetAuditLogs() {
    this.requireSuperAdmin();
    return this.queryAll(
      `SELECT a.id, a.user_id, u.email as user_email, a.actor_name, a.actor_role, a.action, a.module, a.details, a.created_at
       FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
       ORDER BY a.id DESC LIMIT 100`
    );
  }

  // ==================== INSTALL TOPOLOGY, SYNC DEVICES & SNAPSHOT ====================
  getInstallTopology(): InstallTopology {
    return this.queryAll<InstallTopology>(`SELECT * FROM install_topology WHERE id = 'local_host'`)[0];
  }

  updateInstallTopology(patch: Partial<InstallTopology>): InstallTopology {
    const uid = this.requireSuperAdmin();
    const cur = this.getInstallTopology();
    const next = { ...cur, ...patch };
    this.db.run(
      `UPDATE install_topology
       SET install_role = ?, master_ip = ?, tailscale_ip = ?, funnel_url = ?,
           sync_passkey = ?, cloud_snapshot_url = ?, onedrive_local_dir = ?, updated_at = datetime('now')
       WHERE id = 'local_host'`,
      [
        next.install_role,
        next.master_ip,
        next.tailscale_ip,
        next.funnel_url,
        next.sync_passkey,
        next.cloud_snapshot_url,
        next.onedrive_local_dir,
      ]
    );
    this.logAudit(
      uid,
      this.currentUser!.name,
      this.currentUser!.role,
      'TOPOLOGY_UPDATE',
      'sync',
      `تحديث إعدادات الربط والمزامنة (${next.install_role})`
    );
    this.save();
    return this.getInstallTopology();
  }

  getSyncDevices() {
    return this.queryAll(`SELECT * FROM sync_devices ORDER BY last_sync_at DESC`);
  }

  registerSyncDevice(dev: {
    device_name: string;
    platform: 'windows' | 'android' | 'ios_pwa' | 'web';
    ip_address?: string;
  }) {
    const id = 'dev_' + crypto.randomBytes(4).toString('hex');
    const code = 'AX-' + crypto.randomBytes(2).toString('hex').toUpperCase();
    this.db.run(
      `INSERT INTO sync_devices (id, device_name, device_code, platform, ip_address, pairing_status, connection_status, last_sync_at)
       VALUES (?, ?, ?, ?, ?, 'paired', 'online', datetime('now'))`,
      [id, dev.device_name, code, dev.platform, dev.ip_address || '']
    );
    this.save();
    return this.getSyncDevices();
  }

  deleteSyncDevice(id: string) {
    this.requireSuperAdmin();
    this.db.run(`DELETE FROM sync_devices WHERE id = ?`, [id]);
    this.save();
    return this.getSyncDevices();
  }

  // Full state snapshot for LAN/Tailscale Sync + AES-256-GCM OneDrive .axenc
  exportSyncStateBundle() {
    const topo = this.getInstallTopology();
    return {
      revision: topo?.sync_revision || 1,
      updatedAt: new Date().toISOString(),
      users: this.queryAll(
        `SELECT id, username, name, email, avatar_url, role, role_name_ar, plan, currency, is_active, is_locked FROM users WHERE is_active = 1`
      ),
      wallets: this.queryAll(`SELECT * FROM wallets`),
      transactions: this.queryAll(`SELECT * FROM transactions`),
      obligations: this.queryAll(`SELECT * FROM obligations`),
      budgets: this.queryAll(`SELECT * FROM budgets`),
      savings_goals: this.queryAll(`SELECT * FROM savings_goals`),
      investments: this.queryAll(`SELECT * FROM investments`),
      gameyat: this.queryAll(`SELECT * FROM gameyat`),
      personal_debts: this.queryAll(`SELECT * FROM personal_debts`),
      credit_cards: this.queryAll(`SELECT * FROM credit_cards`),
      credit_card_installments: this.queryAll(`SELECT * FROM credit_card_installments`),
      recurring_bills: this.queryAll(`SELECT * FROM recurring_bills`),
      deletedRecords: this.queryAll(`SELECT * FROM deleted_tombstones`),
    };
  }

  applySyncPush(incoming: {
    deletedRecords?: Array<{ collection_key: string; record_id: string }>;
    newTransactions?: Array<{
      sync_uid?: string;
      user_id?: number;
      actorName?: string;
      wallet_id?: number | null;
      type: string;
      amount: number;
      category: string;
      description: string;
      date: string;
      source?: string;
    }>;
    walletTransfers?: Array<{
      sync_uid?: string;
      fromId: number;
      toId: number;
      amount: number;
      date?: string;
    }>;
    walletBalanceAdjusts?: Array<{
      sync_uid?: string;
      walletId: number;
      amount: number;
      mode: 'set' | 'add';
    }>;
  }) {
    const allowedCollections = new Set([
      'wallets',
      'transactions',
      'obligations',
      'budgets',
      'savings_goals',
      'investments',
      'credit_cards',
      'credit_card_installments',
      'recurring_bills',
    ]);
    if (Array.isArray(incoming.deletedRecords)) {
      for (const del of incoming.deletedRecords) {
        if (allowedCollections.has(del.collection_key)) {
          this.db.run(`DELETE FROM ${del.collection_key} WHERE id = ?`, [del.record_id]);
          this.recordTombstone(del.collection_key, del.record_id);
        }
      }
    }
    if (Array.isArray(incoming.newTransactions)) {
      for (const tx of incoming.newTransactions) {
        const amt = Number(tx.amount) || 0;
        if (amt <= 0) continue;
        // Conflict-free deduplication by sync_uid!
        if (tx.sync_uid) {
          const dup = this.queryAll<{ id: number }>(
            `SELECT id FROM transactions WHERE sync_uid = ? LIMIT 1`,
            [tx.sync_uid]
          )[0];
          if (dup) continue;
        }
        const uid = Number(tx.user_id) || 1;
        let walletId = tx.wallet_id ?? null;
        if (!walletId) {
          const def = this.queryAll<{ id: number }>(
            `SELECT id FROM wallets WHERE user_id = ? ORDER BY is_default DESC, id ASC LIMIT 1`,
            [uid]
          )[0];
          if (def) walletId = def.id;
        }
        const desc = tx.actorName ? `[${tx.actorName}] ${tx.description || ''}`.trim() : tx.description || '';
        this.db.run(
          `INSERT INTO transactions (user_id, wallet_id, type, amount, category, description, date, source, sync_uid) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            uid,
            walletId,
            tx.type === 'income' ? 'income' : 'expense',
            amt,
            tx.category || 'other_expense',
            desc,
            tx.date || new Date().toISOString().slice(0, 10),
            tx.source || 'manual',
            tx.sync_uid || '',
          ]
        );
        if (walletId && tx.category !== 'transfer') {
          const delta = tx.type === 'income' ? amt : -amt;
          this.db.run(`UPDATE wallets SET balance = balance + ? WHERE id = ?`, [delta, walletId]);
        }
      }
    }
    if (Array.isArray(incoming.walletTransfers)) {
      for (const tr of incoming.walletTransfers) {
        if (!tr.fromId || !tr.toId || tr.fromId === tr.toId || !(tr.amount > 0)) continue;
        if (tr.sync_uid) {
          const dup = this.queryAll<{ id: number }>(
            `SELECT id FROM transactions WHERE sync_uid = ? LIMIT 1`,
            [tr.sync_uid]
          )[0];
          if (dup) continue;
        }
        const fromW = this.queryAll<{ name: string }>(`SELECT name FROM wallets WHERE id = ?`, [tr.fromId])[0];
        const toW = this.queryAll<{ name: string }>(`SELECT name FROM wallets WHERE id = ?`, [tr.toId])[0];
        this.db.run(`UPDATE wallets SET balance = balance - ? WHERE id = ?`, [tr.amount, tr.fromId]);
        this.db.run(`UPDATE wallets SET balance = balance + ? WHERE id = ?`, [tr.amount, tr.toId]);
        this.db.run(
          `INSERT INTO transactions (user_id, wallet_id, type, amount, category, description, date, source, sync_uid) VALUES (1, ?, 'expense', ?, 'transfer', ?, ?, 'transfer', ?)`,
          [
            tr.fromId,
            tr.amount,
            `تحويل من (${fromW?.name || '#' + tr.fromId}) إلى (${toW?.name || '#' + tr.toId})`,
            tr.date || new Date().toISOString().slice(0, 10),
            tr.sync_uid || '',
          ]
        );
      }
    }
    if (Array.isArray(incoming.walletBalanceAdjusts)) {
      for (const adj of incoming.walletBalanceAdjusts) {
        if (!adj.walletId) continue;
        if (adj.mode === 'add') {
          this.db.run(`UPDATE wallets SET balance = balance + ? WHERE id = ?`, [adj.amount, adj.walletId]);
        } else {
          this.db.run(`UPDATE wallets SET balance = ? WHERE id = ?`, [adj.amount, adj.walletId]);
        }
      }
    }
    this.bumpRevision();
    this.save();
    return this.exportSyncStateBundle();
  }

  // ==================== RLS-PROTECTED USER DATA ====================
  getWallets() {
    const uid = this.requireAuth();
    return this.queryAll(`SELECT * FROM wallets WHERE user_id = ? ORDER BY is_default DESC, id ASC`, [uid]);
  }

  addWallet(w: { name: string; wallet_type: string; balance: number; color: string }) {
    const uid = this.requireAuth();
    this.db.run(
      `INSERT INTO wallets (user_id, name, wallet_type, balance, color, is_default) VALUES (?, ?, ?, ?, ?, 0)`,
      [uid, w.name, w.wallet_type, w.balance || 0, w.color || '#f59e0b']
    );
    this.bumpRevision();
    this.save();
    return this.getWallets();
  }

  transferWallet(fromId: number, toId: number, amount: number, customNote?: string) {
    const uid = this.requireAuth();
    if (fromId === toId || amount <= 0) return this.getWallets();
    const fromW = this.queryAll<{ name: string }>(`SELECT name FROM wallets WHERE id = ? AND user_id = ?`, [fromId, uid])[0];
    const toW = this.queryAll<{ name: string }>(`SELECT name FROM wallets WHERE id = ? AND user_id = ?`, [toId, uid])[0];
    this.db.run(`UPDATE wallets SET balance = balance - ? WHERE id = ? AND user_id = ?`, [amount, fromId, uid]);
    this.db.run(`UPDATE wallets SET balance = balance + ? WHERE id = ? AND user_id = ?`, [amount, toId, uid]);
    const desc =
      customNote?.trim() ||
      `تحويل من (${fromW?.name || '#' + fromId}) إلى (${toW?.name || '#' + toId})`;
    this.db.run(
      `INSERT INTO transactions (user_id, wallet_id, type, amount, category, description, date, source, sync_uid)
       VALUES (?, ?, 'expense', ?, 'transfer', ?, ?, 'transfer', ?)`,
      [uid, fromId, amount, desc, new Date().toISOString().slice(0, 10), `tr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`]
    );
    this.bumpRevision();
    this.save();
    return this.getWallets();
  }

  updateWalletBalance(id: number, amount: number, mode: 'set' | 'add') {
    const uid = this.requireAuth();
    if (mode === 'add') {
      this.db.run(`UPDATE wallets SET balance = balance + ? WHERE id = ? AND user_id = ?`, [amount, id, uid]);
    } else {
      this.db.run(`UPDATE wallets SET balance = ? WHERE id = ? AND user_id = ?`, [amount, id, uid]);
    }
    this.bumpRevision();
    this.save();
    return this.getWallets();
  }

  deleteWallet(id: number) {
    const uid = this.requireAuth();
    this.db.run(`DELETE FROM wallets WHERE id = ? AND user_id = ?`, [id, uid]);
    this.recordTombstone('wallets', id);
    this.bumpRevision();
    this.save();
    return { deleted: true };
  }

  getObligations() {
    const uid = this.requireAuth();
    return this.queryAll(`SELECT * FROM obligations WHERE user_id = ? ORDER BY status ASC, due_date ASC`, [uid]);
  }

  addObligation(o: {
    title: string;
    obligation_type: string;
    amount: number;
    due_date: string;
    person_or_entity: string;
    remaining_months: number;
    notes: string;
  }) {
    const uid = this.requireAuth();
    this.db.run(
      `INSERT INTO obligations (user_id, title, obligation_type, amount, due_date, person_or_entity, remaining_months, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      [uid, o.title, o.obligation_type, o.amount, o.due_date, o.person_or_entity || '', o.remaining_months || 1, o.notes || '']
    );
    this.bumpRevision();
    this.save();
    return this.getObligations();
  }

  markObligationPaid(id: number) {
    const uid = this.requireAuth();
    const row = this.queryAll<{
      id: number;
      title: string;
      obligation_type: string;
      amount: number;
      remaining_months: number;
    }>(`SELECT * FROM obligations WHERE id = ? AND user_id = ?`, [id, uid])[0];

    if (row) {
      if (row.remaining_months > 1) {
        const nextDue = new Date();
        nextDue.setMonth(nextDue.getMonth() + 1);
        this.db.run(
          `UPDATE obligations SET remaining_months = remaining_months - 1, due_date = ? WHERE id = ? AND user_id = ?`,
          [nextDue.toISOString().slice(0, 10), id, uid]
        );
      } else {
        this.db.run(`UPDATE obligations SET status = 'paid', remaining_months = 0 WHERE id = ? AND user_id = ?`, [
          id,
          uid,
        ]);
      }

      const txType = row.obligation_type === 'owed_to_me' ? 'income' : 'expense';
      const txCat = row.obligation_type === 'owed_to_me' ? 'other_income' : 'installments';
      this.addTransaction({
        type: txType,
        amount: row.amount,
        category: txCat,
        description: `سداد: ${row.title}`,
        date: new Date().toISOString().slice(0, 10),
        source: 'obligation',
      });
    }
    this.bumpRevision();
    this.save();
    return this.getObligations();
  }

  deleteObligation(id: number) {
    const uid = this.requireAuth();
    this.db.run(`DELETE FROM obligations WHERE id = ? AND user_id = ?`, [id, uid]);
    this.recordTombstone('obligations', id);
    this.bumpRevision();
    this.save();
    return { deleted: true };
  }

  getTransactions() {
    const uid = this.requireAuth();
    return this.queryAll(`SELECT * FROM transactions WHERE user_id = ? ORDER BY date DESC, id DESC`, [uid]);
  }

  addTransaction(tx: {
    wallet_id?: number | null;
    type: string;
    amount: number;
    category: string;
    description: string;
    date: string;
    source: string;
  }) {
    const uid = this.requireAuth();

    // Enforce Financial RLS Policy (can_disburse_treasury & max_disbursement_limit)
    const pol = this.queryAll<FinancialRlsPolicy>(
      `SELECT * FROM financial_rls_policies WHERE user_id = ?`,
      [uid]
    )[0];
    if (tx.type === 'expense' && pol) {
      if (!pol.can_disburse_treasury) {
        throw new Error('FINANCIAL_RLS_DENIED: ليس لديك صلاحية تسجيل مصروفات (can_disburse_treasury = 0)');
      }
      if (pol.max_disbursement_limit > 0 && tx.amount > pol.max_disbursement_limit) {
        throw new Error(
          `FINANCIAL_RLS_LIMIT: المبلغ (${tx.amount}) يتجاوز الحد الأقصى المسموح به لصرفك (${pol.max_disbursement_limit})`
        );
      }
    }

    let walletId = tx.wallet_id ?? null;
    if (!walletId) {
      const def = this.queryAll<{ id: number }>(
        `SELECT id FROM wallets WHERE user_id = ? ORDER BY is_default DESC, id ASC LIMIT 1`,
        [uid]
      )[0];
      if (def) walletId = def.id;
    }

    this.db.run(
      `INSERT INTO transactions (user_id, wallet_id, type, amount, category, description, date, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [uid, walletId, tx.type, tx.amount, tx.category, tx.description, tx.date, tx.source || 'manual']
    );

    if (walletId) {
      const delta = tx.type === 'income' ? tx.amount : -tx.amount;
      this.db.run(`UPDATE wallets SET balance = balance + ? WHERE id = ? AND user_id = ?`, [delta, walletId, uid]);
    }

    const idRow = this.queryAll<{ id: number }>(`SELECT last_insert_rowid() as id`)[0];
    this.bumpRevision();
    this.save();
    return this.queryAll(`SELECT * FROM transactions WHERE id = ? AND user_id = ?`, [idRow.id, uid])[0];
  }

  deleteTransaction(id: number) {
    const uid = this.requireAuth();
    const existing = this.queryAll<{ wallet_id: number | null; type: string; amount: number }>(
      `SELECT wallet_id, type, amount FROM transactions WHERE id = ? AND user_id = ?`,
      [id, uid]
    )[0];
    if (existing?.wallet_id) {
      const reverse = existing.type === 'income' ? -existing.amount : existing.amount;
      this.db.run(`UPDATE wallets SET balance = balance + ? WHERE id = ? AND user_id = ?`, [
        reverse,
        existing.wallet_id,
        uid,
      ]);
    }
    this.db.run(`DELETE FROM transactions WHERE id = ? AND user_id = ?`, [id, uid]);
    this.recordTombstone('transactions', id);
    this.bumpRevision();
    this.save();
    return { deleted: true };
  }

  getBudgets(month?: string) {
    const uid = this.requireAuth();
    if (month) {
      return this.queryAll(`SELECT * FROM budgets WHERE user_id = ? AND month = ? ORDER BY id ASC`, [uid, month]);
    }
    return this.queryAll(`SELECT * FROM budgets WHERE user_id = ? ORDER BY id ASC`, [uid]);
  }

  upsertBudget(b: { category: string; monthly_limit: number; alert_threshold: number; month: string }) {
    const uid = this.requireAuth();
    this.db.run(
      `INSERT INTO budgets (user_id, category, monthly_limit, alert_threshold, month)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id, category, month)
       DO UPDATE SET monthly_limit = excluded.monthly_limit, alert_threshold = excluded.alert_threshold`,
      [uid, b.category, b.monthly_limit, b.alert_threshold ?? 0.8, b.month]
    );
    this.bumpRevision();
    this.save();
    return this.getBudgets(b.month);
  }

  deleteBudget(id: number) {
    const uid = this.requireAuth();
    this.db.run(`DELETE FROM budgets WHERE id = ? AND user_id = ?`, [id, uid]);
    this.recordTombstone('budgets', id);
    this.bumpRevision();
    this.save();
    return { deleted: true };
  }

  getGoals() {
    const uid = this.requireAuth();
    // Show user's own goals + any shared family goals (is_shared = 1)!
    return this.queryAll(`SELECT * FROM savings_goals WHERE user_id = ? OR is_shared = 1 ORDER BY is_shared DESC, id ASC`, [uid]);
  }

  addGoal(g: {
    title: string;
    target_amount: number;
    current_amount: number;
    deadline: string;
    color: string;
    is_shared?: number;
  }) {
    const uid = this.requireAuth();
    const initialContribs =
      (g.current_amount || 0) > 0 && this.currentUser
        ? JSON.stringify([{ name: this.currentUser.name, amount: g.current_amount, date: new Date().toISOString().slice(0, 10) }])
        : '[]';
    this.db.run(
      `INSERT INTO savings_goals (user_id, title, target_amount, current_amount, deadline, color, is_shared, contributors_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [uid, g.title, g.target_amount, g.current_amount || 0, g.deadline, g.color || '#10b981', g.is_shared ? 1 : 0, initialContribs]
    );
    this.bumpRevision();
    this.save();
    return this.getGoals();
  }

  contributeGoal(id: number, amount: number, contributorName?: string) {
    this.requireAuth();
    const row = this.queryAll<{ contributors_json: string }>(
      `SELECT contributors_json FROM savings_goals WHERE id = ?`,
      [id]
    )[0];
    let list: Array<{ name: string; amount: number; date: string }> = [];
    try {
      list = JSON.parse(row?.contributors_json || '[]');
      if (!Array.isArray(list)) list = [];
    } catch {
      list = [];
    }
    const actor = contributorName?.trim() || this.currentUser?.name || 'عضو العائلة';
    list.push({ name: actor, amount, date: new Date().toISOString().slice(0, 10) });
    this.db.run(
      `UPDATE savings_goals SET current_amount = current_amount + ?, contributors_json = ? WHERE id = ?`,
      [amount, JSON.stringify(list), id]
    );
    this.bumpRevision();
    this.save();
    return this.getGoals();
  }

  deleteGoal(id: number) {
    const uid = this.requireAuth();
    this.db.run(`DELETE FROM savings_goals WHERE id = ? AND user_id = ?`, [id, uid]);
    this.recordTombstone('savings_goals', id);
    this.bumpRevision();
    this.save();
    return { deleted: true };
  }

  getInvestments() {
    const uid = this.requireAuth();
    return this.queryAll(`SELECT * FROM investments WHERE user_id = ? ORDER BY id DESC`, [uid]);
  }

  addInvestment(inv: {
    name: string;
    asset_type: string;
    quantity: number;
    buy_price: number;
    current_price: number;
    notes: string;
  }) {
    const uid = this.requireAuth();
    this.db.run(
      `INSERT INTO investments (user_id, name, asset_type, quantity, buy_price, current_price, notes) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [uid, inv.name, inv.asset_type, inv.quantity, inv.buy_price, inv.current_price, inv.notes || '']
    );
    this.bumpRevision();
    this.save();
    return this.getInvestments();
  }

  updateInvestmentPrice(id: number, current_price: number) {
    const uid = this.requireAuth();
    this.db.run(
      `UPDATE investments SET current_price = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?`,
      [current_price, id, uid]
    );
    this.bumpRevision();
    this.save();
    return this.getInvestments();
  }

  deleteInvestment(id: number) {
    const uid = this.requireAuth();
    this.db.run(`DELETE FROM investments WHERE id = ? AND user_id = ?`, [id, uid]);
    this.recordTombstone('investments', id);
    this.bumpRevision();
    this.save();
    return { deleted: true };
  }

  getChatMessages() {
    const uid = this.requireAuth();
    return this.queryAll(`SELECT * FROM chat_messages WHERE user_id = ? ORDER BY id ASC`, [uid]);
  }

  addChatMessage(role: 'user' | 'assistant', content: string) {
    const uid = this.requireAuth();
    this.db.run(`INSERT INTO chat_messages (user_id, role, content) VALUES (?, ?, ?)`, [uid, role, content]);
    this.save();
    return this.getChatMessages();
  }

  clearChat() {
    const uid = this.requireAuth();
    this.db.run(`DELETE FROM chat_messages WHERE user_id = ?`, [uid]);
    this.db.run(
      `INSERT INTO chat_messages (user_id, role, content) VALUES (?, 'assistant', 'تم مسح المحادثة. كيف أقدر أساعدك مالياً النهاردة؟')`,
      [uid]
    );
    this.save();
    return this.getChatMessages();
  }

  getSettings(): Record<string, string> {
    const uid = this.requireAuth();
    const rows = this.queryAll<{ key: string; value: string }>(
      `SELECT key, value FROM user_settings WHERE user_id = ?`,
      [uid]
    );
    const result: Record<string, string> = {};
    for (const r of rows) {
      result[r.key] = r.value;
    }
    if (this.currentUser) {
      result.user_name = result.user_name || this.currentUser.name;
      result.plan = this.currentUser.plan;
    }
    return result;
  }

  updateSettings(patch: Record<string, string | number>) {
    const uid = this.requireAuth();
    for (const [k, v] of Object.entries(patch)) {
      this.db.run(`INSERT OR REPLACE INTO user_settings (user_id, key, value) VALUES (?, ?, ?)`, [
        uid,
        k,
        String(v),
      ]);
    }
    if (patch.plan && this.currentUser) {
      this.db.run(`UPDATE users SET plan = ? WHERE id = ?`, [String(patch.plan), uid]);
      this.currentUser.plan = String(patch.plan) as 'free' | 'pro';
    }
    if (patch.user_name && this.currentUser) {
      this.db.run(`UPDATE users SET name = ? WHERE id = ?`, [String(patch.user_name), uid]);
      this.currentUser.name = String(patch.user_name);
    }
    if (patch.currency && this.currentUser) {
      this.db.run(`UPDATE users SET currency = ? WHERE id = ?`, [String(patch.currency), uid]);
      this.currentUser.currency = String(patch.currency);
    }
    this.save();
    return this.getSettings();
  }

  /**
   * Salary Payday Auto-Deposit (runs for ALL users, even if nobody is logged in):
   * When today >= salary_day of the month and this month's salary wasn't deposited yet,
   * inserts an income transaction (category salary) into the chosen wallet and bumps its balance.
   */
  processSalaryAutoDeposits(): { deposited: Array<{ userId: number; amount: number; walletId: number }> } {
    const deposited: Array<{ userId: number; amount: number; walletId: number }> = [];
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const lastDayOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();

    const users = this.queryAll<{ id: number; name: string; role: string }>(
      `SELECT id, name, role FROM users WHERE is_active = 1`
    );
    for (const u of users) {
      const rows = this.queryAll<{ key: string; value: string }>(
        `SELECT key, value FROM user_settings WHERE user_id = ? AND key IN ('salary_auto_deposit','salary_day','salary_wallet_id','salary_last_deposit','monthly_income_goal')`,
        [u.id]
      );
      const s: Record<string, string> = {};
      for (const r of rows) s[r.key] = r.value;
      if (s.salary_auto_deposit !== '1' && s.salary_auto_deposit !== 'true') continue;
      if (s.salary_last_deposit === ym) continue;
      const amount = Number(s.monthly_income_goal) || 0;
      if (amount <= 0) continue;
      const day = Math.min(Math.max(1, Number(s.salary_day) || 1), lastDayOfMonth);
      if (now.getDate() < day) continue;

      let walletId = Number(s.salary_wallet_id) || 0;
      const owned = walletId
        ? this.queryAll<{ id: number }>(`SELECT id FROM wallets WHERE id = ? AND user_id = ?`, [walletId, u.id])[0]
        : undefined;
      if (!owned) {
        const def = this.queryAll<{ id: number }>(
          `SELECT id FROM wallets WHERE user_id = ? ORDER BY is_default DESC, id ASC LIMIT 1`,
          [u.id]
        )[0];
        if (!def) continue;
        walletId = def.id;
      }

      const payDate = `${ym}-${String(day).padStart(2, '0')}`;
      this.db.run(
        `INSERT INTO transactions (user_id, wallet_id, type, amount, category, description, date, source) VALUES (?, ?, 'income', ?, 'salary', ?, ?, 'salary_auto')`,
        [u.id, walletId, amount, `إيداع المرتب التلقائي — شهر ${ym}`, payDate]
      );
      this.db.run(`UPDATE wallets SET balance = balance + ? WHERE id = ? AND user_id = ?`, [amount, walletId, u.id]);
      this.db.run(
        `INSERT OR REPLACE INTO user_settings (user_id, key, value) VALUES (?, 'salary_last_deposit', ?)`,
        [u.id, ym]
      );
      this.logAudit(u.id, u.name, u.role, 'SALARY_AUTO_DEPOSIT', 'finance', `إيداع مرتب ${amount} في المحفظة #${walletId} (${ym})`);
      deposited.push({ userId: u.id, amount, walletId });
    }
    if (deposited.length) {
      this.bumpRevision();
      this.save();
    }
    return { deposited };
  }

  /** Manual "deposit this month's salary now" for the logged-in user. */
  depositSalaryNow(): { ok: boolean; error?: string } {
    const uid = this.requireAuth();
    const s = this.getSettings();
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    if (s.salary_last_deposit === ym) return { ok: false, error: 'تم إيداع مرتب هذا الشهر بالفعل.' };
    const amount = Number(s.monthly_income_goal) || 0;
    if (amount <= 0) return { ok: false, error: 'حدد قيمة المرتب أولاً.' };
    const walletId = Number(s.salary_wallet_id) || null;
    this.addTransaction({
      wallet_id: walletId,
      type: 'income',
      amount,
      category: 'salary',
      description: `إيداع المرتب — شهر ${ym}`,
      date: now.toISOString().slice(0, 10),
      source: 'salary_auto',
    });
    this.db.run(`INSERT OR REPLACE INTO user_settings (user_id, key, value) VALUES (?, 'salary_last_deposit', ?)`, [uid, ym]);
    this.save();
    return { ok: true };
  }

  // ==================== EGYPTIAN GAMEYAT, PERSONAL DEBTS, CREDIT CARDS & RECURRING BILLS ====================
  getGameyat() {
    const uid = this.requireAuth();
    return this.queryAll(`SELECT * FROM gameyat WHERE user_id = ? ORDER BY id DESC`, [uid]);
  }

  addGameya(g: {
    title: string;
    organizer: string;
    monthly_amount: number;
    total_months: number;
    paid_months?: number;
    payout_month: number;
    start_ym: string;
    wallet_id?: number | null;
    notes?: string;
  }) {
    const uid = this.requireAuth();
    this.db.run(
      `INSERT INTO gameyat (user_id, title, organizer, monthly_amount, total_months, paid_months, payout_month, start_ym, wallet_id, payout_received, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      [
        uid,
        g.title,
        g.organizer || '',
        g.monthly_amount,
        g.total_months,
        g.paid_months || 0,
        g.payout_month,
        g.start_ym,
        g.wallet_id ?? null,
        g.notes || '',
      ]
    );
    this.bumpRevision();
    this.save();
    return this.getGameyat();
  }

  payGameyaMonth(id: number) {
    const uid = this.requireAuth();
    const row = this.queryAll<{
      id: number;
      title: string;
      monthly_amount: number;
      total_months: number;
      paid_months: number;
      wallet_id: number | null;
    }>(`SELECT * FROM gameyat WHERE id = ? AND user_id = ?`, [id, uid])[0];
    if (row && row.paid_months < row.total_months) {
      const nextPaid = row.paid_months + 1;
      this.db.run(`UPDATE gameyat SET paid_months = ? WHERE id = ? AND user_id = ?`, [nextPaid, id, uid]);
      this.addTransaction({
        wallet_id: row.wallet_id,
        type: 'expense',
        amount: row.monthly_amount,
        category: 'installments',
        description: `قسط جمعية (${nextPaid}/${row.total_months}): ${row.title}`,
        date: new Date().toISOString().slice(0, 10),
        source: 'obligation',
      });
    }
    this.bumpRevision();
    this.save();
    return this.getGameyat();
  }

  receiveGameyaPayout(id: number, targetWalletId?: number) {
    const uid = this.requireAuth();
    const row = this.queryAll<{
      id: number;
      title: string;
      monthly_amount: number;
      total_months: number;
      payout_received: number;
      wallet_id: number | null;
    }>(`SELECT * FROM gameyat WHERE id = ? AND user_id = ?`, [id, uid])[0];
    if (row && !row.payout_received) {
      const totalPot = row.monthly_amount * row.total_months;
      const wid = targetWalletId || row.wallet_id;
      this.db.run(`UPDATE gameyat SET payout_received = 1 WHERE id = ? AND user_id = ?`, [id, uid]);
      this.addTransaction({
        wallet_id: wid,
        type: 'income',
        amount: totalPot,
        category: 'other_income',
        description: `قبض جمعية بالكامل: ${row.title}`,
        date: new Date().toISOString().slice(0, 10),
        source: 'obligation',
      });
    }
    this.bumpRevision();
    this.save();
    return this.getGameyat();
  }

  deleteGameya(id: number) {
    const uid = this.requireAuth();
    this.db.run(`DELETE FROM gameyat WHERE id = ? AND user_id = ?`, [id, uid]);
    this.recordTombstone('gameyat', id);
    this.bumpRevision();
    this.save();
    return { deleted: true };
  }

  getPersonalDebts() {
    const uid = this.requireAuth();
    return this.queryAll(`SELECT * FROM personal_debts WHERE user_id = ? ORDER BY status ASC, id DESC`, [uid]);
  }

  addPersonalDebt(d: {
    direction: 'owed_to_me' | 'owed_by_me';
    person_name: string;
    phone?: string;
    total_amount: number;
    due_date?: string;
    wallet_id?: number | null;
    recordNowInWallet?: boolean;
    notes?: string;
  }) {
    const uid = this.requireAuth();
    this.db.run(
      `INSERT INTO personal_debts (user_id, direction, person_name, phone, total_amount, paid_amount, due_date, wallet_id, status, notes)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?, 'open', ?)`,
      [
        uid,
        d.direction,
        d.person_name,
        d.phone || '',
        d.total_amount,
        d.due_date || '',
        d.wallet_id ?? null,
        d.notes || '',
      ]
    );
    if (d.recordNowInWallet && d.total_amount > 0) {
      // Lending out = expense from wallet; borrowing in = income to wallet
      this.addTransaction({
        wallet_id: d.wallet_id ?? null,
        type: d.direction === 'owed_to_me' ? 'expense' : 'income',
        amount: d.total_amount,
        category: d.direction === 'owed_to_me' ? 'other' : 'other_income',
        description: d.direction === 'owed_to_me' ? `سلّفت: ${d.person_name}` : `استلفت من: ${d.person_name}`,
        date: new Date().toISOString().slice(0, 10),
        source: 'manual',
      });
    }
    this.bumpRevision();
    this.save();
    return this.getPersonalDebts();
  }

  settlePersonalDebt(id: number, amount: number, walletId?: number | null) {
    const uid = this.requireAuth();
    const row = this.queryAll<{
      id: number;
      direction: 'owed_to_me' | 'owed_by_me';
      person_name: string;
      total_amount: number;
      paid_amount: number;
      wallet_id: number | null;
    }>(`SELECT * FROM personal_debts WHERE id = ? AND user_id = ?`, [id, uid])[0];
    if (row && amount > 0) {
      const pay = Math.min(amount, Math.max(0, row.total_amount - row.paid_amount));
      if (pay > 0) {
        const nextPaid = row.paid_amount + pay;
        const status = nextPaid >= row.total_amount ? 'settled' : 'open';
        this.db.run(`UPDATE personal_debts SET paid_amount = ?, status = ? WHERE id = ? AND user_id = ?`, [
          nextPaid,
          status,
          id,
          uid,
        ]);
        this.addTransaction({
          wallet_id: walletId ?? row.wallet_id,
          type: row.direction === 'owed_to_me' ? 'income' : 'expense',
          amount: pay,
          category: row.direction === 'owed_to_me' ? 'other_income' : 'installments',
          description:
            row.direction === 'owed_to_me'
              ? `استرداد سلفة من: ${row.person_name}`
              : `سداد سلفة إلى: ${row.person_name}`,
          date: new Date().toISOString().slice(0, 10),
          source: 'obligation',
        });
      }
    }
    this.bumpRevision();
    this.save();
    return this.getPersonalDebts();
  }

  deletePersonalDebt(id: number) {
    const uid = this.requireAuth();
    this.db.run(`DELETE FROM personal_debts WHERE id = ? AND user_id = ?`, [id, uid]);
    this.recordTombstone('personal_debts', id);
    this.bumpRevision();
    this.save();
    return { deleted: true };
  }

  getCreditCards() {
    const uid = this.requireAuth();
    return this.queryAll(`SELECT * FROM credit_cards WHERE user_id = ? ORDER BY id DESC`, [uid]);
  }

  addCreditCard(c: {
    name: string;
    provider: string;
    credit_limit: number;
    used_amount: number;
    statement_day: number;
    grace_days: number;
    wallet_id?: number | null;
    notes?: string;
  }) {
    const uid = this.requireAuth();
    this.db.run(
      `INSERT INTO credit_cards (user_id, name, provider, credit_limit, used_amount, statement_day, grace_days, wallet_id, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        uid,
        c.name,
        c.provider || 'bank_card',
        c.credit_limit || 0,
        c.used_amount || 0,
        c.statement_day || 25,
        c.grace_days || 55,
        c.wallet_id ?? null,
        c.notes || '',
      ]
    );
    this.bumpRevision();
    this.save();
    return this.getCreditCards();
  }

  chargeCreditCard(id: number, amount: number, description: string) {
    const uid = this.requireAuth();
    if (amount > 0) {
      this.db.run(`UPDATE credit_cards SET used_amount = used_amount + ? WHERE id = ? AND user_id = ?`, [
        amount,
        id,
        uid,
      ]);
      // Record spending without deducting cash wallet (since it's on credit)
      this.db.run(
        `INSERT INTO transactions (user_id, wallet_id, type, amount, category, description, date, source) VALUES (?, NULL, 'expense', ?, 'shopping', ?, ?, 'manual')`,
        [uid, amount, description || 'مشتريات بكارت الائتمان', new Date().toISOString().slice(0, 10)]
      );
    }
    this.bumpRevision();
    this.save();
    return this.getCreditCards();
  }

  payCreditCard(id: number, amount: number, walletId?: number | null) {
    const uid = this.requireAuth();
    const card = this.queryAll<{ name: string; used_amount: number; wallet_id: number | null }>(
      `SELECT name, used_amount, wallet_id FROM credit_cards WHERE id = ? AND user_id = ?`,
      [id, uid]
    )[0];
    if (card && amount > 0) {
      const pay = Math.min(amount, card.used_amount);
      this.db.run(`UPDATE credit_cards SET used_amount = MAX(0, used_amount - ?) WHERE id = ? AND user_id = ?`, [
        pay,
        id,
        uid,
      ]);
      const wid = walletId ?? card.wallet_id;
      if (wid) {
        this.db.run(`UPDATE wallets SET balance = balance - ? WHERE id = ? AND user_id = ?`, [pay, wid, uid]);
      }
    }
    this.bumpRevision();
    this.save();
    return this.getCreditCards();
  }

  deleteCreditCard(id: number) {
    const uid = this.requireAuth();
    this.db.run(`DELETE FROM credit_card_installments WHERE card_id = ? AND user_id = ?`, [id, uid]);
    this.db.run(`DELETE FROM credit_cards WHERE id = ? AND user_id = ?`, [id, uid]);
    this.recordTombstone('credit_cards', id);
    this.bumpRevision();
    this.save();
    return { deleted: true };
  }

  getCardInstallments() {
    const uid = this.requireAuth();
    return this.queryAll(`SELECT * FROM credit_card_installments WHERE user_id = ? ORDER BY status ASC, id DESC`, [uid]);
  }

  addCardInstallment(inst: {
    card_id: number;
    title: string;
    monthly_amount: number;
    total_months: number;
    remaining_months?: number;
    source_wallet_id?: number | null;
    auto_on_payday?: boolean;
  }) {
    const uid = this.requireAuth();
    const totalM = Math.max(1, inst.total_months || 6);
    const remM = Math.max(1, inst.remaining_months ?? totalM);
    this.db.run(
      `INSERT INTO credit_card_installments (user_id, card_id, title, monthly_amount, total_months, remaining_months, source_wallet_id, auto_on_payday, last_paid_ym, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', 'active')`,
      [
        uid,
        inst.card_id,
        inst.title,
        inst.monthly_amount,
        totalM,
        remM,
        inst.source_wallet_id ?? null,
        inst.auto_on_payday === false ? 0 : 1,
      ]
    );
    this.bumpRevision();
    this.save();
    return this.getCardInstallments();
  }

  payCardInstallmentNow(id: number) {
    const uid = this.requireAuth();
    const row = this.queryAll<{
      id: number;
      card_id: number;
      title: string;
      monthly_amount: number;
      remaining_months: number;
      source_wallet_id: number | null;
      status: string;
    }>(`SELECT * FROM credit_card_installments WHERE id = ? AND user_id = ?`, [id, uid])[0];
    if (row && row.status === 'active' && row.remaining_months > 0) {
      const now = new Date();
      const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const card = this.queryAll<{ name: string; wallet_id: number | null }>(
        `SELECT name, wallet_id FROM credit_cards WHERE id = ? AND user_id = ?`,
        [row.card_id, uid]
      )[0];
      const srcWallet = row.source_wallet_id || card?.wallet_id || null;
      // 1) Deduct from primary account/wallet
      if (srcWallet) {
        this.db.run(`UPDATE wallets SET balance = balance - ? WHERE id = ? AND user_id = ?`, [
          row.monthly_amount,
          srcWallet,
          uid,
        ]);
      }
      // 2) Add back to credit card available balance (reduce used_amount)
      this.db.run(`UPDATE credit_cards SET used_amount = MAX(0, used_amount - ?) WHERE id = ? AND user_id = ?`, [
        row.monthly_amount,
        row.card_id,
        uid,
      ]);
      // 3) Decrement remaining months
      const nextRem = Math.max(0, row.remaining_months - 1);
      const nextStatus = nextRem === 0 ? 'completed' : 'active';
      this.db.run(
        `UPDATE credit_card_installments SET remaining_months = ?, last_paid_ym = ?, status = ? WHERE id = ? AND user_id = ?`,
        [nextRem, ym, nextStatus, id, uid]
      );
      // 4) Log transfer/installment entry
      this.db.run(
        `INSERT INTO transactions (user_id, wallet_id, type, amount, category, description, date, source, sync_uid)
         VALUES (?, ?, 'expense', ?, 'installments', ?, ?, 'obligation', ?)`,
        [
          uid,
          srcWallet,
          row.monthly_amount,
          `قسط كارت (${card?.name || 'ائتمان'}): ${row.title} — متبقي ${nextRem} شهر`,
          now.toISOString().slice(0, 10),
          `cci_${id}_${ym}`,
        ]
      );
    }
    this.bumpRevision();
    this.save();
    return this.getCardInstallments();
  }

  deleteCardInstallment(id: number) {
    const uid = this.requireAuth();
    this.db.run(`DELETE FROM credit_card_installments WHERE id = ? AND user_id = ?`, [id, uid]);
    this.recordTombstone('credit_card_installments', id);
    this.bumpRevision();
    this.save();
    return { deleted: true };
  }

  /** On each user's salary payday, auto-deducts active credit card installments from primary wallet and credits the card! */
  processCreditCardInstallmentsOnPayday(): number {
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const activeInsts = this.queryAll<{
      id: number;
      user_id: number;
      card_id: number;
      title: string;
      monthly_amount: number;
      remaining_months: number;
      source_wallet_id: number | null;
      last_paid_ym: string;
    }>(
      `SELECT * FROM credit_card_installments WHERE status = 'active' AND auto_on_payday = 1 AND remaining_months > 0 AND last_paid_ym != ?`,
      [ym]
    );

    let count = 0;
    for (const row of activeInsts) {
      const sDayRow = this.queryAll<{ value: string }>(
        `SELECT value FROM user_settings WHERE user_id = ? AND key = 'salary_day'`,
        [row.user_id]
      )[0];
      const salWalletRow = this.queryAll<{ value: string }>(
        `SELECT value FROM user_settings WHERE user_id = ? AND key = 'salary_wallet_id'`,
        [row.user_id]
      )[0];
      const payDay = Math.min(lastDay, Math.max(1, Number(sDayRow?.value) || 1));
      if (now.getDate() < payDay) continue;

      const card = this.queryAll<{ name: string; wallet_id: number | null }>(
        `SELECT name, wallet_id FROM credit_cards WHERE id = ?`,
        [row.card_id]
      )[0];
      const srcWallet = row.source_wallet_id || Number(salWalletRow?.value) || card?.wallet_id || null;
      if (srcWallet) {
        this.db.run(`UPDATE wallets SET balance = balance - ? WHERE id = ?`, [row.monthly_amount, srcWallet]);
      }
      this.db.run(`UPDATE credit_cards SET used_amount = MAX(0, used_amount - ?) WHERE id = ?`, [
        row.monthly_amount,
        row.card_id,
      ]);
      const nextRem = Math.max(0, row.remaining_months - 1);
      const nextStatus = nextRem === 0 ? 'completed' : 'active';
      this.db.run(
        `UPDATE credit_card_installments SET remaining_months = ?, last_paid_ym = ?, status = ? WHERE id = ?`,
        [nextRem, ym, nextStatus, row.id]
      );
      this.db.run(
        `INSERT INTO transactions (user_id, wallet_id, type, amount, category, description, date, source, sync_uid)
         VALUES (?, ?, 'expense', ?, 'installments', ?, ?, 'obligation', ?)`,
        [
          row.user_id,
          srcWallet,
          row.monthly_amount,
          `خصم تلقائي يوم المرتب — قسط كارت (${card?.name || 'ائتمان'}): ${row.title}`,
          `${ym}-${String(payDay).padStart(2, '0')}`,
          `cci_${row.id}_${ym}`,
        ]
      );
      count++;
    }
    if (count > 0) {
      this.bumpRevision();
      this.save();
    }
    return count;
  }

  getRecurringBills() {
    const uid = this.requireAuth();
    return this.queryAll(`SELECT * FROM recurring_bills WHERE user_id = ? ORDER BY bill_day ASC, id DESC`, [uid]);
  }

  addRecurringBill(b: {
    title: string;
    category: string;
    amount: number;
    bill_day: number;
    wallet_id?: number | null;
    notes?: string;
  }) {
    const uid = this.requireAuth();
    this.db.run(
      `INSERT INTO recurring_bills (user_id, title, category, amount, bill_day, wallet_id, is_active, last_paid_ym, notes)
       VALUES (?, ?, ?, ?, ?, ?, 1, '', ?)`,
      [uid, b.title, b.category || 'bills', b.amount, b.bill_day || 1, b.wallet_id ?? null, b.notes || '']
    );
    this.bumpRevision();
    this.save();
    return this.getRecurringBills();
  }

  toggleRecurringBill(id: number, isActive: boolean) {
    const uid = this.requireAuth();
    this.db.run(`UPDATE recurring_bills SET is_active = ? WHERE id = ? AND user_id = ?`, [isActive ? 1 : 0, id, uid]);
    this.bumpRevision();
    this.save();
    return this.getRecurringBills();
  }

  payRecurringBillNow(id: number) {
    const uid = this.requireAuth();
    const b = this.queryAll<{
      id: number;
      title: string;
      category: string;
      amount: number;
      wallet_id: number | null;
    }>(`SELECT * FROM recurring_bills WHERE id = ? AND user_id = ?`, [id, uid])[0];
    if (b) {
      const now = new Date();
      const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      this.db.run(`UPDATE recurring_bills SET last_paid_ym = ? WHERE id = ? AND user_id = ?`, [ym, id, uid]);
      this.addTransaction({
        wallet_id: b.wallet_id,
        type: 'expense',
        amount: b.amount,
        category: b.category || 'bills',
        description: `سداد فاتورة/اشتراك متكرر: ${b.title}`,
        date: now.toISOString().slice(0, 10),
        source: 'obligation',
      });
    }
    this.bumpRevision();
    this.save();
    return this.getRecurringBills();
  }

  deleteRecurringBill(id: number) {
    const uid = this.requireAuth();
    this.db.run(`DELETE FROM recurring_bills WHERE id = ? AND user_id = ?`, [id, uid]);
    this.recordTombstone('recurring_bills', id);
    this.bumpRevision();
    this.save();
    return { deleted: true };
  }

  /** Auto-deducts active recurring bills whose bill_day <= today and haven't been paid this month yet! */
  processRecurringBillsAutoDeduct(): number {
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const dueBills = this.queryAll<{
      id: number;
      user_id: number;
      title: string;
      category: string;
      amount: number;
      bill_day: number;
      wallet_id: number | null;
      last_paid_ym: string;
    }>(`SELECT * FROM recurring_bills WHERE is_active = 1 AND last_paid_ym != ?`, [ym]);

    let count = 0;
    for (const b of dueBills) {
      const day = Math.min(Math.max(1, b.bill_day || 1), lastDay);
      if (now.getDate() < day) continue;
      let wid = b.wallet_id;
      if (!wid) {
        const def = this.queryAll<{ id: number }>(
          `SELECT id FROM wallets WHERE user_id = ? ORDER BY is_default DESC, id ASC LIMIT 1`,
          [b.user_id]
        )[0];
        wid = def?.id ?? null;
      }
      const dateStr = `${ym}-${String(day).padStart(2, '0')}`;
      this.db.run(
        `INSERT INTO transactions (user_id, wallet_id, type, amount, category, description, date, source) VALUES (?, ?, 'expense', ?, ?, ?, ?, 'obligation')`,
        [b.user_id, wid, b.amount, b.category || 'bills', `خصم تلقائي لفاتورة متكررة: ${b.title}`, dateStr]
      );
      if (wid) {
        this.db.run(`UPDATE wallets SET balance = balance - ? WHERE id = ?`, [b.amount, wid]);
      }
      this.db.run(`UPDATE recurring_bills SET last_paid_ym = ? WHERE id = ?`, [ym, b.id]);
      count++;
    }
    if (count > 0) {
      this.bumpRevision();
      this.save();
    }
    return count;
  }

  resetAllData() {
    const uid = this.requireAuth();
    // NOTE: audit_logs is IMMUTABLE and NEVER purged!
    this.db.run(`DELETE FROM transactions WHERE user_id = ?`, [uid]);
    this.db.run(`DELETE FROM budgets WHERE user_id = ?`, [uid]);
    this.db.run(`DELETE FROM savings_goals WHERE user_id = ?`, [uid]);
    this.db.run(`DELETE FROM investments WHERE user_id = ?`, [uid]);
    this.db.run(`DELETE FROM obligations WHERE user_id = ?`, [uid]);
    this.db.run(`DELETE FROM chat_messages WHERE user_id = ?`, [uid]);
    this.db.run(`UPDATE wallets SET balance = 0 WHERE user_id = ?`, [uid]);
    this.db.run(
      `INSERT INTO chat_messages (user_id, role, content) VALUES (?, 'assistant', 'تم تصفير بيانات حسابك بنجاح! (سجل الأمان Audit Logs محفوظ ولا يُمسح).')`,
      [uid]
    );
    this.logAudit(
      uid,
      this.currentUser!.name,
      this.currentUser!.role,
      'RESET_USER_DATA',
      'security',
      'تصفير بيانات الحساب (مع الحفاظ على سجل التدقيق غير القابل للمسح)'
    );
    this.bumpRevision();
    this.save();
    return { reset: true };
  }
}
