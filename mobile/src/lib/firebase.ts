import AsyncStorage from "@react-native-async-storage/async-storage";
import { initializeApp, getApp, getApps, type FirebaseApp } from "firebase/app";
import * as FirebaseAuth from "firebase/auth";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";
import { connectDatabaseEmulator, getDatabase, type Database } from "firebase/database";
import { connectFunctionsEmulator, getFunctions, type Functions } from "firebase/functions";

/**
 * Unified Firebase configuration shared with the Next.js website & Cloud Functions.
 * Set EXPO_PUBLIC_FIREBASE_* in mobile/.env (see mobile/.env.example).
 */
const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || "demo-api-key",
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || "ridetogether-demo.firebaseapp.com",
  databaseURL:
    process.env.EXPO_PUBLIC_FIREBASE_DATABASE_URL ||
    "http://10.0.2.2:9000/?ns=ridetogether-demo-default-rtdb",
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || "ridetogether-demo",
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || "ridetogether-demo.appspot.com",
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "1234567890",
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || "1:1234567890:web:abcdef123456",
};

export const isEmulatorMode = process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATOR === "true";

interface FirebaseBundle {
  app: FirebaseApp;
  auth: Auth;
  db: Database;
  functions: Functions;
}

let cached: FirebaseBundle | null = null;
let emulatorsConnected = false;

function initAuthWithPersistence(app: FirebaseApp): Auth {
  const authModule = FirebaseAuth as unknown as {
    getReactNativePersistence?: (storage: typeof AsyncStorage) => FirebaseAuth.Persistence;
    initializeAuth?: (app: FirebaseApp, deps: { persistence?: FirebaseAuth.Persistence }) => Auth;
  };

  if (authModule.initializeAuth && authModule.getReactNativePersistence) {
    try {
      return authModule.initializeAuth(app, {
        persistence: authModule.getReactNativePersistence(AsyncStorage),
      });
    } catch {
      return getAuth(app);
    }
  }
  return getAuth(app);
}

export function getFirebaseMobile(): FirebaseBundle {
  if (cached) return cached;

  const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  const auth = initAuthWithPersistence(app);
  const db = getDatabase(app);
  const functions = getFunctions(app);

  if (isEmulatorMode && !emulatorsConnected) {
    const authHost = process.env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST || "10.0.2.2:9099";
    const dbHostRaw = process.env.EXPO_PUBLIC_FIREBASE_DATABASE_EMULATOR_HOST || "10.0.2.2:9000";
    const fnHostRaw = process.env.EXPO_PUBLIC_FIREBASE_FUNCTIONS_EMULATOR_HOST || "10.0.2.2:5001";

    const [dbHost, dbPortStr] = dbHostRaw.split(":");
    const [fnHost, fnPortStr] = fnHostRaw.split(":");

    connectAuthEmulator(auth, `http://${authHost}`, { disableWarnings: true });
    connectDatabaseEmulator(db, dbHost || "10.0.2.2", Number(dbPortStr || 9000));
    connectFunctionsEmulator(functions, fnHost || "10.0.2.2", Number(fnPortStr || 5001));
    emulatorsConnected = true;
  }

  cached = { app, auth, db, functions };
  return cached;
}

export function isLiveFirebaseConfigured(): boolean {
  if (isEmulatorMode) return true;
  return Boolean(
    process.env.EXPO_PUBLIC_FIREBASE_API_KEY &&
      process.env.EXPO_PUBLIC_FIREBASE_API_KEY !== "demo-api-key" &&
      process.env.EXPO_PUBLIC_FIREBASE_DATABASE_URL
  );
}
