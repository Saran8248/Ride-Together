import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { WebView, type WebViewMessageEvent, type WebViewProps } from "react-native-webview";

interface WebViewHandle {
  injectJavaScript: (script: string) => void;
}
const SafeWebView = WebView as unknown as React.ComponentType<
  WebViewProps & { ref?: React.Ref<WebViewHandle> }
>;
import { useTheme } from "@/theme/ThemeContext";
import type { RiderViewModel, TripRoute } from "@/types";
import type { LatLng } from "@/lib/distance";
import type { TripNativeMapHandle } from "./TripNativeMap";

export type MapLayerMode = "street" | "satellite";

interface LeafletMapWebViewProps {
  route: TripRoute | null;
  polyline: Array<[number, number]>;
  riders: RiderViewModel[];
  interactive: boolean;
  bottomInset: number;
  layerMode?: MapLayerMode;
  onSelectRider?: (uid: string) => void;
  mapRef?: React.Ref<TripNativeMapHandle>;
}

interface SerializedRider {
  uid: string;
  name: string;
  initials: string;
  color: string;
  lat: number;
  lng: number;
  stale: boolean;
  statusText: string;
}

function initialsOf(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

const LEAFLET_HTML = `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #eef1ef; overflow: hidden; }
    .leaflet-control-attribution { font-size: 9px !important; background: rgba(255,255,255,0.75) !important; }
    .rt-pin {
      width: 34px; height: 34px; border-radius: 50%;
      display: flex; align-items: center; justify-content: center;
      color: #fff; font-family: -apple-system, Roboto, sans-serif;
      font-weight: 800; font-size: 13px;
      border: 2.5px solid #fff;
      box-shadow: 0 2px 6px rgba(0,0,0,0.28);
    }
    .rt-pin.stale { opacity: 0.7; border-color: #f59e0b; background: #6b7280 !important; }
    .rt-endpoint {
      width: 24px; height: 24px; border-radius: 50%;
      display: flex; align-items: center; justify-content: center;
      color: #fff; font-size: 11px; font-weight: 800;
      border: 2px solid #fff;
      box-shadow: 0 2px 5px rgba(0,0,0,0.28);
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    var interactive = true;
    var map = L.map('map', {
      zoomControl: false,
      attributionControl: true
    }).setView([12.9716, 77.5946], 12);

    var streetLayer = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 19, attribution: 'Tiles © Esri' }
    ).addTo(map);

    var satLayer = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 19, attribution: 'Imagery © Esri' }
    );

    var routeGroup = L.layerGroup().addTo(map);
    var riderGroup = L.layerGroup().addTo(map);
    var hasAutoFitted = false;
    var lastBoundsPts = [];
    var currentBottomInset = 0;

    function applyInteractive(enabled) {
      interactive = !!enabled;
      if (enabled) {
        map.dragging.enable();
        map.touchZoom.enable();
        map.doubleClickZoom.enable();
        map.scrollWheelZoom.enable();
      } else {
        map.dragging.disable();
        map.touchZoom.disable();
        map.doubleClickZoom.disable();
        map.scrollWheelZoom.disable();
      }
    }

    function setLayer(mode) {
      if (mode === 'satellite') {
        if (map.hasLayer(streetLayer)) map.removeLayer(streetLayer);
        if (!map.hasLayer(satLayer)) satLayer.addTo(map);
      } else {
        if (map.hasLayer(satLayer)) map.removeLayer(satLayer);
        if (!map.hasLayer(streetLayer)) streetLayer.addTo(map);
      }
    }

    function fitPoints(pts) {
      if (!pts || pts.length === 0) return;
      if (pts.length === 1) {
        map.setView(pts[0], 15, { animate: true });
        return;
      }
      var b = L.latLngBounds(pts);
      map.fitBounds(b, {
        paddingTopLeft: [36, 72],
        paddingBottomRight: [36, Math.max(40, currentBottomInset + 24)],
        maxZoom: 16,
        animate: true
      });
    }

    window.RT_UPDATE = function(payload) {
      try {
        applyInteractive(payload.interactive);
        setLayer(payload.layerMode || 'street');
        currentBottomInset = payload.bottomInset || 0;

        routeGroup.clearLayers();
        riderGroup.clearLayers();
        var pts = [];

        if (payload.polyline && payload.polyline.length >= 2) {
          L.polyline(payload.polyline, {
            color: payload.routeCasing || '#FFFFFF',
            weight: 8,
            opacity: 0.95,
            lineCap: 'round',
            lineJoin: 'round'
          }).addTo(routeGroup);
          L.polyline(payload.polyline, {
            color: payload.routeColor || '#1F6344',
            weight: 5,
            opacity: 1,
            lineCap: 'round',
            lineJoin: 'round'
          }).addTo(routeGroup);
        }

        if (payload.start) {
          pts.push([payload.start.latitude, payload.start.longitude]);
          L.marker([payload.start.latitude, payload.start.longitude], {
            icon: L.divIcon({
              className: '',
              html: '<div class="rt-endpoint" style="background:' + (payload.routeColor || '#1F6344') + '">S</div>',
              iconSize: [24, 24],
              iconAnchor: [12, 12]
            })
          }).addTo(routeGroup);
        }

        if (payload.end) {
          pts.push([payload.end.latitude, payload.end.longitude]);
          L.marker([payload.end.latitude, payload.end.longitude], {
            icon: L.divIcon({
              className: '',
              html: '<div class="rt-endpoint" style="background:#DC2626">D</div>',
              iconSize: [24, 24],
              iconAnchor: [12, 12]
            })
          }).addTo(routeGroup);
        }

        (payload.riders || []).forEach(function(r) {
          pts.push([r.lat, r.lng]);
          var cls = r.stale ? 'rt-pin stale' : 'rt-pin';
          var m = L.marker([r.lat, r.lng], {
            icon: L.divIcon({
              className: '',
              html: '<div class="' + cls + '" style="background:' + r.color + '">' + r.initials + '</div>',
              iconSize: [34, 34],
              iconAnchor: [17, 17]
            })
          }).addTo(riderGroup);
          m.on('click', function() {
            if (window.ReactNativeWebView) {
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'selectRider', uid: r.uid }));
            }
          });
        });

        lastBoundsPts = pts;
        if (!hasAutoFitted && pts.length > 0) {
          hasAutoFitted = true;
          fitPoints(pts);
        }
      } catch (e) {}
    };

    window.RT_FIT_ALL = function() {
      fitPoints(lastBoundsPts);
    };

    window.RT_CENTER = function(lat, lng) {
      map.setView([lat, lng], 16, { animate: true });
    };
  </script>
</body>
</html>`;

export function LeafletMapWebView({
  route,
  polyline,
  riders,
  interactive,
  bottomInset,
  layerMode = "street",
  onSelectRider,
  mapRef,
}: LeafletMapWebViewProps) {
  const { colors } = useTheme();
  const webRef = useRef<WebViewHandle | null>(null);
  const [ready, setReady] = useState(false);

  const serializedRiders = useMemo<SerializedRider[]>(
    () =>
      riders
        .filter((r) => r.location !== null)
        .map((r) => ({
          uid: r.member.uid,
          name: r.member.displayName,
          initials: initialsOf(r.member.displayName),
          color: r.member.avatarColor || "#1F6344",
          lat: r.location!.latitude,
          lng: r.location!.longitude,
          stale: r.badgeStatus === "stale" || r.badgeStatus === "offline",
          statusText: r.relativeAge,
        })),
    [riders]
  );

  useEffect(() => {
    if (!ready || !webRef.current) return;
    const payload = {
      interactive,
      bottomInset,
      layerMode,
      routeColor: colors.routeLine,
      routeCasing: colors.routeCasing,
      start: route?.start ?? null,
      end: route?.end ?? null,
      polyline,
      riders: serializedRiders,
    };
    const js = `window.RT_UPDATE && window.RT_UPDATE(${JSON.stringify(payload)}); true;`;
    webRef.current.injectJavaScript(js);
  }, [ready, interactive, bottomInset, layerMode, colors.routeLine, colors.routeCasing, route?.start, route?.end, polyline, serializedRiders]);

  useImperativeHandle(mapRef, () => ({
    fitAll: () => {
      webRef.current?.injectJavaScript("window.RT_FIT_ALL && window.RT_FIT_ALL(); true;");
    },
    centerOn: (coords: LatLng) => {
      webRef.current?.injectJavaScript(
        `window.RT_CENTER && window.RT_CENTER(${coords.latitude}, ${coords.longitude}); true;`
      );
    },
  }));

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data) as { type?: string; uid?: string };
      if (msg.type === "selectRider" && msg.uid) {
        onSelectRider?.(msg.uid);
      }
    } catch {
      // Ignore malformed message
    }
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={interactive ? "auto" : "none"}>
      <SafeWebView
        ref={webRef}
        source={{ html: LEAFLET_HTML }}
        style={StyleSheet.absoluteFill}
        originWhitelist={["*"]}
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
        onLoadEnd={() => setReady(true)}
        onMessage={handleMessage}
      />
    </View>
  );
}
