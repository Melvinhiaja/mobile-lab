const KEYS = {
  orders: 'kl_orders_v1',
  services: 'kl_services_v1',
  settings: 'kl_settings_v1',
  fbConfig: 'kl_firebase_config_v1',
};

const FIREBASE_VERSION = '11.6.1';

export const DEFAULT_SERVICES = [
  { id: 'svc-ckl', name: 'Cuci Kering Lipat', price: 7000, unit: 'kg', estHours: 48 },
  { id: 'svc-cks', name: 'Cuci Komplit Setrika', price: 9000, unit: 'kg', estHours: 48 },
  { id: 'svc-exp', name: 'Express Kilat', price: 14000, unit: 'kg', estHours: 12 },
  { id: 'svc-str', name: 'Setrika Saja', price: 6000, unit: 'kg', estHours: 24 },
  { id: 'svc-slm', name: 'Selimut / Bedcover', price: 25000, unit: 'pcs', estHours: 72 },
  { id: 'svc-spt', name: 'Cuci Sepatu', price: 30000, unit: 'pasang', estHours: 72 },
];

export const DEFAULT_SETTINGS = {
  storeName: 'Kasir Laundry',
  address: 'Jl. Contoh No. 1, Indonesia',
  phone: '',
  receiptFooter: 'Terima kasih sudah mencuci di sini!',
};

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

/**
 * Parses either strict JSON or a pasted JS `const firebaseConfig = { ... }` snippet
 * without using eval() or new Function().
 */
export function parseFirebaseConfig(input) {
  const trimmed = String(input || '').trim();
  if (!trimmed) throw new Error('Konfigurasi Firebase masih kosong.');

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('Format harus berupa objek JSON { "apiKey": "...", "projectId": "..." }.');
  }

  let body = trimmed.slice(firstBrace, lastBrace + 1);
  // Try strict JSON first
  let obj;
  try {
    obj = JSON.parse(body);
  } catch {
    // Convert common JS object literal syntax (unquoted keys, single quotes, trailing commas)
    body = body
      .replace(/\/\/.*$/gm, '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/'/g, '"')
      .replace(/([{,]\s*)([a-zA-Z0-9_]+)\s*:/g, '$1"$2":')
      .replace(/,\s*([}\]])/g, '$1');
    try {
      obj = JSON.parse(body);
    } catch {
      throw new Error('Gagal membaca firebaseConfig. Pastikan format JSON valid.');
    }
  }

  const required = ['apiKey', 'projectId', 'appId'];
  for (const field of required) {
    if (!obj[field] || typeof obj[field] !== 'string') {
      throw new Error(`Field "${field}" wajib ada di firebaseConfig.`);
    }
  }
  return obj;
}

class LaundryStore {
  constructor() {
    this.mode = 'local'; // 'local' | 'firebase'
    this.projectId = '';
    this.orders = readJSON(KEYS.orders, []);
    this.services = readJSON(KEYS.services, DEFAULT_SERVICES);
    this.settings = { ...DEFAULT_SETTINGS, ...readJSON(KEYS.settings, {}) };
    this.onChange = () => {};

    this.fb = null; // { db, fns }
    this.fbApp = null;
    this.unsubs = [];
  }

  emit() {
    this.orders.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    this.onChange({
      mode: this.mode,
      projectId: this.projectId,
      orders: this.orders,
      services: this.services,
      settings: this.settings,
    });
  }

  persistLocal() {
    writeJSON(KEYS.orders, this.orders);
    writeJSON(KEYS.services, this.services);
    writeJSON(KEYS.settings, this.settings);
  }

  getSavedFirebaseConfig() {
    return readJSON(KEYS.fbConfig, null);
  }

  async init(onChange) {
    this.onChange = onChange;
    if (!Array.isArray(this.services) || this.services.length === 0) {
      this.services = [...DEFAULT_SERVICES];
      writeJSON(KEYS.services, this.services);
    }
    this.emit();

    const savedCfg = this.getSavedFirebaseConfig();
    if (savedCfg) {
      try {
        await this.attachFirebase(savedCfg);
      } catch (err) {
        console.warn('Gagal menyambungkan Firebase tersimpan, tetap di mode lokal:', err);
        this.mode = 'local';
        this.projectId = '';
        this.emit();
      }
    }
  }

  async attachFirebase(config) {
    this.clearSubscriptions();

    const [appMod, fsMod] = await Promise.all([
      import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-app.js`),
      import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-firestore.js`),
    ]);

    const appName = `kasir-laundry-${config.projectId}`;
    const existing = appMod.getApps().find((a) => a.name === appName);
    this.fbApp = existing || appMod.initializeApp(config, appName);
    const db = fsMod.getFirestore(this.fbApp);

    // Quick connectivity check
    await fsMod.getDocs(fsMod.query(fsMod.collection(db, 'laundry_settings')));

    this.fb = { db, ...fsMod };
    this.mode = 'firebase';
    this.projectId = config.projectId;
    writeJSON(KEYS.fbConfig, config);

