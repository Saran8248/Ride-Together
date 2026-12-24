"use client";

import React, { useEffect, useRef } from "react";
import L from "leaflet";
import { GroupMapProps } from "./types";
import { distanceMeters, getInitials, getStatusMeta } from "@/lib/validation";

const DEFAULT_CENTER: [number, number] = [13.22, 77.63];
const DEFAULT_ZOOM = 11;

const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';

function bearingDegrees(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const dLng = toRad(lng2 - lng1);
  const y = Math.sin(dLng) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export default function LeafletGroupMap({
  riders,
  route,
  theme = "dark",
  selectedUid,
  onSelectRider,
  focusTrigger,
}: GroupMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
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
      zoomControl: false,
      attributionControl: true,
    });

    const tile = L.tileLayer(TILE_URL, {
      attribution: TILE_ATTRIBUTION,
      maxZoom: 19,
    }).addTo(map);
    tileLayerRef.current = tile;

    routeLayerRef.current = L.layerGroup().addTo(map);
    const markersMap = markersRef.current;
    mapRef.current = map;

    return () => {
      markersMap.forEach(({ marker, circle }) => {
        marker.remove();
        circle?.remove();
      });
      markersMap.clear();
      routeLayerRef.current?.clearLayers();
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      routeLayerRef.current = null;
      didFitInitialRef.current = false;
    };
  }, []);

  // Dark / light theme switches instantly via CSS filter on tile pane (zero re-fetch!)

  // Render glowing violet route polyline, directional chevrons, Start & End pins
  useEffect(() => {
    const map = mapRef.current;
    const group = routeLayerRef.current;
    if (!map || !group) return;

    group.clearLayers();
    if (!route) return;

    const latLngs: Array<[number, number]> =
      route.polyline && route.polyline.length >= 2
        ? route.polyline
        : route.start && route.end
        ? [
            [route.start.latitude, route.start.longitude],
            [route.end.latitude, route.end.longitude],
          ]
        : [];

    if (latLngs.length >= 2) {
      // Soft outer violet glow
      L.polyline(latLngs, {
        color: "#8B5CF6",
        weight: 16,
        opacity: theme === "dark" ? 0.34 : 0.24,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(group);

      // Vivid navigation core
      L.polyline(latLngs, {
        color: theme === "dark" ? "#C4B5FD" : "#7C3AED",
        weight: 7,
        opacity: 0.96,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(group);

      // Directional chevron arrows along route
      const chevronCount = Math.min(10, Math.max(2, Math.floor(latLngs.length / 4)));
      const step = Math.max(1, Math.floor((latLngs.length - 1) / (chevronCount + 1)));
      for (let i = step; i < latLngs.length - 1; i += step) {
        const p1 = latLngs[i];
        const p2 = latLngs[Math.min(latLngs.length - 1, i + 1)];
        const angle = bearingDegrees(p1[0], p1[1], p2[0], p2[1]);
        const chevronIcon = L.divIcon({
          className: "rt-nav-marker",
          html: `<div class="rt-route-chevron" style="transform:rotate(${Math.round(angle)}deg)">▲</div>`,
          iconSize: [14, 14],
          iconAnchor: [7, 7],
        });
        L.marker(p1, { icon: chevronIcon, interactive: false }).addTo(group);
      }
    }

    if (route.start) {
      const startIcon = L.divIcon({
        className: "rt-nav-marker",
        html: `<div class="rt-route-pin rt-route-pin--start" title="Start"><span style="width:8px;height:8px;border-radius:9999px;background:#fff;"></span></div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });
      L.marker([route.start.latitude, route.start.longitude], { icon: startIcon })
        .bindPopup(
          `<div style="font-family:Inter,sans-serif;font-size:12px;"><strong>START</strong><br/>${escapeHtml(route.start.name)}</div>`
        )
        .addTo(group);
    }

    if (route.end) {
      const endIcon = L.divIcon({
        className: "rt-nav-marker",
        html: `<div class="rt-route-pin rt-route-pin--end" title="Destination"><span style="color:#fff;font-size:12px;font-weight:900;">★</span></div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });
      L.marker([route.end.latitude, route.end.longitude], { icon: endIcon })
        .bindPopup(
          `<div style="font-family:Inter,sans-serif;font-size:12px;"><strong>DESTINATION</strong><br/>${escapeHtml(route.end.name)}</div>`
        )
        .addTo(group);
    }

    if (!didFitInitialRef.current && latLngs.length >= 2) {
      map.fitBounds(L.latLngBounds(latLngs), {
        paddingTopLeft: [60, 128],
        paddingBottomRight: [40, 195],
        maxZoom: 13,
      });
      didFitInitialRef.current = true;
    }
  }, [route, theme]);

  // Sync rider markers + proximity clustering badges (+1, +2)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const visibleRiders = riders.filter(
      (r) => r.location && r.effectiveStatus !== "not_sharing"
    );
    const activeUids = new Set<string>();
    const boundsPoints: L.LatLngExpression[] = [];

    // Compute nearby overlap count for each rider
    const nearbyCounts = new Map<string, number>();
    for (const r of visibleRiders) {
      let extra = 0;
      for (const other of visibleRiders) {
        if (other.member.uid === r.member.uid) continue;
        const d = distanceMeters(
          r.location!.latitude,
          r.location!.longitude,
          other.location!.latitude,
          other.location!.longitude
        );
        if (d < 80) extra++;
      }
      nearbyCounts.set(r.member.uid, extra);
    }

    for (const rider of visibleRiders) {
      const uid = rider.member.uid;
      activeUids.add(uid);

      const { latitude, longitude, accuracyMeters, headingDegrees } = rider.location!;
      const latLng: [number, number] = [latitude, longitude];
      boundsPoints.push(latLng);

      const isSelected = uid === selectedUid;
      const meta = getStatusMeta(rider.effectiveStatus);
      const isLive = rider.effectiveStatus === "current";
      const extraCount = nearbyCounts.get(uid) || 0;

      let icon: L.DivIcon;
      if (rider.isCurrentUser) {
        // Purple directional navigation puck matching reference screenshot
        const rot = headingDegrees !== null && Number.isFinite(headingDegrees) ? Math.round(headingDegrees) : 0;
        icon = L.divIcon({
          className: "rt-nav-marker",
          html: `
            <div class="rt-self-puck">
              <span class="rt-self-halo"></span>
              <div class="rt-self-core" style="transform:rotate(${rot}deg)">
                <span class="rt-self-arrow"></span>
              </div>
            </div>
          `,
          iconSize: [56, 56],
          iconAnchor: [28, 28],
          popupAnchor: [0, -26],
        });
      } else {
        const stateClass =
          rider.effectiveStatus === "stale"
            ? "rt-rider-pin--stale"
            : rider.effectiveStatus === "unavailable"
            ? "rt-rider-pin--unavailable"
            : "";

        const borderColor = isLive ? "#10B981" : meta.markerColor;
        const iconHtml = `
          <div class="rt-rider-pin ${isSelected ? "rt-rider-pin--selected" : ""} ${stateClass}" style="background-color: ${rider.member.avatarColor}; border-color: ${borderColor};">
            ${isLive ? '<span class="rt-pulse-ring"></span>' : ""}
            <span>${getInitials(rider.member.displayName)}</span>
            ${extraCount > 0 ? `<span class="rt-cluster-badge">+${extraCount}</span>` : ""}
          </div>
        `;

        icon = L.divIcon({
          className: "rt-rider-marker",
          html: iconHtml,
          iconSize: [44, 44],
          iconAnchor: [22, 22],
          popupAnchor: [0, -24],
        });
      }

      const textMain = theme === "dark" ? "#f8fafc" : "#0f172a";
      const textMuted = theme === "dark" ? "#cbd5e1" : "#475569";

      const popupLines = [
        `<div style="min-width:175px;font-family:Inter,system-ui,sans-serif;">`,
        `<div style="font-weight:700;font-size:14px;color:${textMain};">${escapeHtml(rider.member.displayName)}${rider.isCurrentUser ? " (You)" : ""}</div>`,
        rider.member.bikeLabel
          ? `<div style="font-size:12px;color:${textMuted};margin-top:2px;">${escapeHtml(rider.member.bikeLabel)}</div>`
          : "",
        `<div style="margin-top:6px;display:flex;align-items:center;gap:6px;font-size:12px;">`,
        `<span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:${meta.markerColor};"></span>`,
        `<span style="font-weight:600;color:${textMain};">${escapeHtml(meta.label)}</span>`,
        `</div>`,
        `<div style="font-size:11px;color:${textMuted};margin-top:3px;">Updated ${escapeHtml(rider.formattedUpdated)} · ±${Math.round(accuracyMeters)}m approx.</div>`,
        rider.location!.isSimulated
          ? `<div style="font-size:10px;font-weight:700;color:#f59e0b;margin-top:4px;text-transform:uppercase;">Simulated test coordinate</div>`
          : "",
        `</div>`,
      ].join("");

      const existing = markersRef.current.get(uid);
      if (existing) {
        existing.marker.setLatLng(latLng);
        existing.marker.setIcon(icon);
        existing.marker.setPopupContent(popupLines);
        existing.marker.setZIndexOffset(rider.isCurrentUser ? 1200 : isSelected ? 1000 : isLive ? 250 : 100);

        if (accuracyMeters > 0) {
          if (existing.circle) {
            existing.circle.setLatLng(latLng);
            existing.circle.setRadius(Math.min(accuracyMeters, 400));
            existing.circle.setStyle({ color: meta.markerColor, fillColor: meta.markerColor });
          } else {
            existing.circle = L.circle(latLng, {
              radius: Math.min(accuracyMeters, 400),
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
          zIndexOffset: rider.isCurrentUser ? 1200 : isSelected ? 1000 : isLive ? 250 : 100,
          title: `${rider.member.displayName} — ${meta.label}`,
        })
          .bindPopup(popupLines)
          .on("click", () => onSelectRider(uid))
          .addTo(map);

        const circle =
          accuracyMeters > 0
            ? L.circle(latLng, {
                radius: Math.min(accuracyMeters, 400),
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

    markersRef.current.forEach(({ marker, circle }, uid) => {
      if (!activeUids.has(uid)) {
        marker.remove();
        circle?.remove();
        markersRef.current.delete(uid);
      }
    });

    if (!didFitInitialRef.current && boundsPoints.length > 0) {
      if (boundsPoints.length === 1) {
        map.setView(boundsPoints[0], 14);
      } else {
        map.fitBounds(L.latLngBounds(boundsPoints), { padding: [70, 90], maxZoom: 13 });
      }
      didFitInitialRef.current = true;
    }
  }, [riders, selectedUid, onSelectRider, theme]);

  // Explicit recenter / focus selected rider or full route+group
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

    const points: Array<[number, number]> = [];
    for (const r of riders) {
      if (r.location && r.effectiveStatus !== "not_sharing") {
        points.push([r.location.latitude, r.location.longitude]);
      }
    }
    if (route?.start) points.push([route.start.latitude, route.start.longitude]);
    if (route?.end) points.push([route.end.latitude, route.end.longitude]);

    if (points.length === 1) {
      map.flyTo(points[0], 14, { duration: 0.5 });
    } else if (points.length > 1) {
      map.fitBounds(L.latLngBounds(points), {
        paddingTopLeft: [60, 128],
        paddingBottomRight: [40, 195],
        maxZoom: 13,
      });
    }
  }, [focusTrigger, selectedUid, riders, route]);

  return (
    <div
      ref={containerRef}
      className={`h-full w-full ${theme === "dark" ? "rt-map-dark bg-slate-950" : "bg-slate-200"}`}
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
