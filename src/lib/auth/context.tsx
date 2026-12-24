"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as fbSignOut,
  updateProfile,
} from "firebase/auth";
import { getFirebaseServices } from "@/lib/firebase/client";
import { fetchUserProfile, saveUserProfile } from "@/lib/firebase/trips";
import { UserProfile } from "@/lib/types";
import { pickAvatarColor } from "@/lib/validation";

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  isEmulator: boolean;
  remoteEmulatorMismatch: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (input: {
    email: string;
    password: string;
    displayName: string;
    bikeLabel?: string;
  }) => Promise<void>;
  signOut: () => Promise<void>;
  updateUserProfile: (input: {
    displayName: string;
    bikeLabel?: string;
    avatarColor?: string;
  }) => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [isEmulator, setIsEmulator] = useState(false);
  const [remoteEmulatorMismatch, setRemoteEmulatorMismatch] = useState(false);

  const loadOrCreateProfile = useCallback(async (fbUser: User): Promise<UserProfile> => {
    const existing = await fetchUserProfile(fbUser.uid);
    if (existing) return existing;

    const fallback: UserProfile = {
      uid: fbUser.uid,
      displayName: fbUser.displayName?.trim() || fbUser.email?.split("@")[0] || "Rider",
      bikeLabel: null,
      avatarColor: pickAvatarColor(fbUser.uid),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await saveUserProfile(fbUser.uid, fallback);
    return fallback;
  }, []);

  useEffect(() => {
    const services = getFirebaseServices();
    setIsEmulator(services.isEmulator);
    setRemoteEmulatorMismatch(services.remoteEmulatorMismatch);

    const unsubscribe = onAuthStateChanged(services.auth, async (fbUser) => {
      setUser(fbUser);
      if (fbUser) {
        try {
          const loaded = await loadOrCreateProfile(fbUser);
          setProfile(loaded);
        } catch {
          setProfile({
            uid: fbUser.uid,
            displayName: fbUser.displayName || "Rider",
            bikeLabel: null,
            avatarColor: pickAvatarColor(fbUser.uid),
            createdAt: Date.now(),
            updatedAt: Date.now(),
          });
        }
      } else {
        setProfile(null);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [loadOrCreateProfile]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { auth } = getFirebaseServices();
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  const signUp = useCallback(
    async (input: {
      email: string;
      password: string;
      displayName: string;
      bikeLabel?: string;
    }) => {
      const { auth } = getFirebaseServices();
      const cred = await createUserWithEmailAndPassword(auth, input.email.trim(), input.password);
      const displayName = input.displayName.trim();
      const bikeLabel = input.bikeLabel?.trim() || null;
      const avatarColor = pickAvatarColor(cred.user.uid);
      await updateProfile(cred.user, { displayName });
      await saveUserProfile(cred.user.uid, {
        displayName,
        bikeLabel,
        avatarColor,
        createdAt: Date.now(),
      });
      setProfile({
        uid: cred.user.uid,
        displayName,
        bikeLabel,
        avatarColor,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    },
    []
  );

  const signOut = useCallback(async () => {
    const { auth } = getFirebaseServices();
    await fbSignOut(auth);
    setProfile(null);
  }, []);

  const updateUserProfile = useCallback(
    async (input: { displayName: string; bikeLabel?: string; avatarColor?: string }) => {
      if (!user) throw new Error("Not signed in");
      const displayName = input.displayName.trim();
      const bikeLabel = input.bikeLabel?.trim() || null;
      const avatarColor = input.avatarColor || profile?.avatarColor || pickAvatarColor(user.uid);
      await updateProfile(user, { displayName });
      await saveUserProfile(user.uid, {
        displayName,
        bikeLabel,
        avatarColor,
        createdAt: profile?.createdAt,
      });
      setProfile((prev) => ({
        uid: user.uid,
        displayName,
        bikeLabel,
        avatarColor,
        createdAt: prev?.createdAt || Date.now(),
        updatedAt: Date.now(),
      }));
    },
    [user, profile]
  );

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    const loaded = await fetchUserProfile(user.uid);
    if (loaded) setProfile(loaded);
  }, [user]);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        isEmulator,
        remoteEmulatorMismatch,
        signIn,
        signUp,
        signOut,
        updateUserProfile,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside <AuthProvider>");
  }
  return ctx;
}
