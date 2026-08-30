import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  initializeAuth,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  type Auth,
} from "firebase/auth";
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  type Firestore,
} from "firebase/firestore";
import { getStorage, type FirebaseStorage } from "firebase/storage";

export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

export interface InitFirebaseOptions {
  /** Use on React Native to pass initializeAuth(...persistence). */
  createAuth?: (app: FirebaseApp) => Auth;
  /** IndexedDB cache so notes survive offline / brief disconnects (desktop). */
  persistentCache?: boolean;
  /**
   * Prefer durable browser/IndexedDB auth persistence (Electron + web).
   * Keeps sessions across app restarts for weeks (refresh token).
   */
  durableAuth?: boolean;
}

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
let storage: FirebaseStorage | null = null;

function createDurableAuth(firebaseApp: FirebaseApp): Auth {
  try {
    return initializeAuth(firebaseApp, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence],
    });
  } catch {
    // Already initialized in this runtime (HMR / second call).
    return getAuth(firebaseApp);
  }
}

export function initFirebase(
  config: FirebaseConfig,
  options?: InitFirebaseOptions,
): FirebaseApp {
  if (getApps().length === 0) {
    app = initializeApp(config);
  } else {
    app = getApps()[0]!;
  }
  if (!auth) {
    if (options?.createAuth) {
      try {
        auth = options.createAuth(app);
      } catch {
        auth = options.durableAuth ? createDurableAuth(app) : getAuth(app);
      }
    } else if (options?.durableAuth) {
      auth = createDurableAuth(app);
    } else {
      auth = getAuth(app);
    }
  }
  if (!db) {
    if (options?.persistentCache) {
      try {
        db = initializeFirestore(app, {
          localCache: persistentLocalCache(),
        });
      } catch {
        db = getFirestore(app);
      }
    } else {
      db = getFirestore(app);
    }
  }
  storage = storage ?? getStorage(app);
  return app;
}

export function getFirebaseAuth(): Auth {
  if (!auth) throw new Error("Firebase not initialized. Call initFirebase() first.");
  return auth;
}

export function getFirebaseDb(): Firestore {
  if (!db) throw new Error("Firebase not initialized. Call initFirebase() first.");
  return db;
}

export function getFirebaseStorage(): FirebaseStorage {
  if (!storage) throw new Error("Firebase not initialized. Call initFirebase() first.");
  return storage;
}

export function isFirebaseConfigured(config: Partial<FirebaseConfig>): boolean {
  return Boolean(
    config.apiKey &&
      config.authDomain &&
      config.projectId &&
      config.storageBucket &&
      config.appId,
  );
}
