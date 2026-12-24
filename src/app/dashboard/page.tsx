"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Clock,
  KeyRound,
  Plus,
  Shield,
  Users,
} from "lucide-react";
import { useAuth } from "@/lib/auth/context";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { Card } from "@/components/ui/Card";
import { subscribeUserTrips } from "@/lib/firebase/trips";
import { UserTripSummary } from "@/lib/types";
import { formatRelativeTime } from "@/lib/validation";

export default function DashboardPage() {
  const { user, profile, loading } = useAuth();
  const router = useRouter();
  const [trips, setTrips] = useState<UserTripSummary[]>([]);
  const [loadingTrips, setLoadingTrips] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login?next=/dashboard");
    }
  }, [loading, user, router]);

  useEffect(() => {
    if (!user) return;
    setLoadingTrips(true);
    const unsub = subscribeUserTrips(
      user.uid,
      (list) => {
        setTrips(list);
        setLoadingTrips(false);
      },
      (err) => {
        setError(err.message);
        setLoadingTrips(false);
      }
    );
    return unsub;
  }, [user]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen flex-col">
        <SiteHeader />
        <div className="flex flex-1 items-center justify-center text-sm text-slate-500">
          Loading dashboard…
        </div>
      </div>
    );
  }

  const activeTrips = trips.filter((t) => t.status === "active");
  const pastTrips = trips.filter((t) => t.status !== "active");

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <SiteHeader />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-medium text-slate-500">
              Welcome back{profile?.bikeLabel ? ` · ${profile.bikeLabel}` : ""}
            </p>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900">
              {profile?.displayName || "Rider"}
            </h1>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/join"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900 shadow-xs hover:bg-slate-50"
            >
              <KeyRound className="h-4 w-4 text-amber-600" />
              Join with code
            </Link>
            <Link
              href="/trips/new"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white shadow-xs hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              Create trip
            </Link>
          </div>
        </div>

        {/* Quick actions */}
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <Link href="/trips/new" className="group">
            <Card className="h-full p-5 transition-all group-hover:border-slate-400 group-hover:shadow-sm">
              <div className="flex items-start justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-amber-400">
                  <Plus className="h-5 w-5" />
                </div>
                <ArrowRight className="h-5 w-5 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-900" />
              </div>
              <h2 className="mt-4 text-lg font-bold text-slate-900">Create a new trip</h2>
              <p className="mt-1 text-sm text-slate-600">
                Start a group ride and get a random 6-character code to invite your friends.
              </p>
            </Card>
          </Link>

          <Link href="/join" className="group">
            <Card className="h-full p-5 transition-all group-hover:border-slate-400 group-hover:shadow-sm">
              <div className="flex items-start justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                  <KeyRound className="h-5 w-5" />
                </div>
                <ArrowRight className="h-5 w-5 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-900" />
              </div>
              <h2 className="mt-4 text-lg font-bold text-slate-900">Join with invite code</h2>
              <p className="mt-1 text-sm text-slate-600">
                Enter the code from your organiser, review trip details, and join safely.
              </p>
            </Card>
          </Link>
        </div>

        {error && (
          <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            Could not load trips: {error}
          </div>
        )}

        {/* Active trips */}
        <section className="mt-10">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">
              Active trips{" "}
              <span className="ml-1.5 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800 tabular-nums">
                {activeTrips.length}
              </span>
            </h2>
          </div>

          {loadingTrips ? (
            <Card className="p-8 text-center text-sm text-slate-500">Loading trips…</Card>
          ) : activeTrips.length === 0 ? (
            <Card className="border-dashed p-8 text-center">
              <Users className="mx-auto h-8 w-8 text-slate-400" />
              <p className="mt-3 text-sm font-semibold text-slate-800">No active trips yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Create a new ride or enter a 6-character code to join your group.
              </p>
            </Card>
          ) : (
            <div className="grid gap-3">
              {activeTrips.map((trip) => (
                <Link key={trip.tripId} href={`/trips/${trip.tripId}`}>
                  <Card className="flex flex-col justify-between gap-3 p-4 transition-colors hover:border-slate-400 sm:flex-row sm:items-center">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-base font-bold text-slate-900">
                          {trip.name}
                        </h3>
                        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                          Active
                        </span>
                        {trip.rideStatus === "started" && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-bold text-violet-800">
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-violet-600" />
                            Ride live
                          </span>
                        )}
                        {trip.rideStatus === "paused" && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                            Paused
                          </span>
                        )}
                        {trip.role === "organiser" && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                            <Shield className="h-3 w-3" />
                            Organiser
                          </span>
                        )}
                      </div>
                      {trip.startName && trip.endName && (
                        <p className="mt-0.5 truncate text-xs font-medium text-violet-700">
                          {trip.startName} → {trip.endName}
                        </p>
                      )}
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 tabular-nums">
                        <Clock className="h-3.5 w-3.5" />
                        Joined {formatRelativeTime(trip.joinedAt)} · Expires{" "}
                        {new Date(trip.expiresAt).toLocaleString()}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-sm font-semibold text-slate-900">
                      Open room
                      <ArrowRight className="h-4 w-4" />
                    </span>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Past trips */}
        {pastTrips.length > 0 && (
          <section className="mt-10">
            <h2 className="mb-3 text-base font-bold text-slate-700">Ended trips</h2>
            <div className="grid gap-2.5">
              {pastTrips.map((trip) => (
                <Link key={trip.tripId} href={`/trips/${trip.tripId}`}>
                  <Card className="flex items-center justify-between gap-3 bg-white/70 p-4 opacity-85 hover:opacity-100">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-800">
                        {trip.name}
                      </p>
                      <p className="text-xs text-slate-500">Ended · locations purged</p>
                    </div>
                    <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                      Ended
                    </span>
                  </Card>
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
