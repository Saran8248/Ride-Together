import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import Constants from "expo-constants";
import MapView, { Marker, Polyline, PROVIDER_GOOGLE, type Region } from "react-native-maps";
import { Flag, Play } from "lucide-react-native";
import { useTheme } from "@/theme/ThemeContext";
import { Avatar } from "@/components/ui/Avatar";
import { buildRoadRoute } from "@/lib/routing";
import { LeafletMapWebView, type MapLayerMode } from "./LeafletMapWebView";
import type { RiderViewModel, TripRoute } from "@/types";
import type { LatLng } from "@/lib/distance";

export type { MapLayerMode };

export interface TripNativeMapHandle {
  fitAll: () => void;
  centerOn: (coords: LatLng) => void;
}

interface TripNativeMapProps {
  route: TripRoute | null;
  riders?: RiderViewModel[];
  interactive?: boolean;
  bottomInset?: number;
  layerMode?: MapLayerMode;
  onSelectRider?: (uid: string) => void;
  mapRef?: React.Ref<TripNativeMapHandle>;
}

const DEFAULT_REGION: Region = {
  latitude: 12.9716,
  longitude: 77.5946,
  latitudeDelta: 0.18,
  longitudeDelta: 0.18,
};

/**
 * Unified RideTogether map component:
 * - Uses native Google Maps / Apple Maps when a native key is configured (or on iOS).
 * - Automatically uses crisp free Leaflet street/satellite tiles via WebView on Android
 *   APKs without a Google Maps API key — zero billing needed and zero crashes!
 */
