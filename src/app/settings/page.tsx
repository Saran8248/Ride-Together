"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ShieldCheck, Trash2 } from "lucide-react";
import { useAuth } from "@/lib/auth/context";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { callDeleteAccountData } from "@/lib/firebase/trips";
import { AVATAR_COLORS } from "@/lib/types";
import { formatFirebaseError, profileSchema } from "@/lib/validation";

export default function SettingsPage() {
  const { user, profile, loading, updateUserProfile, signOut } = useAuth();
  const router = useRouter();

  const [displayName, setDisplayName] = useState("");
  const [bikeLabel, setBikeLabel] = useState("");
  const [avatarColor, setAvatarColor] = useState(AVATAR_COLORS[0]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login?next=/settings");
    }
  }, [loading, user, router]);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName);
      setBikeLabel(profile.bikeLabel || "");
      setAvatarColor(profile.avatarColor || AVATAR_COLORS[0]);
    }
  }, [profile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaved(false);

    const parsed = profileSchema.safeParse({ displayName, bikeLabel, avatarColor });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || "Check your profile details.");
      return;
    }

    setSaving(true);
    try {
      await updateUserProfile(parsed.data);
      setSaved(true);
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAccount = async () => {
    const confirmed = window.confirm(
      "Permanently delete your RideTogether account and clear your profile and active locations? This cannot be undone."
    );
    if (!confirmed) return;

    setDeleting(true);
    setError(null);
    try {
      await callDeleteAccountData();
      await signOut();
      router.push("/");
    } catch (err) {
      setError(formatFirebaseError(err));
      setDeleting(false);
    }
  };

  if (loading || !user) {
    return (
      <div className="flex min-h-screen flex-col">
        <SiteHeader />
        <div className="flex flex-1 items-center justify-center text-sm text-slate-500">
          Loading settings…
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">
          Profile &amp; settings
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage how you appear to riders in your trips and control your account data.
        </p>

        <Card className="mt-6 p-6">
          <div className="flex items-center gap-4 border-b border-slate-100 pb-5">
            <Avatar name={displayName || "Rider"} color={avatarColor} size="lg" />
            <div>
              <p className="text-base font-bold text-slate-900">
                {displayName || "Rider"}
              </p>
              <p className="text-xs text-slate-500">{user.email}</p>
            </div>
          </div>

          <form onSubmit={handleSave} className="mt-5 space-y-5">
            <Input
              label="Display name"
              name="displayName"
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value);
                setSaved(false);
              }}
              required
            />
            <Input
              label="Bike label (optional)"
              name="bikeLabel"
              placeholder="e.g. RE Himalayan 450"
              hint="Shown on trip maps instead of your phone number so similar names stay distinct."
              value={bikeLabel}
              onChange={(e) => {
                setBikeLabel(e.target.value);
                setSaved(false);
              }}
            />

            <div className="space-y-2">
              <p className="text-sm font-medium text-slate-800">Avatar pin color</p>
              <div className="flex flex-wrap gap-2.5">
                {AVATAR_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => {
                      setAvatarColor(hex);
                      setSaved(false);
                    }}
                    className={`flex h-9 w-9 items-center justify-center rounded-full border-2 transition-transform ${
                      avatarColor === hex
                        ? "scale-110 border-slate-900"
                        : "border-transparent hover:scale-105"
                    }`}
                    style={{ backgroundColor: hex }}
                    aria-label={`Select color ${hex}`}
                  >
                    {avatarColor === hex && <Check className="h-4 w-4 text-white" />}
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
                {error}
              </div>
            )}
            {saved && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-800">
                Profile saved. Note: existing trips keep the snapshot captured when you joined.
              </div>
            )}

            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save profile"}
            </Button>
          </form>
        </Card>

        <Card className="mt-6 p-6">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">Privacy controls</h2>
              <p className="mt-1 text-sm text-slate-600">
                Location sharing is always controlled per trip inside the trip room and is off
                by default. Read our{" "}
                <Link href="/privacy" className="font-semibold text-slate-900 underline">
                  Privacy &amp; Safety policy
                </Link>{" "}
                for retention and deletion details.
              </p>
            </div>
          </div>
        </Card>

        <Card className="mt-6 border-rose-200 p-6">
          <h2 className="text-base font-bold text-rose-900">Delete account &amp; data</h2>
          <p className="mt-1 text-sm text-slate-600">
            Removes your profile, stops active location sharing, clears your coordinates across
            trips, and deletes your authentication account.
          </p>
          <Button
            variant="danger"
            className="mt-4"
            disabled={deleting}
            onClick={handleDeleteAccount}
          >
            <Trash2 className="h-4 w-4" />
            {deleting ? "Deleting account…" : "Delete my account"}
          </Button>
        </Card>
      </main>
      <SiteFooter />
    </div>
  );
}
