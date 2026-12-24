"use client";

import React from "react";
import { Clock, MapPinOff, Navigation, Shield } from "lucide-react";
import { RiderViewModel } from "@/lib/types";
import { Avatar } from "@/components/ui/Avatar";
import { StatusBadge } from "@/components/ui/Card";
import { distanceMeters, formatApproxDistance, formatSpeedKmh } from "@/lib/validation";

interface RiderListProps {
  riders: RiderViewModel[];
  selectedUid: string | null;
  onSelectRider: (uid: string) => void;
}

export function RiderList({ riders, selectedUid, onSelectRider }: RiderListProps) {
  const myRider = riders.find((r) => r.isCurrentUser && r.location);

  if (riders.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
        No active riders yet. Share the join code with your group.
      </div>
    );
  }

  return (
    <ul className="space-y-2.5" aria-label="Trip riders">
      {riders.map((rider) => {
        const isSelected = selectedUid === rider.member.uid;
        const canFocus = Boolean(rider.location && rider.effectiveStatus !== "not_sharing");
        const approxDist =
          !rider.isCurrentUser && myRider?.location && rider.location && canFocus
            ? formatApproxDistance(
                distanceMeters(
                  myRider.location.latitude,
                  myRider.location.longitude,
                  rider.location.latitude,
                  rider.location.longitude
                )
              )
            : null;

        return (
          <li key={rider.member.uid}>
            <button
              type="button"
              onClick={() => onSelectRider(rider.member.uid)}
              className={`w-full rounded-xl border p-3.5 text-left transition-all focus-visible:outline-2 focus-visible:outline-amber-500 ${
                isSelected
                  ? "border-slate-900 bg-slate-50 ring-1 ring-slate-900/15"
                  : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70"
              }`}
              data-testid={`rider-card-${rider.member.uid}`}
            >
              <div className="flex items-start gap-3">
                <Avatar
                  name={rider.member.displayName}
                  color={rider.member.avatarColor}
                  size="md"
                  ringClass={
                    rider.effectiveStatus === "current"
                      ? "ring-2 ring-emerald-500 ring-offset-2"
                      : rider.effectiveStatus === "stale"
                      ? "ring-2 ring-amber-400 ring-offset-2"
                      : ""
                  }
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="truncate text-sm font-semibold text-slate-900">
                          {rider.member.displayName}
                        </span>
                        {rider.isCurrentUser && (
                          <span className="shrink-0 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                            You
                          </span>
                        )}
                        {rider.member.role === "organiser" && (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                            <Shield className="h-2.5 w-2.5" />
                            Organiser
                          </span>
                        )}
                      </div>
                      {rider.member.bikeLabel && (
                        <p className="truncate text-xs text-slate-500">
                          {rider.member.bikeLabel}
                        </p>
                      )}
                    </div>
                    <div className="shrink-0">
                      <StatusBadge status={rider.effectiveStatus} compact />
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 tabular-nums">
                    {canFocus && rider.location ? (
                      <>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" />
                          {rider.formattedUpdated}
                        </span>
                        <span>±{Math.round(rider.location.accuracyMeters)} m approx.</span>
                        {rider.location.speedMps !== null && (
                          <span className="inline-flex items-center gap-1">
                            <Navigation className="h-3 w-3" />
                            {formatSpeedKmh(rider.location.speedMps)}
                          </span>
                        )}
                        {approxDist && (
                          <span className="font-medium text-slate-700">{approxDist} away</span>
                        )}
                        {rider.location.isSimulated && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                            Simulated
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <MapPinOff className="h-3.5 w-3.5" />
                        Location not shared
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
