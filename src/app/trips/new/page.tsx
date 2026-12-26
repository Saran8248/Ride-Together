"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Copy, Route, ShieldCheck } from "lucide-react";
import { useAuth } from "@/lib/auth/context";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { RouteLocationPicker } from "@/components/map/RouteLocationPicker";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { callCreateTrip } from "@/lib/firebase/trips";
import { formatDuration, formatRouteDistance } from "@/lib/routing";
import { CreateTripResult, TripRoute } from "@/lib/types";
import { createTripSchema, formatFirebaseError, formatJoinCode } from "@/lib/validation";

export default function CreateTripPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  const [name, setName] = useState("");
  const [durationHours, setDurationHours] = useState(24);
  const [maxMembers, setMaxMembers] = useState(12);
  const [route, setRoute] = useState<TripRoute | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState<CreateTripResult | null>(null);
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login?next=/trips/new");
    }
  }, [loading, user, router]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsed = createTripSchema.safeParse({
      name,
      durationHours: Number(durationHours),
      maxMembers: Number(maxMembers),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || "Check trip details.");
      return;
    }

    setSubmitting(true);
    try {
      const expiresAt = Date.now() + parsed.data.durationHours * 60 * 60 * 1000;
      const result = await callCreateTrip({
        name: parsed.data.name,
        expiresAt,
        maxMembers: parsed.data.maxMembers,
        route: route && (route.start || route.end) ? route : null,
      });
      setCreated(result);
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const inviteUrl = created
    ? `${typeof window !== "undefined" ? window.location.origin : process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/join/${created.joinCode}`
    : "";

  const copyText = async (text: string, type: "code" | "link") => {
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(type);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopyError("Clipboard access was blocked. Select the code or link and copy it manually.");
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

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8 sm:py-10">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to dashboard
        </Link>

        {!created ? (
          <Card className="mt-4 p-6">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Create a group ride
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Name your ride, set Start &amp; End locations like Google Maps (optional — you
              can also update them inside the trip room), and share the generated join code.
            </p>

            <form onSubmit={handleCreate} className="mt-6 space-y-6" noValidate>
              <Input
                label="Trip name"
                name="name"
                placeholder="e.g. Nandi Hills Sunrise Ride"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800">
                    <Route className="h-4 w-4 text-violet-600" />
                    Route — Start &amp; End location
                  </label>
                  <span className="text-xs text-slate-500">Optional</span>
                </div>
                <RouteLocationPicker value={route} onChange={setRoute} />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="durationHours"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Auto-expire after
                  </label>
                  <select
                    id="durationHours"
                    value={durationHours}
                    onChange={(e) => setDurationHours(Number(e.target.value))}
                    className="w-full min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-sm focus:border-slate-900 focus:outline-none"
                  >
                    <option value={6}>6 hours</option>
                    <option value={12}>12 hours</option>
                    <option value={24}>24 hours</option>
                    <option value={48}>2 days</option>
                    <option value={72}>3 days</option>
                    <option value={168}>7 days</option>
                  </select>
                </div>

                <Input
                  label="Max riders"
                  name="maxMembers"
                  type="number"
                  min={2}
                  max={50}
                  value={maxMembers}
                  onChange={(e) => setMaxMembers(Number(e.target.value))}
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-800"
                >
                  {error}
                </div>
              )}

              <Button type="submit" size="lg" fullWidth disabled={submitting}>
                {submitting ? "Creating trip…" : "Create trip & generate code"}
              </Button>
            </form>
          </Card>
        ) : (
          <Card className="mt-4 p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <Check className="h-6 w-6" />
            </div>
            <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
              Trip created!
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Share this join code with riders for{" "}
              <strong className="text-slate-900">{created.name}</strong>.
            </p>

            {route?.start && route?.end && (
              <div className="mx-auto mt-4 max-w-md rounded-xl border border-violet-200 bg-violet-50 px-4 py-2.5 text-xs font-medium text-violet-950">
                <p className="truncate">
                  <strong>{route.start.name}</strong> → <strong>{route.end.name}</strong>
                </p>
                {route.distanceMeters && (
                  <p className="mt-0.5 text-violet-700 tabular-nums">
                    {formatRouteDistance(route.distanceMeters)} · ~
                    {formatDuration(route.durationSeconds)} approx.
                  </p>
                )}
              </div>
            )}

            <div className="mt-6 rounded-2xl border-2 border-dashed border-amber-300 bg-amber-50 p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-800">
                Join code (shown once — save or share now)
              </p>
              <p
                className="mt-2 font-mono text-4xl font-extrabold tracking-[0.2em] text-slate-900 tabular-nums"
                data-testid="generated-join-code"
              >
                {formatJoinCode(created.joinCode)}
              </p>
              <div className="mt-4 flex flex-col justify-center gap-2 sm:flex-row">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => copyText(created.joinCode, "code")}
                >
                  {copied === "code" ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-600" />
                      Copied code
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      Copy code
                    </>
                  )}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => copyText(inviteUrl, "link")}
                >
                  {copied === "link" ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-600" />
                      Copied link
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      Copy invite link
                    </>
                  )}
                </Button>
              </div>
              {copyError && (
                <p role="alert" className="mt-3 text-xs font-medium text-rose-800">
                  {copyError}
                </p>
              )}
            </div>

            <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-slate-500">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              Only the SHA-256 hash of this code is stored in the database.
            </p>

            <div className="mt-6">
              <Link
                href={`/trips/${created.tripId}`}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-6 text-base font-semibold text-white hover:bg-slate-800"
                data-testid="open-created-trip-btn"
              >
                Open live ride map
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </Card>
        )}
      </main>
    </div>
  );
}
