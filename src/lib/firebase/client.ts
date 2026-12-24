import { getApp, getApps, initializeApp, FirebaseApp } from "firebase/app";
import { Auth, connectAuthEmulator, getAuth } from "firebase/auth";
import { Database, connectDatabaseEmulator, getDatabase } from "firebase/database";
import { Functions, connectFunctionsEmulator, getFunctions } from "firebase/functions";

const useEmulator = process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATOR === "true";

// For RTDB emulator consistency, derive the canonical "-default-rtdb" namespace
// so the web SDK and Firebase Admin SDK (Cloud Functions) always hit the same database.
const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "ridetogether-demo";
const canonicalNamespace = `${projectId}-default-rtdb`;
const resolvedDatabaseURL = useEmulator
  ? `http://${(process.env.NEXT_PUBLIC_FIREBASE_DATABASE_EMULATOR_HOST || "127.0.0.1:9000").replace(/^https?:\/\//, "")}/?ns=${canonicalNamespace}`
  : process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL ||
    `https://${canonicalNamespace}.firebaseio.com`;

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "demo-api-key",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`,
  databaseURL: resolvedDatabaseURL,
  projectId,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || `${projectId}.appspot.com`,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "1234567890",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "1:1234567890:web:abcdef123456",
};

function parseHostPort(raw: string | undefined, fallbackHost: string, fallbackPort: number) {
  if (!raw) return { host: fallbackHost, port: fallbackPort };
  const cleaned = raw.replace(/^https?:\/\//, "");
  const [host, portStr] = cleaned.split(":");
  const port = Number(portStr);
  return {
    host: host || fallbackHost,
    port: Number.isFinite(port) && port > 0 ? port : fallbackPort,
  };
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Database | null = null;
let cachedFunctions: Functions | null = null;

// Preserve emulator connection flag across Next.js hot reloads
const globalForFirebase = globalThis as typeof globalThis & {
  __rtEmulatorsConnected?: boolean;
};

export function isLocalHostname(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname === "[::1]"
  );
}

export function isRemoteEmulatorMismatch(): boolean {
  if (!useEmulator || typeof window === "undefined") return false;
  return !isLocalHostname(window.location.hostname);
}

export function getFirebaseServices(): {
  app: FirebaseApp;
  auth: Auth;
  db: Database;
  functions: Functions;
  isEmulator: boolean;
  remoteEmulatorMismatch: boolean;
} {
  if (!cachedApp) {
    cachedApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  }
  if (!cachedAuth) {
    cachedAuth = getAuth(cachedApp);
  }
  if (!cachedDb) {
    cachedDb = getDatabase(cachedApp, firebaseConfig.databaseURL);
  }
  if (!cachedFunctions) {
    cachedFunctions = getFunctions(cachedApp);
  }

  if (useEmulator && !globalForFirebase.__rtEmulatorsConnected) {
    const authHost = parseHostPort(
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST,
      "127.0.0.1",
      9099
    );
    const dbHost = parseHostPort(
      process.env.NEXT_PUBLIC_FIREBASE_DATABASE_EMULATOR_HOST,
      "127.0.0.1",
      9000
    );
    const fnHost = parseHostPort(
      process.env.NEXT_PUBLIC_FIREBASE_FUNCTIONS_EMULATOR_HOST,
      "127.0.0.1",
      5001
    );

    try {
      connectAuthEmulator(cachedAuth, `http://${authHost.host}:${authHost.port}`, {
        disableWarnings: true,
      });
      connectDatabaseEmulator(cachedDb, dbHost.host, dbHost.port);
      connectFunctionsEmulator(cachedFunctions, fnHost.host, fnHost.port);
    } catch {
      // Ignore if already connected during HMR
    }
    globalForFirebase.__rtEmulatorsConnected = true;
  }

  const remoteEmulatorMismatch = isRemoteEmulatorMismatch();

  return {
    app: cachedApp,
    auth: cachedAuth,
    db: cachedDb,
    functions: cachedFunctions,
    isEmulator: useEmulator,
    remoteEmulatorMismatch,
  };
}