export function TripNativeMap({
  route,
  riders = [],
  interactive = true,
  bottomInset = 0,
  layerMode = "street",
  onSelectRider,
  mapRef,
}: TripNativeMapProps) {
  const { colors } = useTheme();
  const innerRef = useRef<MapView | null>(null);
  const [upgradedPolyline, setUpgradedPolyline] = useState<Array<[number, number]> | null>(null);

  // Auto-upgrade any trip saved with only 2 straight-line points to full road-hugging geometry
  useEffect(() => {
    let cancelled = false;
    const rawLen = route?.polyline?.length ?? 0;
    if (route?.start && route?.end && rawLen <= 2) {
      buildRoadRoute(route.start, route.end)
        .then((full) => {
          if (!cancelled && full.polyline.length > 2) {
            setUpgradedPolyline(full.polyline);
          }
        })
        .catch(() => {
          // Keep existing points if offline
        });
    } else {
      setUpgradedPolyline(null);
    }
    return () => {
      cancelled = true;
    };
  }, [
    route?.start?.latitude,
    route?.start?.longitude,
    route?.end?.latitude,
    route?.end?.longitude,
    route?.polyline?.length,
  ]);

  const activePolyline = upgradedPolyline ?? route?.polyline ?? [];

  const hasAndroidGoogleMapsKey = Boolean(
    Constants.expoConfig?.android?.config?.googleMaps?.apiKey
  );
  const useLeafletFallback =
    Platform.OS === "android" &&
    Constants.appOwnership !== "expo" &&
    !hasAndroidGoogleMapsKey;

  const polylineCoords = useMemo(
    () =>
      activePolyline.map(([latitude, longitude]) => ({
        latitude,
        longitude,
      })),
    [activePolyline]
  );

  const pinnedRiders = useMemo(() => riders.filter((r) => r.location !== null), [riders]);

  const initialRegion = useMemo<Region>(() => {
    if (route?.start && route?.end) {
      const midLat = (route.start.latitude + route.end.latitude) / 2;
      const midLng = (route.start.longitude + route.end.longitude) / 2;
      const latDelta = Math.max(0.04, Math.abs(route.start.latitude - route.end.latitude) * 1.55);
      const lngDelta = Math.max(0.04, Math.abs(route.start.longitude - route.end.longitude) * 1.55);
      return {
        latitude: midLat,
        longitude: midLng,
        latitudeDelta: latDelta,
        longitudeDelta: lngDelta,
      };
    }
    const firstRider = pinnedRiders[0]?.location;
    if (firstRider) {
      return {
        latitude: firstRider.latitude,
        longitude: firstRider.longitude,
        latitudeDelta: 0.06,
        longitudeDelta: 0.06,
      };
    }
    if (route?.start) {
      return {
        latitude: route.start.latitude,
        longitude: route.start.longitude,
        latitudeDelta: 0.08,
        longitudeDelta: 0.08,
      };
    }
    if (route?.end) {
      return {
        latitude: route.end.latitude,
        longitude: route.end.longitude,
        latitudeDelta: 0.08,
        longitudeDelta: 0.08,
      };
    }
    return DEFAULT_REGION;
  }, []);

  const fitAll = () => {
    const pts: LatLng[] = [];
    for (const r of pinnedRiders) {
      if (r.location) pts.push({ latitude: r.location.latitude, longitude: r.location.longitude });
    }
    if (route?.start) pts.push({ latitude: route.start.latitude, longitude: route.start.longitude });
    if (route?.end) pts.push({ latitude: route.end.latitude, longitude: route.end.longitude });
    if (pts.length === 0) return;

    innerRef.current?.fitToCoordinates(pts, {
      edgePadding: { top: 96, right: 48, bottom: Math.max(60, bottomInset + 32), left: 48 },
      animated: true,
    });
  };

  useImperativeHandle(
    mapRef,
    () => ({
      fitAll,
      centerOn: (coords: LatLng) => {
        innerRef.current?.animateToRegion(
          {
            latitude: coords.latitude,
            longitude: coords.longitude,
            latitudeDelta: 0.015,
            longitudeDelta: 0.015,
          },
          450
        );
      },
    }),
    [pinnedRiders, route, bottomInset]
  );

  // Free crisp street/satellite Leaflet map for Android standalone APKs without Google Maps API key
  if (useLeafletFallback) {
    return (
      <LeafletMapWebView
        route={route}
        polyline={activePolyline}
        riders={riders}
        interactive={interactive}
        bottomInset={bottomInset}
        layerMode={layerMode}
        onSelectRider={onSelectRider}
        mapRef={mapRef}
      />
    );
  }

  return (
    <MapView
      ref={innerRef}
      style={StyleSheet.absoluteFill}
      provider={Platform.OS === "android" && hasAndroidGoogleMapsKey ? PROVIDER_GOOGLE : undefined}
      mapType={layerMode === "satellite" ? "hybrid" : "standard"}
      initialRegion={initialRegion}
      scrollEnabled={interactive}
      zoomEnabled={interactive}
      rotateEnabled={interactive}
      pitchEnabled={false}
      showsCompass={interactive}
      showsTraffic={false}
      showsBuildings={false}
      showsMyLocationButton={false}
      mapPadding={{ top: 0, right: 0, bottom: bottomInset, left: 0 }}
    >
      {polylineCoords.length >= 2 ? (
        <>
          <Polyline
            coordinates={polylineCoords}
            strokeColor={colors.routeCasing}
            strokeWidth={7.5}
            lineCap="round"
            lineJoin="round"
            geodesic={false}
          />
          <Polyline
            coordinates={polylineCoords}
            strokeColor={colors.routeLine}
            strokeWidth={4.5}
            lineCap="round"
            lineJoin="round"
            geodesic={false}
          />
        </>
      ) : null}

      {route?.start ? (
        <Marker
          coordinate={{ latitude: route.start.latitude, longitude: route.start.longitude }}
          title={route.start.name}
          anchor={{ x: 0.5, y: 0.5 }}
        >
          <View
            style={[
              markerStyles.endpoint,
              { backgroundColor: colors.primary, borderColor: colors.white },
            ]}
          >
            <Play size={11} color="#FFFFFF" fill="#FFFFFF" />
          </View>
        </Marker>
      ) : null}

      {route?.end ? (
        <Marker
          coordinate={{ latitude: route.end.latitude, longitude: route.end.longitude }}
          title={route.end.name}
          anchor={{ x: 0.5, y: 0.5 }}
        >
          <View
            style={[
              markerStyles.endpoint,
              { backgroundColor: colors.danger, borderColor: colors.white },
            ]}
          >
            <Flag size={12} color="#FFFFFF" />
          </View>
        </Marker>
      ) : null}

      {pinnedRiders.map((rider) => {
        const loc = rider.location!;
        const isStale = rider.badgeStatus === "stale" || rider.badgeStatus === "offline";
        return (
          <Marker
            key={rider.member.uid}
            coordinate={{ latitude: loc.latitude, longitude: loc.longitude }}
            title={rider.member.displayName}
            description={isStale ? `Last known · ${rider.relativeAge}` : rider.relativeAge}
            onPress={() => onSelectRider?.(rider.member.uid)}
            anchor={{ x: 0.5, y: 0.5 }}
            style={{ opacity: isStale ? 0.65 : 1 }}
          >
            <Avatar
              name={rider.member.displayName}
              color={isStale ? "#6B7280" : rider.member.avatarColor}
              size={38}
              borderColor={isStale ? "#F59E0B" : "#FFFFFF"}
            />
          </Marker>
        );
      })}
    </MapView>
  );
}

const markerStyles = StyleSheet.create({
  endpoint: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
});
