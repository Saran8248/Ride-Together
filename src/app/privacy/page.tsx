import React from "react";
import { AlertTriangle, Clock, Lock, ShieldCheck, Trash2 } from "lucide-react";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { Card } from "@/components/ui/Card";

export default function PrivacyPage() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6 sm:py-14">
        <div className="inline-flex items-center gap-2 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
          <ShieldCheck className="h-3.5 w-3.5" />
          Consent, Privacy &amp; Riding Safety
        </div>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          Privacy &amp; Safety Policy
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          RideTogether treats location data as sensitive personal information. Here is exactly
          what we collect, who can see it, how long it is kept, and how to delete it.
        </p>

        <div className="mt-8 space-y-5">
          <Card className="p-6">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <Lock className="h-5 w-5 text-slate-700" />
              1. Consent and transparency
            </h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-slate-700">
              <li>
                Location sharing is <strong>OFF by default</strong> whenever you create or join
                a trip.
              </li>
              <li>
                Only active members of the same trip can view your name, bike label, and
                location — enforced by server-side Firebase Realtime Database security rules.
              </li>
              <li>
                You can pause or stop sharing at any time inside the trip room. Leaving a trip
                immediately revokes access and deletes your active location record.
              </li>
              <li>
                RideTogether never displays phone numbers on the group map and never supports
                hidden or covert tracking.
              </li>
            </ul>
          </Card>

          <Card className="p-6">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <Clock className="h-5 w-5 text-slate-700" />
              2. Data minimisation and retention
            </h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-slate-700">
              <li>
                <strong>Latest fix only (MVP):</strong> We store only your most recent GPS
                point (`latitude`, `longitude`, `accuracyMeters`, optional speed/heading, and
                timestamps) rather than a continuous route history.
              </li>
              <li>
                When an organiser ends a trip, active location records are purged immediately.
                Expired join codes and trip events are automatically cleaned up after 24 hours.
              </li>
              <li>
                All join codes are generated randomly and stored only as SHA-256 hashes.
              </li>
            </ul>
          </Card>

          <Card className="p-6">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <Trash2 className="h-5 w-5 text-slate-700" />
              3. Account &amp; data deletion
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-700">
              You can delete your account and associated profile/location data at any time
              from <strong>Profile &amp; settings</strong>. Deletion removes your active
              location records, revokes trip memberships, anonymises member snapshots, and
              removes your authentication account.
            </p>
          </Card>

          <Card className="border-amber-200 bg-amber-50 p-6">
            <h2 className="flex items-center gap-2 text-lg font-bold text-amber-950">
              <AlertTriangle className="h-5 w-5 text-amber-700" />
              4. Riding safety &amp; limitations
            </h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-amber-950/90">
              <li>
                RideTogether is intended for a passenger or a rider while safely stopped. Do
                not interact with the screen while moving.
              </li>
              <li>
                Always obey traffic laws, maintain safe spacing, and stop at safe locations.
              </li>
              <li>
                GPS positions are approximate and may be delayed or unavailable in low-signal
                areas. Stale coordinates are always labelled with their last-updated time.
              </li>
              <li>
                Mobile browsers may suspend or stop background tabs. The first version does not
                provide collision detection, emergency/SOS dispatch, or guaranteed tracking.
              </li>
            </ul>
          </Card>

          <Card className="p-6">
            <h2 className="text-base font-bold text-slate-900">
              India data-protection notice
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Before a public production launch, operators should obtain formal legal/privacy
              review for applicable Indian data-protection requirements, consumer terms, map
              provider terms, and location-data handling obligations. This page describes the
              engineering privacy controls implemented in RideTogether and is not legal advice.
            </p>
          </Card>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
