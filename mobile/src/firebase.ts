import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getDatabase } from "firebase/database";
import { getFunctions } from "firebase/functions";

/**
 * Shared Firebase project configuration matching the Next.js website.
 * Do NOT create a separate database for mobile (Blueprint Page 5).
 * Replace placeholder values with EXPO_PUBLIC_FIREBASE_* env vars before device builds.
 */
const config = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || "demo-api-key",
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || "ridetogether-demo.firebaseapp.com",
  databaseURL:
    process.env.EXPO_PUBLIC_FIREBASE_DATABASE_URL ||
    "http://127.0.0.1:9000/?ns=ridetogether-demo-default-rtdb",
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || "ridetogether-demo",
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || "1:1234567890:web:abcdef123456",
};

export function getFirebaseMobile() {
  const app = getApps().length > 0 ? getApp() : initializeApp(config);
  return {
    app,
    auth: getAuth(app),
    db: getDatabase(app),
    functions: getFunctions(app),
  };
}