    // Seed default services if Firestore collection is empty
    const svcSnap = await fsMod.getDocs(fsMod.collection(db, 'laundry_services'));
    if (svcSnap.empty) {
      await Promise.all(
        this.services.map((svc) =>
          fsMod.setDoc(fsMod.doc(db, 'laundry_services', svc.id), svc)
        )
      );
    }

    // Real-time listeners
    this.unsubs.push(
      fsMod.onSnapshot(fsMod.collection(db, 'laundry_orders'), (snap) => {
        this.orders = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        writeJSON(KEYS.orders, this.orders);
        this.emit();
      })
    );

    this.unsubs.push(
      fsMod.onSnapshot(fsMod.collection(db, 'laundry_services'), (snap) => {
        if (!snap.empty) {
          this.services = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          writeJSON(KEYS.services, this.services);
          this.emit();
        }
      })
    );

    this.unsubs.push(
      fsMod.onSnapshot(fsMod.doc(db, 'laundry_settings', 'profile'), (snap) => {
        if (snap.exists()) {
          this.settings = { ...DEFAULT_SETTINGS, ...snap.data() };
          writeJSON(KEYS.settings, this.settings);
          this.emit();
        }
      })
    );

    this.emit();
  }

  clearSubscriptions() {
    this.unsubs.forEach((unsub) => {
      try { unsub(); } catch { /* noop */ }
    });
    this.unsubs = [];
  }

  async connectFirebase(rawConfig) {
    const cfg = typeof rawConfig === 'string' ? parseFirebaseConfig(rawConfig) : rawConfig;
    await this.attachFirebase(cfg);
    return cfg;
  }

  disconnectFirebase() {
    this.clearSubscriptions();
    localStorage.removeItem(KEYS.fbConfig);
    this.fb = null;
    this.mode = 'local';
    this.projectId = '';
    this.emit();
  }

  async syncLocalToCloud() {
    if (this.mode !== 'firebase' || !this.fb) {
      throw new Error('Firebase belum terhubung.');
    }
    const { db, doc, setDoc } = this.fb;
    const tasks = [
      setDoc(doc(db, 'laundry_settings', 'profile'), this.settings),
      ...this.services.map((svc) => setDoc(doc(db, 'laundry_services', svc.id), svc)),
      ...this.orders.map((ord) => setDoc(doc(db, 'laundry_orders', ord.id), ord)),
    ];
    await Promise.all(tasks);
  }

  async saveOrder(order) {
    if (this.mode === 'firebase' && this.fb) {
      await this.fb.setDoc(this.fb.doc(this.fb.db, 'laundry_orders', order.id), order);
    } else {
      this.orders.unshift(order);
      this.persistLocal();
      this.emit();
    }
  }

  async updateOrder(id, patch) {
    if (this.mode === 'firebase' && this.fb) {
      await this.fb.updateDoc(this.fb.doc(this.fb.db, 'laundry_orders', id), patch);
    } else {
      const idx = this.orders.findIndex((o) => o.id === id);
      if (idx !== -1) {
        this.orders[idx] = { ...this.orders[idx], ...patch };
        this.persistLocal();
        this.emit();
      }
    }
  }

  async deleteOrder(id) {
    if (this.mode === 'firebase' && this.fb) {
      await this.fb.deleteDoc(this.fb.doc(this.fb.db, 'laundry_orders', id));
    } else {
      this.orders = this.orders.filter((o) => o.id !== id);
      this.persistLocal();
      this.emit();
    }
  }

  async saveService(service) {
    if (this.mode === 'firebase' && this.fb) {
      await this.fb.setDoc(this.fb.doc(this.fb.db, 'laundry_services', service.id), service);
    } else {
      const idx = this.services.findIndex((s) => s.id === service.id);
      if (idx !== -1) this.services[idx] = service;
      else this.services.push(service);
      this.persistLocal();
      this.emit();
    }
  }

  async deleteService(id) {
    if (this.mode === 'firebase' && this.fb) {
      await this.fb.deleteDoc(this.fb.doc(this.fb.db, 'laundry_services', id));
    } else {
      this.services = this.services.filter((s) => s.id !== id);
      this.persistLocal();
      this.emit();
    }
  }

  async saveSettings(settings) {
    const merged = { ...DEFAULT_SETTINGS, ...settings };
    if (this.mode === 'firebase' && this.fb) {
      await this.fb.setDoc(this.fb.doc(this.fb.db, 'laundry_settings', 'profile'), merged);
    } else {
      this.settings = merged;
      this.persistLocal();
      this.emit();
    }
  }

  exportBackup() {
    return {
      app: 'kasir-laundry',
      exportedAt: new Date().toISOString(),
      settings: this.settings,
      services: this.services,
      orders: this.orders,
    };
  }

  async importBackup(data) {
    if (!data || !Array.isArray(data.orders) || !Array.isArray(data.services)) {
      throw new Error('File backup JSON tidak valid.');
    }
    this.orders = data.orders;
    this.services = data.services.length > 0 ? data.services : [...DEFAULT_SERVICES];
    if (data.settings) this.settings = { ...DEFAULT_SETTINGS, ...data.settings };
    this.persistLocal();
    if (this.mode === 'firebase' && this.fb) {
      await this.syncLocalToCloud();
    }
    this.emit();
  }
}

export const store = new LaundryStore();
