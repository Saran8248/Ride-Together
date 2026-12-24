"use client";

import React, { useEffect, useRef } from "react";
import L from "leaflet";
import { GroupMapProps } from "./types";
import { getInitials, getStatusMeta } from "@/lib/validation";

const DEFAULT_CENTER: [number, number] = [13.22, 77.63]; // Bengaluru / Nandi Hills corridor
const DEFAULT_ZOOM = 11;

export default function LeafletGroupMap({
  riders,
  selectedUid,
  onSelectRider,
  focusTrigger,
}: GroupMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<Map<string, { marker: L.Marker; circle: L.Circle | null }>>(
    new Map()
  );
  const didFitInitialRef = useRef(false);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map);

    const markersMap = markersRef.current;
    mapRef.current = map;

    return () => {
      markersMap.forEach(({ marker, circle }) => {
        marker.remove();
        circle?.remove();
      });
      markersMap.clear();
      map.remove();
      mapRef.current = null;
      didFitInitialRef.current = false;
    };
  }, []);

  // Sync markers and accuracy circles when riders change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const activeUids = new Set<string>();
    const boundsPoints: L.LatLngExpression[] = [];

    for (const rider of riders) {
      if (!rider.location || rider.effectiveStatus === "not_sharing") {
        continue;
      }

      const uid = rider.member.uid;
      activeUids.add(uid);

      const { latitude, longitude, accuracyMeters } = rider.location;
      const latLng: [number, number] = [latitude, longitude];
      boundsPoints.push(latLng);

      const isSelected = uid === selectedUid;
      const meta = getStatusMeta(rider.effectiveStatus);
      const isLive = rider.effectiveStatus === "current";
      const stateClass =
        rider.effectiveStatus === "stale"
          ? "rt-rider-pin--stale"
          : rider.effectiveStatus === "unavailable"
          ? "rt-rider-pin--unavailable"
          : "";

      const iconHtml = `
        <div class="rt-rider-pin ${isSelected ? "rt-rider-pin--selected" : ""} ${stateClass}" style="background-color: ${rider.member.avatarColor}; border-color: ${isLive ? "#ffffff" : meta.markerColor};">
          ${isLive ? '<span class="rt-pulse-ring"></span>' : ""}
          <span>${getInitials(rider.member.displayName)}</span>
        </div>
      `;

      const icon = L.divIcon({
        className: "rt-rider-marker",
        html: iconHtml,
        iconSize: [44, 44],
        iconAnchor: [22, 22],
        popupAnchor: [0, -24],
      });

      const popupLines = [
        `<div style="min-width:170px;font-family:Inter,system-ui,sans-serif;">`,
        `<div style="font-weight:700;font-size:14px;color:#0f172a;">${escapeHtml(rider.member.displayName)}${rider.isCurrentUser ? " (You)" : ""}</div>`,
        rider.member.bikeLabel
          ? `<div style="font-size:12px;color:#475569;margin-top:2px;">${escapeHtml(rider.member.bikeLabel)}</div>`
          : "",
        `<div style="margin-top:6px;display:flex;align-items:center;gap:6px;font-size:12px;">`,
        `<span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:${meta.markerColor};"></span>`,
        `<span style="font-weight:600;color:#0f172a;">${escapeHtml(meta.label)}</span>`,
        `</div>`,
        `<div style="font-size:11px;color:#64748b;margin-top:3px;">Updated ${escapeHtml(rider.formattedUpdated)} · ±${Math.round(accuracyMeters)}m approx.</div>`,
        rider.location.isSimulated
          ? `<div style="font-size:10px;font-weight:600;color:#b45309;margin-top:4px;text-transform:uppercase;">Simulated test coordinate</div>`
          : "",
        `</div>`,
      ].join("");

      const existing = markersRef.current.get(uid);
      if (existing) {
        existing.marker.setLatLng(latLng);
        existing.marker.setIcon(icon);
        existing.marker.setPopupContent(popupLines);
        existing.marker.setZIndexOffset(isSelected ? 1000 : isLive ? 200 : 100);

        if (accuracyMeters > 0) {
          if (existing.circle) {
            existing.circle.setLatLng(latLng);
            existing.circle.setRadius(Math.min(accuracyMeters, 500));
            existing.circle.setStyle({ color: meta.markerColor, fillColor: meta.markerColor });
          } else {
            existing.circle = L.circle(latLng, {
              radius: Math.min(accuracyMeters, 500),
              color: meta.markerColor,
              fillColor: meta.markerColor,
              fillOpacity: 0.08,
              weight: 1,
              opacity: 0.35,
            }).addTo(map);
          }
        }
      } else {
        const marker = L.marker(latLng, {
          icon,
          zIndexOffset: isSelected ? 1000 : isLive ? 200 : 100,
          title: `${rider.member.displayName} — ${meta.label}`,
        })
          .bindPopup(popupLines)
          .on("click", () => onSelectRider(uid))
          .addTo(map);

        const circle =
          accuracyMeters > 0
            ? L.circle(latLng, {
                radius: Math.min(accuracyMeters, 500),
                color: meta.markerColor,
                fillColor: meta.markerColor,
                fillOpacity: 0.08,
                weight: 1,
                opacity: 0.35,
              }).addTo(map)
            : null;

        markersRef.current.set(uid, { marker, circle });
      }
    }

    // Remove stale markers no longer sharing
    markersRef.current.forEach(({ marker, circle }, uid) => {
      if (!activeUids.has(uid)) {
        marker.remove();
        circle?.remove();
        markersRef.current.delete(uid);
      }
    });

    // Auto-fit bounds once when first coordinates appear
    if (!didFitInitialRef.current && boundsPoints.length > 0) {
      if (boundsPoints.length === 1) {
        map.setView(boundsPoints[0], 14);
      } else {
        const bounds = L.latLngBounds(boundsPoints);
        map.fitBounds(bounds, { padding: [56, 56], maxZoom: 14 });
      }
      didFitInitialRef.current = true;
    }
  }, [riders, selectedUid, onSelectRider]);

  // Explicit recenter / focus selected rider trigger
  useEffect(() => {
    const map = mapRef.current;
    if (!map || focusTrigger === 0) return;

    if (selectedUid) {
      const target = riders.find((r) => r.member.uid === selectedUid && r.location);
      if (target?.location) {
        map.flyTo([target.location.latitude, target.location.longitude], 14, {
          duration: 0.5,
        });
        markersRef.current.get(selectedUid)?.marker.openPopup();
        return;
      }
    }

    const points = riders
      .filter((r) => r.location && r.effectiveStatus !== "not_sharing")
      .map((r) => [r.location!.latitude, r.location!.longitude] as [number, number]);
    if (points.length === 1) {
      map.flyTo(points[0], 14, { duration: 0.5 });
    } else if (points.length > 1) {
      map.fitBounds(L.latLngBounds(points), { padding: [56, 56], maxZoom: 14 });
    }
  }, [focusTrigger, selectedUid, riders]);

  return (
    <div
      ref={containerRef}
      className="h-full w-full"
      aria-label="Live group motorcycle ride map"
      data-testid="group-map-canvas"
    />
  );
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
