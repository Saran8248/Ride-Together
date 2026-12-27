import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  type User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as fbSignOut,
  updateProfile,
} from "firebase/auth";
import { getFirebaseMobile } from "@/lib/firebase";
import { callDeleteAccountData, fetchUserProfile, saveUserProfile } from "@/lib/trips";
import { pickAvatarColor } from "@/theme/tokens";
import type { UserProfile } from "@/types";

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  initError: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (input: {
    email: string;
    password: string;
    displayName: string;
    bikeLabel?: string;
  }) => Promise<void>;
  signOut: () => Promise<void>;
  updateUserProfile: (input: { displayName: string; bikeLabel?: string }) => Promise<void>;
  deleteAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);

  const loadProfile = useCallback(async (fbUser: User) => {
    try {
      const existing = await fetchUserProfile(fbUser.uid);
      if (existing) {
        setProfile(existing);
        return;
      }
      const fallbackName = fbUser.displayName || fbUser.email?.split("@")[0] || "Rider";
      const avatarColor = pickAvatarColor(fbUser.uid);
      const now = Date.now();
      await saveUserProfile(fbUser.uid, {
        displayName: fallbackName,
        bikeLabel: null,
        avatarColor,
        createdAt: now,
      });
      setProfile({
        uid: fbUser.uid,
        displayName: fallbackName,
        bikeLabel: null,
        avatarColor,
        createdAt: now,
        updatedAt: now,
      });
    } catch {
      // Offline or emulator unavailable
    }
  }, []);

  useEffect(() => {
    try {
      const { auth } = getFirebaseMobile();
      return onAuthStateChanged(auth, (fbUser) => {
        setUser(fbUser);
        if (fbUser) {
          void loadProfile(fbUser).finally(() => setLoading(false));
        } else {
          setProfile(null);
          setLoading(false);
        }
      });
    } catch (err) {
      setInitError(err instanceof Error ? err.message : "Failed to initialize Firebase.");
      setLoading(false);
      return undefined;
    }
  }, [loadProfile]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { auth } = getFirebaseMobile();
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  const signUp = useCallback(
    async (input: { email: string; password: string; displayName: string; bikeLabel?: string }) => {
      const { auth } = getFirebaseMobile();
      const cred = await createUserWithEmailAndPassword(auth, input.email.trim(), input.password);
      const displayName = input.displayName.trim();
      const bikeLabel = input.bikeLabel?.trim() || null;
      const avatarColor = pickAvatarColor(cred.user.uid);
      const now = Date.now();
      await updateProfile(cred.user, { displayName });
      await saveUserProfile(cred.user.uid, {
        displayName,
        bikeLabel,
        avatarColor,
        createdAt: now,
      });
      setProfile({
        uid: cred.user.uid,
        displayName,
        bikeLabel,
        avatarColor,
        createdAt: now,
        updatedAt: now,
      });
    },
    []
  );

  const signOut = useCallback(async () => {
    const { auth } = getFirebaseMobile();
    await fbSignOut(auth);
  }, []);

  const updateUserProfile = useCallback(
    async (input: { displayName: string; bikeLabel?: string }) => {
      const { auth } = getFirebaseMobile();
      if (!auth.currentUser) throw new Error("Not signed in");
      const displayName = input.displayName.trim();
      const bikeLabel = input.bikeLabel?.trim() || null;
      const avatarColor = profile?.avatarColor || pickAvatarColor(auth.currentUser.uid);
      await updateProfile(auth.currentUser, { displayName });
      await saveUserProfile(auth.currentUser.uid, { displayName, bikeLabel, avatarColor });
      setProfile((prev) =>
        prev
          ? { ...prev, displayName, bikeLabel, updatedAt: Date.now() }
          : {
              uid: auth.currentUser!.uid,
              displayName,
              bikeLabel,
              avatarColor,
              createdAt: Date.now(),
              updatedAt: Date.now(),
            }
      );
    },
    [profile?.avatarColor]
  );

  const deleteAccount = useCallback(async () => {
    const { auth } = getFirebaseMobile();
    const current = auth.currentUser;
    if (!current) throw new Error("Not signed in");
    await callDeleteAccountData();
    await current.delete();
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        initError,
        signIn,
        signUp,
        signOut,
        updateUserProfile,
        deleteAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
