import React from "react";
import Link from "next/link";
import {
  Clock,
  Lock,
  MapPin,
  ShieldCheck,
  Smartphone,
  StopCircle,
  Users,
  ArrowRight,
  AlertTriangle,
} from "lucide-react";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { StatusBadge } from "@/components/ui/Card";

export default function LandingPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />

      <main className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden border-b border-slate-200 bg-slate-900 text-white">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_75%_20%,rgba(245,158,11,0.16),transparent_42%),radial-gradient(circle_at_20%_80%,rgba(16,185,129,0.14),transparent_42%)]" />
          <div className="relative mx-auto grid max-w-6xl gap-12 px-4 py-16 sm:px-6 sm:py-22 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-amber-300 backdrop-blur">
                <ShieldCheck className="h-3.5 w-3.5" />
                Consent-based group motorcycle ride coordination
              </div>
              <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:leading-[1.1]">
                Know where your riding group is, without repeated phone calls.
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
                Create a ride, share a 6-character code, and let every rider choose whether to
                share their live location. Honest timestamps and clear stale indicators show
                when someone is live, stopped, or out of network range.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link
                  href="/login?mode=signup"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-amber-500 px-6 text-base font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition-colors hover:bg-amber-400"
                >
                  Start a trip
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/join"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-6 text-base font-semibold text-white backdrop-blur transition-colors hover:bg-white/20"
                >
                  Join with code
                </Link>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-emerald-400" />
                  Sharing is off by default
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-amber-400" />
                  Stale positions never shown as live
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <StopCircle className="h-3.5 w-3.5 text-rose-400" />
                  Stop sharing in one tap
                </span>
              </div>
            </div>

            {/* Honest status preview card */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-white/15 bg-white/95 p-5 text-slate-900 shadow-2xl">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3.5">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Sample Trip Room
                    </p>
                    <p className="text-base font-bold text-slate-900">
                      Nandi Hills Sunrise Ride
                    </p>
                  </div>
                  <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
                    4 Riders
                  </span>
                </div>

                <div className="mt-4 space-y-2.5">
                  {[
                    {
                      name: "Arjun Rao",
                      bike: "RE Himalayan 450",
                      color: "#2563EB",
                      initials: "AR",
                      status: "current" as const,
                      detail: "Updated 4s ago · ±9 m approx.",
                    },
                    {
                      name: "Meera Nair",
                      bike: "KTM 390 Adv",
                      color: "#059669",
                      initials: "MN",
                      status: "stopped" as const,
                      detail: "Updated 8s ago · Tea stop",
                    },
                    {
                      name: "Arjun S.",
                      bike: "Scrambler 400X",
                      color: "#D97706",
                      initials: "AS",
                      status: "stale" as const,
                      detail: "Last seen 75s ago · weak signal",
                    },
                    {
                      name: "Kabir Verma",
                      bike: "BMW G310 GS",
                      color: "#7C3AED",
                      initials: "KV",
                      status: "not_sharing" as const,
                      detail: "Location not shared",
                    },
                  ].map((r) => (
                    <div
                      key={r.name}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                          style={{ backgroundColor: r.color }}
                        >
                          {r.initials}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {r.name}
                          </p>
                          <p className="truncate text-xs text-slate-500">
                            {r.bike} · {r.detail}
                          </p>
                        </div>
                      </div>
                      <StatusBadge status={r.status} compact />
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-center text-[11px] text-slate-500">
                  Preview illustration · Distinct initials &amp; bike labels, never phone numbers
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
          <div className="max-w-2xl">
            <p className="text-sm font-bold uppercase tracking-wider text-amber-700">
              How RideTogether works
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
              Simple coordination built for group rides
            </h2>
            <p className="mt-3 text-slate-600">
              No permanent tracking links, no cluttered feeds, and no guesswork when a rider
              drops off mobile data on a highway stretch.
            </p>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {[
              {
                step: "01",
                icon: Users,
                title: "Create a trip & share a code",
                body: "The organiser sets a trip name and optional end time. RideTogether generates a random 6-character code stored safely as a hash.",
              },
              {
                step: "02",
                icon: ShieldCheck,
                title: "Join & explicitly opt in",
                body: "Friends preview trip details before joining. Location sharing stays off until each rider taps to enable it for that specific trip.",
              },
              {
                step: "03",
                icon: MapPin,
                title: "Honest live map & clean exit",
                body: "Opted-in riders appear with last-updated time, accuracy, and stale/offline labels. Leaving or ending a trip immediately revokes access.",
              },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-amber-400">
                    <item.icon className="h-5 w-5" />
                  </div>
                  <span className="text-2xl font-extrabold text-slate-200 tabular-nums">
                    {item.step}
                  </span>
                </div>
                <h3 className="mt-5 text-lg font-bold text-slate-900">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Product principles */}
        <section className="border-y border-slate-200 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <div className="grid gap-10 lg:grid-cols-2 lg:items-center">
              <div>
                <p className="text-sm font-bold uppercase tracking-wider text-emerald-700">
                  Built around trust &amp; safety
                </p>
                <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
                  Privacy-first by architecture, not just promises
                </h2>
                <p className="mt-3 text-slate-600">
                  A live map that displays stale or inaccurate positions as current is worse
                  than a simpler map that clearly shows when each rider last updated.
                </p>
                <ul className="mt-6 space-y-3 text-sm text-slate-700">
                  {[
                    "Only active trip members can read member lists or locations — enforced by database security rules.",
                    "Riders can only write their own location record, never another member's.",
                    "MVP stores the latest fix only — no continuous route history saved by default.",
                    "Account and personal data deletion available anytime from Settings.",
                  ].map((text) => (
                    <li key={text} className="flex items-start gap-2.5">
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      <span>{text}</span>
                    </li>
                  ))}
                </ul>
                <Link
                  href="/privacy"
                  className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 underline decoration-amber-500 underline-offset-4 hover:text-amber-700"
                >
                  Read full privacy &amp; safety guidelines
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>

              <div className="space-y-4">
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                    <div>
                      <h3 className="text-sm font-bold text-amber-950">
                        Riding safety reminder
                      </h3>
                      <p className="mt-1 text-sm text-amber-900/90">
                        RideTogether is for a passenger or a rider while safely stopped. Never
                        read the map or tap controls while moving. This MVP does not provide
                        collision detection, SOS dispatch, or guaranteed tracking.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
                  <div className="flex items-start gap-3">
                    <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-slate-700" />
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Website MVP now · Native mobile next
                      </h3>
                      <p className="mt-1 text-sm text-slate-600">
                        Mobile browsers may suspend background tabs. Once this responsive
                        website MVP completes group pilot testing, the React Native / Expo
                        mobile app connects to the exact same backend for dependable on-the-go
                        tracking.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
