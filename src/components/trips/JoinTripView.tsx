"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  KeyRound,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useAuth } from "@/lib/auth/context";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { callJoinTrip, callPreviewTripByCode } from "@/lib/firebase/trips";
import { TripPreview } from "@/lib/types";
import {
  formatFirebaseError,
  formatJoinCode,
  joinCodeSchema,
  normalizeJoinCode,
} from "@/lib/validation";

export function JoinTripView({ initialCode = "" }: { initialCode?: string }) {
  const { user, loading } = useAuth();
  const router = useRouter();

  const [codeInput, setCodeInput] = useState(initialCode ? formatJoinCode(initialCode) : "");
  const [preview, setPreview] = useState<TripPreview | null>(null);
  const [acceptedNotice, setAcceptedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      const target = initialCode ? `/join/${normalizeJoinCode(initialCode)}` : "/join";
      router.replace(`/login?next=${encodeURIComponent(target)}`);
    }
  }, [loading, user, router, initialCode]);

  const lookupCode = useCallback(async (raw: string) => {
    setError(null);
    setPreview(null);
    setAcceptedNotice(false);

    const parsed = joinCodeSchema.safeParse(raw);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || "Enter a valid 6-character code.");
      return;
    }

    setChecking(true);
    try {
      const info = await callPreviewTripByCode(parsed.data);
      setPreview(info);
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (user && initialCode && normalizeJoinCode(initialCode).length === 6) {
      void lookupCode(initialCode);
    }
  }, [user, initialCode, lookupCode]);

  const handleJoin = async () => {
    if (!preview) return;
    setError(null);
    setJoining(true);
    try {
      const res = await callJoinTrip(normalizeJoinCode(codeInput));
      router.push(`/trips/${res.tripId}`);
    } catch (err) {
      setError(formatFirebaseError(err));
      setJoining(false);
    }
  };

  if (loading || !user) {
    return (
      <div className="flex min-h-screen flex-col">
        <SiteHeader />
        <div className="flex flex-1 items-center justify-center text-sm text-slate-500">
          Loading…
        </div>
      </div>
    );
  }

  const canJoin =
    preview &&
    preview.status === "active" &&
    !preview.isFull &&
    (preview.alreadyMember || acceptedNotice);

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <SiteHeader />
      <main className="mx-auto w-full max-w-lg flex-1 px-4 py-8 sm:py-12">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to dashboard
        </Link>

        <Card className="mt-4 p-6">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
            <KeyRound className="h-5 w-5" />
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">Join a trip</h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Enter the 6-character code shared by your ride organiser to preview trip details
            before joining.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void lookupCode(codeInput);
            }}
            className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-end"
          >
            <div className="flex-1">
              <Input
                label="Join code"
                name="joinCode"
                placeholder="ABC-234"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                className="font-mono text-lg font-bold tracking-widest uppercase"
                autoComplete="off"
                data-testid="join-code-input"
              />
            </div>
            <Button type="submit" disabled={checking} data-testid="lookup-trip-btn">
              {checking ? "Checking…" : "Find trip"}
            </Button>
          </form>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-800"
              data-testid="join-error-alert"
            >
              {error}
            </div>
          )}

          {preview && (
            <div
              className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-5"
              data-testid="trip-preview-card"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Trip preview
                  </p>
                  <h2 className="mt-0.5 text-xl font-bold text-slate-900">{preview.name}</h2>
                  <p className="text-sm text-slate-600">
                    Organised by <strong className="text-slate-900">{preview.organiserName}</strong>
                  </p>
                  {preview.startName && preview.endName && (
                    <p className="mt-1 text-xs font-semibold text-violet-700">
                      {preview.startName} → {preview.endName}
                    </p>
                  )}
                  {preview.rideStatus === "started" && (
                    <span className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-bold text-violet-800">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-violet-600" />
                      Ride already started — join to sync live
                    </span>
                  )}
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    preview.status === "active"
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-rose-100 text-rose-800"
                  }`}
                >
                  {preview.status === "active"
                    ? preview.isFull
                      ? "Full"
                      : "Active"
                    : preview.status === "expired"
                    ? "Expired"
                    : "Ended"}
                </span>
              </div>

              <div className="mt-4 flex flex-wrap gap-4 text-xs text-slate-600 tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5" />
                  {preview.memberCount} / {preview.maxMembers} riders
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5" />
                  Expires {new Date(preview.expiresAt).toLocaleString()}
                </span>
              </div>

              {preview.status !== "active" ? (
                <p className="mt-4 rounded-xl bg-rose-100/70 p-3 text-xs font-medium text-rose-900">
                  This trip has {preview.status === "expired" ? "expired" : "ended"} and can no
                  longer be joined.
                </p>
              ) : preview.isFull && !preview.alreadyMember ? (
                <p className="mt-4 rounded-xl bg-rose-100/70 p-3 text-xs font-medium text-rose-900">
                  This trip has reached its maximum rider capacity.
                </p>
              ) : preview.alreadyMember ? (
                <Button
                  className="mt-5"
                  fullWidth
                  onClick={() => router.push(`/trips/${preview.tripId}`)}
                >
                  Already joined — open trip room
                  <ArrowRight className="h-4 w-4" />
                </Button>
              ) : (
                <>
                  <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-700">
                    <input
                      type="checkbox"
                      checked={acceptedNotice}
                      onChange={(e) => setAcceptedNotice(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-slate-900"
                      data-testid="accept-join-terms"
                    />
                    <span>
                      I understand that joining lets active trip members see my display name and
                      bike label. <strong>My location stays OFF</strong> until I explicitly turn
                      on sharing inside the trip room.
                    </span>
                  </label>

                  <Button
                    className="mt-4"
                    size="lg"
                    fullWidth
                    disabled={!canJoin || joining}
                    onClick={handleJoin}
                    data-testid="confirm-join-trip-btn"
                  >
                    {joining ? "Joining trip…" : "Join trip"}
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </>
              )}
            </div>
          )}

          <p className="mt-5 flex items-center gap-1.5 text-xs text-slate-500">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
            Join attempts are rate-limited and validated on the server.
          </p>
        </Card>
      </main>
    </div>
  );
}
