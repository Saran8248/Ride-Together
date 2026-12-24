"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Compass, ShieldCheck } from "lucide-react";
import { useAuth } from "@/lib/auth/context";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Card } from "@/components/ui/Card";
import { formatFirebaseError, signInSchema, signUpSchema } from "@/lib/validation";

function LoginFormInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, loading, remoteEmulatorMismatch, signIn, signUp } = useAuth();

  const initialMode = searchParams.get("mode") === "signup" ? "signup" : "signin";
  const nextPath = searchParams.get("next") || "/dashboard";

  const [mode, setMode] = useState<"signin" | "signup">(initialMode);
  const [displayName, setDisplayName] = useState("");
  const [bikeLabel, setBikeLabel] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && user) {
      const safeNext = nextPath.startsWith("/") ? nextPath : "/dashboard";
      router.replace(safeNext);
    }
  }, [loading, user, router, nextPath]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === "signup") {
      const parsed = signUpSchema.safeParse({ displayName, bikeLabel, email, password });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message || "Please check your details.");
        return;
      }
      setSubmitting(true);
      try {
        await signUp(parsed.data);
      } catch (err) {
        setError(formatFirebaseError(err));
        setSubmitting(false);
      }
    } else {
      const parsed = signInSchema.safeParse({ email, password });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message || "Please check your details.");
        return;
      }
      setSubmitting(true);
      try {
        await signIn(parsed.data.email, parsed.data.password);
      } catch (err) {
        setError(formatFirebaseError(err));
        setSubmitting(false);
      }
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-md flex-col justify-center px-4 py-12 sm:py-16">
      <div className="mb-6 flex flex-col items-center text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-amber-400 shadow-md">
          <Compass className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
          {mode === "signup" ? "Create your rider account" : "Sign in to RideTogether"}
        </h1>
        <p className="mt-1.5 text-sm text-slate-600">
          {mode === "signup"
            ? "Use a profile name and optional bike label — no phone number required."
            : "Access your active trips and group ride rooms."}
        </p>
      </div>

      <Card className="p-6">
        {remoteEmulatorMismatch && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-950"
          >
            <p className="font-bold">Local emulator mode cannot be reached from this phone/link</p>
            <p className="mt-1">
              This link ({typeof window !== "undefined" ? window.location.hostname : "devtunnel"}) only
              forwards the website port (3000), not the local Firebase emulators running on the
              host computer (<code>127.0.0.1:9099/9000/5001</code>). Connect a real Firebase
              project in <code>.env.local</code> for remote riders to sign up and share live
              location.
            </p>
          </div>
        )}

        <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setMode("signin");
              setError(null);
            }}
            className={`min-h-10 rounded-lg text-sm font-semibold transition-colors ${
              mode === "signin"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("signup");
              setError(null);
            }}
            className={`min-h-10 rounded-lg text-sm font-semibold transition-colors ${
              mode === "signup"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Sign up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {mode === "signup" && (
            <>
              <Input
                label="Display name"
                name="displayName"
                placeholder="e.g. Arjun Rao"
                autoComplete="name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
              />
              <Input
                label="Bike label (optional)"
                name="bikeLabel"
                placeholder="e.g. RE Himalayan 450"
                hint="Helps distinguish riders with similar names without sharing phone numbers."
                value={bikeLabel}
                onChange={(e) => setBikeLabel(e.target.value)}
              />
            </>
          )}

          <Input
            label="Email address"
            name="email"
            type="email"
            placeholder="rider@example.com"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <Input
            label="Password"
            name="password"
            type="password"
            placeholder={mode === "signup" ? "At least 8 characters" : "Enter your password"}
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-800"
            >
              {error}
            </div>
          )}

          <Button type="submit" size="lg" fullWidth disabled={submitting}>
            {submitting
              ? mode === "signup"
                ? "Creating account…"
                : "Signing in…"
              : mode === "signup"
              ? "Create account"
              : "Sign in"}
          </Button>
        </form>

        <div className="mt-5 flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <span>
            Creating an account never shares your location. You opt in separately for each trip.
            See{" "}
            <Link href="/privacy" className="font-semibold text-slate-900 underline">
              Privacy &amp; Safety
            </Link>
            .
          </span>
        </div>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <SiteHeader />
      <main className="flex-1">
        <Suspense
          fallback={
            <div className="py-20 text-center text-sm text-slate-500">Loading sign in…</div>
          }
        >
          <LoginFormInner />
        </Suspense>
      </main>
    </div>
  );
}
