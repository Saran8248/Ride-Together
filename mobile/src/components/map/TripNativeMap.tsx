import React, { useImperativeHandle, useMemo, useRef } from "react";
import { StyleSheet, View } from "react-native";
import MapView, { Marker, Polyline, type Region } from "react-native-maps";
import { Flag, Play } from "lucide-react-native";
import { useTheme } from "@/theme/ThemeContext";
import { Avatar } from "@/components/ui/Avatar";
import type { RiderViewModel, TripRoute } from "@/types";
import type { LatLng } from "@/lib/distance";

export interface TripNativeMapHandle {
  fitAll: () => void;
  centerOn: (coords: LatLng) => void;
}

interface TripNativeMapProps {
  route: TripRoute | null;
  riders?: RiderViewModel[];
  interactive?: boolean;
  bottomInset?: number;
  onSelectRider?: (uid: string) => void;
  mapRef?: React.Ref<TripNativeMapHandle>;
}

const DEFAULT_REGION: Region = {
  latitude: 12.9716,
  longitude: 77.5946,
  latitudeDelta: 0.18,
  longitudeDelta: 0.18,
};

export function TripNativeMap({
  route,
  riders = [],
  interactive = true,
  bottomInset = 0,
  onSelectRider,
  mapRef,
}: TripNativeMapProps) {
  const { colors } = useTheme();
  const innerRef = useRef<MapView | null>(null);

  const polylineCoords = useMemo(
    () =>
      (route?.polyline ?? []).map(([latitude, longitude]) => ({
        latitude,
        longitude,
      })),
    [route?.polyline]
  );

  const pinnedRiders = useMemo(
    () => riders.filter((r) => r.location !== null),
    [riders]
  );

  const initialRegion = useMemo<Region>(() => {
    const firstRider = pinnedRiders[0]?.location;
    if (firstRider) {
      return {
        latitude: firstRider.latitude,
        longitude: firstRider.longitude,
        latitudeDelta: 0.08,
        longitudeDelta: 0.08,
      };
    }
    if (route?.start && route?.end) {
      const midLat = (route.start.latitude + route.end.latitude) / 2;
      const midLng = (route.start.longitude + route.end.longitude) / 2;
      const latDelta = Math.max(0.05, Math.abs(route.start.latitude - route.end.latitude) * 1.6);
      const lngDelta = Math.max(0.05, Math.abs(route.start.longitude - route.end.longitude) * 1.6);
      return { latitude: midLat, longitude: midLng, latitudeDelta: latDelta, longitudeDelta: lngDelta };
    }
    if (route?.start) {
      return { latitude: route.start.latitude, longitude: route.start.longitude, latitudeDelta: 0.1, longitudeDelta: 0.1 };
    }
    if (route?.end) {
      return { latitude: route.end.latitude, longitude: route.end.longitude, latitudeDelta: 0.1, longitudeDelta: 0.1 };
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

  useImperativeHandle(mapRef, () => ({
    fitAll,
    centerOn: (coords: LatLng) => {
      innerRef.current?.animateToRegion(
        {
          latitude: coords.latitude,
          longitude: coords.longitude,
          latitudeDelta: 0.025,
          longitudeDelta: 0.025,
        },
        450
      );
    },
  }));

  return (
    <MapView
      ref={innerRef}
      style={StyleSheet.absoluteFill}
      initialRegion={initialRegion}
      scrollEnabled={interactive}
      zoomEnabled={interactive}
      rotateEnabled={interactive}
      pitchEnabled={false}
      showsCompass={interactive}
      showsMyLocationButton={false}
      mapPadding={{ top: 0, right: 0, bottom: bottomInset, left: 0 }}
    >
      {polylineCoords.length >= 2 ? (
        <>
          <Polyline
            coordinates={polylineCoords}
            strokeColor={colors.routeCasing}
            strokeWidth={7}
            lineCap="round"
            lineJoin="round"
          />
          <Polyline
            coordinates={polylineCoords}
            strokeColor={colors.routeLine}
            strokeWidth={4}
            lineCap="round"
            lineJoin="round"
          />
        </>
      ) : null}

      {route?.start ? (
        <Marker
          coordinate={{ latitude: route.start.latitude, longitude: route.start.longitude }}
          title={route.start.name}
          anchor={{ x: 0.5, y: 0.5 }}
        >
          <View style={[styles.endpoint, { backgroundColor: colors.primary, borderColor: colors.white }]}>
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
          <View style={[styles.endpoint, { backgroundColor: colors.danger, borderColor: colors.white }]}>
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

const styles = StyleSheet.create({
  endpoint: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
});
