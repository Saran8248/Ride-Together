import React from "react";
import Link from "next/link";
import { Compass, ShieldCheck } from "lucide-react";

export function SiteFooter() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-slate-900">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-amber-400">
                <Compass className="h-4 w-4" />
              </div>
              <span className="font-bold tracking-tight">RideTogether</span>
            </div>
            <p className="max-w-md text-xs leading-relaxed text-slate-500">
              For passengers or riders while safely stopped. GPS positions are approximate and
              depend on device signal and network coverage. RideTogether does not provide
              collision detection or emergency response.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-5 text-sm font-medium text-slate-600">
            <Link href="/privacy" className="inline-flex items-center gap-1.5 hover:text-slate-900">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Privacy &amp; Safety
            </Link>
            <Link href="/login" className="hover:text-slate-900">
              Sign in
            </Link>
            <Link href="/dashboard" className="hover:text-slate-900">
              Dashboard
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
