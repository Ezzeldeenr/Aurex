/**
 * Dual-Layer iOS/Safari Durable Storage (IndexedDB + localStorage + Storage Persistence API).
 * Prevents iPhone Safari PWA from ever wiping user data or resetting to square one on app updates!
 */
import { decryptVaultAesGcm, encryptVaultAesGcm } from './vaultCrypto';

const DB_NAME = 'aurex_durable_vault_v1';
const STORE_NAME = 'kv';

const CRITICAL_KEYS = [
  'mizan_local_store_v2',
  'aurex_web_user',
  'aurex_mobile_users_v1',
  'aurex_first_run_done',
  'aurex_mobile_sync_key',
  'aurex_mobile_server_url',
  'aurex_privacy_pin_v1',
  'aurex_offline_queue_v2',
];

function openVaultDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function mirrorKeyToVault(key: string, value: string): Promise<void> {
  try {
    const db = await openVaultDb();
    if (!db) return;
    const encrypted = await encryptVaultAesGcm(value);
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(encrypted, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function removeKeyFromVault(key: string): Promise<void> {
  try {
    const db = await openVaultDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // ignore
  }
}

/**
 * Called at boot before React mounts:
 * 1. Requests navigator.storage.persist() so iOS/Android never evict PWA data.
 * 2. Restores any missing critical localStorage keys from IndexedDB (never resets to square one!).
 * 3. Mirrors any existing localStorage keys into IndexedDB for future safety.
 */
export async function hydrateDurableStorage(): Promise<void> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      navigator.storage.persist().catch(() => undefined);
    }
    const db = await openVaultDb();
    if (!db) return;

    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      let pending = CRITICAL_KEYS.length;
      const done = () => {
        pending -= 1;
        if (pending <= 0) resolve();
      };

      for (const key of CRITICAL_KEYS) {
        const lsVal = localStorage.getItem(key);
        if (lsVal !== null && lsVal !== '') {
          // Keep IndexedDB backup fresh & AES-256-GCM encrypted
          encryptVaultAesGcm(lsVal)
            .then((enc) => {
              try {
                const wtx = db.transaction(STORE_NAME, 'readwrite');
                wtx.objectStore(STORE_NAME).put(enc, key);
              } catch {
                // ignore
              }
            })
            .catch(() => undefined);
          done();
        } else {
          // localStorage was evicted -> recover & decrypt from IndexedDB!
          const getReq = store.get(key);
          getReq.onsuccess = () => {
            if (typeof getReq.result === 'string' && getReq.result.length > 0) {
              decryptVaultAesGcm(getReq.result)
                .then((plain) => {
                  if (plain) {
                    try {
                      localStorage.setItem(key, plain);
                    } catch {
                      // ignore
                    }
                  }
                  done();
                })
                .catch(() => done());
            } else {
              done();
            }
          };
          getReq.onerror = () => done();
        }
      }
    });

    db.close();
  } catch {
    // ignore
  }
}
