import {
  initFirebase,
  isFirebaseConfigured,
  type FirebaseConfig,
} from "@notetaker/firebase";
import { initializeAuth, type Auth } from "firebase/auth";
import type { FirebaseApp } from "firebase/app";
import ReactNativeAsyncStorage from "@react-native-async-storage/async-storage";

function readConfig(): Partial<FirebaseConfig> {
  return {
    apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
  };
}

function createReactNativeAuth(app: FirebaseApp): Auth {
  // Types for RN persistence live outside the default firebase/auth export map.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { getReactNativePersistence } = require("firebase/auth") as {
    getReactNativePersistence: (storage: typeof ReactNativeAsyncStorage) => unknown;
  };
  return initializeAuth(app, {
    persistence: getReactNativePersistence(ReactNativeAsyncStorage) as never,
  });
}

let ready: boolean | null = null;

export function ensureFirebase(): boolean {
  if (ready !== null) return ready;
  const config = readConfig();
  if (!isFirebaseConfigured(config)) {
    ready = false;
    return false;
  }
  initFirebase(config as FirebaseConfig, {
    createAuth: createReactNativeAuth,
  });
  ready = true;
  return true;
}

export function firebaseReady(): boolean {
  return ensureFirebase();
}
