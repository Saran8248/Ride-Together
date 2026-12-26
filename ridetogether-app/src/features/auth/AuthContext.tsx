import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getSupabaseConfigError, isSupabaseConfigured, tryGetSupabaseClient } from "@/lib/supabase";
import type { ProfileRow } from "@/types/database";

const ONBOARDING_KEY = "ridetogether:onboarding_complete";

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: ProfileRow | null;
  loading: boolean;
  configured: boolean;
  configError: string | null;
  onboardingComplete: boolean;
  completeOnboarding: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, displayName: string) => Promise<{ needsEmailConfirmation: boolean }>;
  signOut: () => Promise<void>;
  updateProfile: (input: { displayName: string; avatarUrl: string }) => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const configured = isSupabaseConfigured();
  const configError = configured ? null : getSupabaseConfigError();

  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [onboardingComplete, setOnboardingComplete] = useState(false);

  const loadProfile = useCallback(async (userId: string) => {
    const supabase = tryGetSupabaseClient();
    if (!supabase) return;
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();

    if (!error && data) {
      setProfile(data as ProfileRow);
    } else if (!data) {
      setProfile(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;

    async function bootstrap() {
      try {
        const done = await AsyncStorage.getItem(ONBOARDING_KEY);
        if (active) setOnboardingComplete(done === "true");

        const supabase = tryGetSupabaseClient();
        if (!supabase) {
          if (active) setLoading(false);
          return;
        }

        const { data } = await supabase.auth.getSession();
        if (active) {
          setSession(data.session);
          if (data.session?.user?.id) {
            await loadProfile(data.session.user.id);
          }
        }

        const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
          setSession(nextSession);
          if (nextSession?.user?.id) {
            void loadProfile(nextSession.user.id);
          } else {
            setProfile(null);
          }
        });
        unsubscribe = () => listener.subscription.unsubscribe();
      } finally {
        if (active) setLoading(false);
      }
    }

    void bootstrap();
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [loadProfile]);

  const completeOnboarding = useCallback(async () => {
    await AsyncStorage.setItem(ONBOARDING_KEY, "true");
    setOnboardingComplete(true);
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const supabase = tryGetSupabaseClient();
    if (!supabase) throw new Error(getSupabaseConfigError());
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw new Error(error.message);
  }, []);

  const signUp = useCallback(
    async (email: string, password: string, displayName: string) => {
      const supabase = tryGetSupabaseClient();
      if (!supabase) throw new Error(getSupabaseConfigError());

      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            display_name: displayName.trim(),
          },
        },
      });
      if (error) throw new Error(error.message);

      if (data.session?.user?.id) {
        await supabase
          .from("profiles")
          .upsert({ id: data.session.user.id, display_name: displayName.trim() }, { onConflict: "id" });
        await loadProfile(data.session.user.id);
      }

      return { needsEmailConfirmation: !data.session };
    },
    [loadProfile]
  );

  const signOut = useCallback(async () => {
    const supabase = tryGetSupabaseClient();
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) throw new Error(error.message);
    setSession(null);
    setProfile(null);
  }, []);

  const updateProfile = useCallback(
    async (input: { displayName: string; avatarUrl: string }) => {
      const supabase = tryGetSupabaseClient();
      if (!supabase) throw new Error(getSupabaseConfigError());
      if (!session?.user?.id) throw new Error("You must be signed in.");

      const payload = {
        id: session.user.id,
        display_name: input.displayName.trim(),
        avatar_url: input.avatarUrl.trim() || null,
      };
      const { data, error } = await supabase
        .from("profiles")
        .upsert(payload, { onConflict: "id" })
        .select("*")
        .single();

      if (error) throw new Error(error.message);
      setProfile(data as ProfileRow);
    },
    [session?.user?.id]
  );

  const refreshProfile = useCallback(async () => {
    if (session?.user?.id) {
      await loadProfile(session.user.id);
    }
  }, [loadProfile, session?.user?.id]);

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        loading,
        configured,
        configError,
        onboardingComplete,
        completeOnboarding,
        signIn,
        signUp,
        signOut,
        updateProfile,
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
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
