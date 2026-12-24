import React from "react";
import { LocationStatus } from "@/lib/types";
import { getStatusMeta } from "@/lib/validation";

export function StatusBadge({
  status,
  compact = false,
}: {
  status: LocationStatus;
  compact?: boolean;
}) {
  const meta = getStatusMeta(status);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${meta.badgeClass}`}
      title={meta.description}
    >
      <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
      {compact ? meta.shortLabel : meta.label}
    </span>
  );
}

export function Card({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-2xl border border-slate-200 bg-white shadow-xs ${className}`}
    >
      {children}
    </div>
  );
}
