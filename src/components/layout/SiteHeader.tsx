"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Compass, LogOut, Menu, Settings, X } from "lucide-react";
import { useAuth } from "@/lib/auth/context";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";

export function SiteHeader() {
  const { user, profile, signOut, isEmulator } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleSignOut = async () => {
    await signOut();
    setMenuOpen(false);
    router.push("/");
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5 text-slate-900">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-amber-400 shadow-sm">
            <Compass className="h-5 w-5" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-lg font-bold tracking-tight">RideTogether</span>
            {isEmulator && (
              <span className="hidden rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800 sm:inline-block">
                Local
              </span>
            )}
          </div>
        </Link>

        {/* Desktop navigation */}
        <nav className="hidden items-center gap-1 md:flex">
          {user ? (
            <>
              <Link
                href="/dashboard"
                className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  pathname?.startsWith("/dashboard")
                    ? "bg-slate-100 text-slate-900"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                Dashboard
              </Link>
              <Link
                href="/join"
                className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  pathname?.startsWith("/join")
                    ? "bg-slate-100 text-slate-900"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                Join trip
              </Link>
              <Link
                href="/settings"
                className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  pathname?.startsWith("/settings")
                    ? "bg-slate-100 text-slate-900"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                Settings
              </Link>
              <div className="mx-2 h-5 w-px bg-slate-200" />
              <Link
                href="/settings"
                className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-slate-50"
              >
                <Avatar
                  name={profile?.displayName || user.email || "Rider"}
                  color={profile?.avatarColor || "#2563EB"}
                  size="sm"
                />
                <span className="max-w-32 truncate text-sm font-medium text-slate-800">
                  {profile?.displayName || "Rider"}
                </span>
              </Link>
              <Button variant="ghost" size="sm" onClick={handleSignOut} aria-label="Sign out">
                <LogOut className="h-4 w-4" />
                Sign out
              </Button>
            </>
          ) : (
            <>
              <Link
                href="/#how-it-works"
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              >
                How it works
              </Link>
              <Link
                href="/privacy"
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              >
                Privacy &amp; safety
              </Link>
              <div className="mx-2 h-5 w-px bg-slate-200" />
              <Link
                href="/login"
                className="inline-flex min-h-9 items-center justify-center rounded-lg px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100"
              >
                Sign in
              </Link>
              <Link
                href="/login?mode=signup"
                className="inline-flex min-h-9 items-center justify-center rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800"
              >
                Create account
              </Link>
            </>
          )}
        </nav>

        {/* Mobile menu button */}
        <button
          type="button"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 md:hidden"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
          aria-expanded={menuOpen}
        >
          {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile menu panel */}
      {menuOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-4 md:hidden">
          <div className="flex flex-col gap-2">
            {user ? (
              <>
                <div className="mb-2 flex items-center gap-3 rounded-xl bg-slate-50 p-3">
                  <Avatar
                    name={profile?.displayName || "Rider"}
                    color={profile?.avatarColor || "#2563EB"}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {profile?.displayName || "Rider"}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {profile?.bikeLabel || user.email}
                    </p>
                  </div>
                </div>
                <Link
                  href="/dashboard"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-xl px-4 py-3 text-sm font-semibold text-slate-900 hover:bg-slate-100"
                >
                  Dashboard
                </Link>
                <Link
                  href="/trips/new"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-xl px-4 py-3 text-sm font-semibold text-slate-900 hover:bg-slate-100"
                >
                  Create trip
                </Link>
                <Link
                  href="/join"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-xl px-4 py-3 text-sm font-semibold text-slate-900 hover:bg-slate-100"
                >
                  Join trip
                </Link>
                <Link
                  href="/settings"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-slate-900 hover:bg-slate-100"
                >
                  <Settings className="h-4 w-4 text-slate-500" />
                  Profile &amp; settings
                </Link>
                <Button variant="secondary" fullWidth onClick={handleSignOut}>
                  <LogOut className="h-4 w-4" />
                  Sign out
                </Button>
              </>
            ) : (
              <>
                <Link
                  href="/#how-it-works"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-xl px-4 py-3 text-sm font-semibold text-slate-900 hover:bg-slate-100"
                >
                  How it works
                </Link>
                <Link
                  href="/privacy"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-xl px-4 py-3 text-sm font-semibold text-slate-900 hover:bg-slate-100"
                >
                  Privacy &amp; safety
                </Link>
                <Link
                  href="/login"
                  onClick={() => setMenuOpen(false)}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-900"
                >
                  Sign in
                </Link>
                <Link
                  href="/login?mode=signup"
                  onClick={() => setMenuOpen(false)}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white"
                >
                  Create account
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
