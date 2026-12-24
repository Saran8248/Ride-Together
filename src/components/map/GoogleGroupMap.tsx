"use client";

import React, { useEffect, useRef, useState } from "react";
import { GroupMapProps } from "./types";
import { getInitials, getStatusMeta } from "@/lib/validation";

const GOOGLE_MAPS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "";

let googleMapsLoaderPromise: Promise<void> | null = null;

function loadGoogleMapsScript(apiKey: string): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.google?.maps) return Promise.resolve();
  if (googleMapsLoaderPromise) return googleMapsLoaderPromise;

  googleMapsLoaderPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}`;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Failed to load Google Maps JavaScript API."));
    document.head.appendChild(script);
  });

  return googleMapsLoaderPromise;
}

export default function GoogleGroupMap({
  riders,
  selectedUid,
  onSelectRider,
  focusTrigger,
}: GroupMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const markersRef = useRef<Map<string, google.maps.Marker>>(new Map());
  const infoWindowRef = useRef<google.maps.InfoWindow | null>(null);
  const didFitRef = useRef(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    loadGoogleMapsScript(GOOGLE_MAPS_KEY)
      .then(() => {
        if (!active || !containerRef.current || mapRef.current) return;
        mapRef.current = new google.maps.Map(containerRef.current, {
          center: { lat: 13.22, lng: 77.63 },
          zoom: 11,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
        });
        infoWindowRef.current = new google.maps.InfoWindow();
      })
      .catch((err) => {
        if (active) setLoadError(err instanceof Error ? err.message : "Map failed to load");
      });

    const markersMap = markersRef.current;
    return () => {
      active = false;
      markersMap.forEach((m) => m.setMap(null));
      markersMap.clear();
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !window.google?.maps) return;

    const activeUids = new Set<string>();
    const bounds = new google.maps.LatLngBounds();
    let count = 0;

    for (const rider of riders) {
      if (!rider.location || rider.effectiveStatus === "not_sharing") continue;
      const uid = rider.member.uid;
      activeUids.add(uid);

      const pos = { lat: rider.location.latitude, lng: rider.location.longitude };
      bounds.extend(pos);
      count++;

      const meta = getStatusMeta(rider.effectiveStatus);
      const isSelected = uid === selectedUid;
      const existing = markersRef.current.get(uid);

      const icon: google.maps.Symbol = {
        path: google.maps.SymbolPath.CIRCLE,
        fillColor: rider.member.avatarColor,
        fillOpacity: rider.effectiveStatus === "unavailable" ? 0.5 : rider.effectiveStatus === "stale" ? 0.78 : 1,
        strokeColor: isSelected ? "#0F172A" : meta.markerColor,
        strokeWeight: isSelected ? 4 : 3,
        scale: isSelected ? 18 : 15,
      };

      const label: google.maps.MarkerLabel = {
        text: getInitials(rider.member.displayName),
        color: "#FFFFFF",
        fontSize: "11px",
        fontWeight: "700",
      };

      if (existing) {
        existing.setPosition(pos);
        existing.setIcon(icon);
        existing.setLabel(label);
      } else {
        const marker = new google.maps.Marker({
          position: pos,
          map,
          icon,
          label,
          title: `${rider.member.displayName} (${meta.label})`,
        });
        marker.addListener("click", () => {
          onSelectRider(uid);
          infoWindowRef.current?.setContent(
            `<div style="font-family:Inter,sans-serif;font-size:13px;"><strong>${rider.member.displayName}</strong><br/>${rider.member.bikeLabel ? `${rider.member.bikeLabel}<br/>` : ""}${meta.label} · ${rider.formattedUpdated}</div>`
          );
          infoWindowRef.current?.open({ map, anchor: marker });
        });
        markersRef.current.set(uid, marker);
      }
    }

    markersRef.current.forEach((marker, uid) => {
      if (!activeUids.has(uid)) {
        marker.setMap(null);
        markersRef.current.delete(uid);
      }
    });

    if (!didFitRef.current && count > 0) {
      if (count === 1) {
        map.setCenter(bounds.getCenter());
        map.setZoom(14);
      } else {
        map.fitBounds(bounds, 56);
      }
      didFitRef.current = true;
    }
  }, [riders, selectedUid, onSelectRider]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || focusTrigger === 0 || !window.google?.maps) return;

    if (selectedUid) {
      const target = riders.find((r) => r.member.uid === selectedUid && r.location);
      if (target?.location) {
        map.panTo({ lat: target.location.latitude, lng: target.location.longitude });
        map.setZoom(14);
        return;
      }
    }

    const bounds = new google.maps.LatLngBounds();
    let count = 0;
    for (const r of riders) {
      if (r.location && r.effectiveStatus !== "not_sharing") {
        bounds.extend({ lat: r.location.latitude, lng: r.location.longitude });
        count++;
      }
    }
    if (count > 0) map.fitBounds(bounds, 56);
  }, [focusTrigger, selectedUid, riders]);

  if (loadError) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-slate-100 p-6 text-center text-sm text-slate-600">
        {loadError}
      </div>
    );
  }

  return <div ref={containerRef} className="h-full w-full" data-testid="group-map-canvas" />;
}
