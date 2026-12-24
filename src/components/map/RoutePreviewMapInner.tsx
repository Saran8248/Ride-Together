"use client";

import React, { useEffect, useRef } from "react";
import L from "leaflet";
import { RoutePoint } from "@/lib/types";

interface RoutePreviewMapInnerProps {
  start: RoutePoint | null;
  end: RoutePoint | null;
  polyline: Array<[number, number]>;
  onMapClick: (lat: number, lng: number) => void;
}

const PREVIEW_TILE_URL =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}";

export default function RoutePreviewMapInner({
  start,
  end,
  polyline,
  onMapClick,
}: RoutePreviewMapInnerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const clickCbRef = useRef(onMapClick);

  useEffect(() => {
    clickCbRef.current = onMapClick;
  }, [onMapClick]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;
    const map = L.map(el, {
      center: [13.18, 77.63],
      zoom: 10,
      zoomControl: true,
    });
    L.tileLayer(PREVIEW_TILE_URL, {
      attribution: "Tiles &copy; Esri &mdash; OSM contributors",
      maxZoom: 19,
      crossOrigin: true,
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    map.on("click", (e) => {
      clickCbRef.current(e.latlng.lat, e.latlng.lng);
    });
    mapRef.current = map;

    const timer = setTimeout(() => map.invalidateSize({ animate: false }), 150);

    return () => {
      clearTimeout(timer);
      layerRef.current?.clearLayers();
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerRef.current;
    if (!map || !group) return;
    group.clearLayers();

    const bounds: Array<[number, number]> = [];
    if (polyline.length >= 2) {
      L.polyline(polyline, {
        color: "#8B5CF6",
        weight: 12,
        opacity: 0.35,
        lineCap: "round",
      }).addTo(group);
      L.polyline(polyline, {
        color: "#C4B5FD",
        weight: 5,
        opacity: 0.96,
        lineCap: "round",
      }).addTo(group);
      bounds.push(...polyline);
    } else if (start && end) {
      const pair: Array<[number, number]> = [
        [start.latitude, start.longitude],
        [end.latitude, end.longitude],
      ];
      L.polyline(pair, { color: "#A78BFA", weight: 5, dashArray: "8 6" }).addTo(group);
      bounds.push(...pair);
    }

    if (start) {
      L.marker([start.latitude, start.longitude], {
        icon: L.divIcon({
          className: "rt-nav-marker",
          html: `<div class="rt-route-pin rt-route-pin--start"><span style="width:8px;height:8px;border-radius:9999px;background:#fff;"></span></div>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        }),
      }).addTo(group);
      bounds.push([start.latitude, start.longitude]);
    }

    if (end) {
      L.marker([end.latitude, end.longitude], {
        icon: L.divIcon({
          className: "rt-nav-marker",
          html: `<div class="rt-route-pin rt-route-pin--end"><span style="color:#fff;font-size:12px;font-weight:900;">★</span></div>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        }),
      }).addTo(group);
      bounds.push([end.latitude, end.longitude]);
    }

    if (bounds.length === 1) {
      map.setView(bounds[0], 13);
    } else if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [36, 36], maxZoom: 13 });
    }
  }, [start, end, polyline]);

  return <div ref={containerRef} className="rt-map-dark h-full w-full bg-[#12161f]" />;
}
