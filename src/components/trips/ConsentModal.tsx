"use client";

import React from "react";
import { AlertTriangle, Eye, Hand, ShieldCheck, X } from "lucide-react";
import { Button } from "@/components/ui/Button";

interface ConsentModalProps {
  open: boolean;
  tripName: string;
  activeMemberCount: number;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConsentModal({
  open,
  tripName,
  activeMemberCount,
  onConfirm,
  onCancel,
}: ConsentModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="consent-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close sharing notice"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <h2
          id="consent-modal-title"
          className="mt-4 text-xl font-bold tracking-tight text-slate-900"
        >
          Share your location for this trip?
        </h2>
        <p className="mt-1.5 text-sm text-slate-600">
          You are opting in to share your approximate live GPS position for{" "}
          <strong className="text-slate-900">{tripName}</strong>.
        </p>

        <ul className="mt-4 space-y-3 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
          <li className="flex items-start gap-2.5">
            <Eye className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
            <span>
              <strong>Who sees it:</strong> Only active members of this trip ({activeMemberCount}{" "}
              {activeMemberCount === 1 ? "rider" : "riders"} now). Your phone number is never shown.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <Hand className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
            <span>
              <strong>Latest position only:</strong> For MVP, RideTogether stores only your most
              recent fix, not a continuous route history. You can stop sharing anytime with one tap.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              <strong>Browser limit:</strong> Closing or locking your mobile browser tab can pause
              location updates. Keep RideTogether for passengers or while safely stopped.
            </span>
          </li>
        </ul>

        <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onCancel}>
            Stay not sharing
          </Button>
          <Button variant="success" onClick={onConfirm} data-testid="confirm-consent-btn">
            Start sharing location
          </Button>
        </div>
      </div>
    </div>
  );
}
