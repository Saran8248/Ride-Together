"use client";

import React, { useEffect, useRef } from "react";
import L from "leaflet";
import { RoutePoint } from "@/lib/types";

interface RoutePreviewMapInnerProps {
  start: RoutePoint | null;
  end: RoutePoint | null;
  startAccuracyMeters?: number | null;
  polyline: Array<[number, number]>;
  onMapClick: (lat: number, lng: number) => void;
  onDragPoint?: (type: "start" | "end", lat: number, lng: number) => void;
}

const PREVIEW_TILE_URL =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}";

export default function RoutePreviewMapInner({
  start,
  end,
  startAccuracyMeters,
  polyline,
  onMapClick,
  onDragPoint,
}: RoutePreviewMapInnerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const clickCbRef = useRef(onMapClick);
  const dragCbRef = useRef(onDragPoint);

  useEffect(() => {
    clickCbRef.current = onMapClick;
  }, [onMapClick]);

  useEffect(() => {
    dragCbRef.current = onDragPoint;
  }, [onDragPoint]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;
    const map = L.map(el, {
      center: [13.18, 77.63],
      zoom: 11,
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
    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => map.invalidateSize({ animate: false }))
        : null;
    resizeObserver?.observe(el);

    return () => {
      clearTimeout(timer);
      resizeObserver?.disconnect();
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
        opacity: 0.28,
        lineCap: "round",
      }).addTo(group);
      L.polyline(polyline, {
        color: "#6D28D9",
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
      L.polyline(pair, { color: "#7C3AED", weight: 5, dashArray: "8 6" }).addTo(group);
      bounds.push(...pair);
    }

    if (start) {
      if (startAccuracyMeters && startAccuracyMeters > 0) {
        L.circle([start.latitude, start.longitude], {
          radius: Math.min(startAccuracyMeters, 800),
          color: startAccuracyMeters <= 35 ? "#059669" : "#D97706",
          fillColor: startAccuracyMeters <= 35 ? "#10B981" : "#F59E0B",
          fillOpacity: 0.14,
          weight: 1.5,
          opacity: 0.65,
        }).addTo(group);
      }

      const startMarker = L.marker([start.latitude, start.longitude], {
        draggable: true,
        title: "Drag to adjust Start location",
        icon: L.divIcon({
          className: "rt-nav-marker",
          html: `<div class="rt-route-pin rt-route-pin--start" title="Start (drag to adjust)"><span style="width:8px;height:8px;border-radius:9999px;background:#fff;"></span></div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        }),
      })
        .bindPopup(
          `<div style="font-family:Inter,sans-serif;font-size:12px;"><strong>START</strong> (drag pin to fine-tune)<br/>${start.name}</div>`
        )
        .addTo(group);

      startMarker.on("dragend", () => {
        const ll = startMarker.getLatLng();
        dragCbRef.current?.("start", ll.lat, ll.lng);
      });

      bounds.push([start.latitude, start.longitude]);
    }

    if (end) {
      const endMarker = L.marker([end.latitude, end.longitude], {
        draggable: true,
        title: "Drag to adjust Destination",
        icon: L.divIcon({
          className: "rt-nav-marker",
          html: `<div class="rt-route-pin rt-route-pin--end" title="Destination (drag to adjust)"><span style="color:#fff;font-size:12px;font-weight:900;">★</span></div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        }),
      })
        .bindPopup(
          `<div style="font-family:Inter,sans-serif;font-size:12px;"><strong>DESTINATION</strong> (drag pin to fine-tune)<br/>${end.name}</div>`
        )
        .addTo(group);

      endMarker.on("dragend", () => {
        const ll = endMarker.getLatLng();
        dragCbRef.current?.("end", ll.lat, ll.lng);
      });

      bounds.push([end.latitude, end.longitude]);
    }

    if (bounds.length === 1) {
      const zoom =
        startAccuracyMeters && startAccuracyMeters > 150
          ? 14
          : startAccuracyMeters && startAccuracyMeters <= 35
          ? 16
          : 15;
      map.setView(bounds[0], zoom);
    } else if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [44, 44], maxZoom: 14 });
    }
  }, [start, end, startAccuracyMeters, polyline]);

  // Crisp daylight Esri street map makes colonies, cross roads & landmarks crystal clear while picking!
  return <div ref={containerRef} className="h-full w-full bg-slate-200" />;
}
