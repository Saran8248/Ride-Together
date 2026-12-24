"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Crosshair,
  FlaskConical,
  LogOut,
  MapPin,
  MapPinOff,
  Radio,
  ShieldAlert,
  StopCircle,
  Users,
} from "lucide-react";
import { useAuth } from "@/lib/auth/context";
import { ACTIVE_MAP_PROVIDER, GroupMap } from "@/components/map/GroupMap";
import { RiderList } from "@/components/trips/RiderList";
import { ConsentModal } from "@/components/trips/ConsentModal";
import { Button } from "@/components/ui/Button";
import {
  callEndTrip,
  callLeaveTrip,
  clearMyLocation,
  publishMyLocation,
  setMySharingEnabled,
  subscribeTripRoom,
} from "@/lib/firebase/trips";
import { buildMockRiders } from "@/lib/mock/demoRiders";
import {
  RiderLocation,
  RiderViewModel,
  Trip,
  TripEvent,
  TripMember,
} from "@/lib/types";
import {
  computeEffectiveStatus,
  formatFirebaseError,
  formatRelativeTime,
  shouldPublishLocation,
} from "@/lib/validation";

export default function TripRoomPage() {
  const params = useParams<{ tripId: string }>();
  const tripId = params?.tripId || "";
  const router = useRouter();
  const { user, loading } = useAuth();

  const [trip, setTrip] = useState<Trip | null>(null);
  const [members, setMembers] = useState<TripMember[]>([]);
  const [locations, setLocations] = useState<Record<string, RiderLocation>>({});
  const [events, setEvents] = useState<TripEvent[]>([]);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [roomLoaded, setRoomLoaded] = useState(false);

  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [focusTrigger, setFocusTrigger] = useState(0);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [showConsentModal, setShowConsentModal] = useState(false);
  const [geoNotice, setGeoNotice] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [simulateMockRiders, setSimulateMockRiders] = useState(false);
  const [mockTick, setMockTick] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isOnline, setIsOnline] = useState(true);

  const watchIdRef = useRef<number | null>(null);
  const lastPublishedRef = useRef<{
    latitude: number;
    longitude: number;
    recordedAt: number;
  } | null>(null);

  // Periodic tick so timestamps & stale indicators stay honest even when network goes quiet
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 5_000);
    return () => clearInterval(id);
  }, []);

  // Online/offline detector
  useEffect(() => {
    const update = () => setIsOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  // Optional mock rider animation (explicitly labelled "Simulated")
  useEffect(() => {
    if (!simulateMockRiders) return;
    const id = setInterval(() => setMockTick((t) => t + 1), 4_000);
    return () => clearInterval(id);
  }, [simulateMockRiders]);

  // Redirect unauthenticated visitors
  useEffect(() => {
    if (!loading && !user) {
      router.replace(`/login?next=${encodeURIComponent(`/trips/${tripId}`)}`);
    }
  }, [loading, user, router, tripId]);

  // Subscribe to Realtime Database trip room
  useEffect(() => {
    if (!user || !tripId) return;
    setRoomError(null);
    const unsub = subscribeTripRoom(tripId, {
      onTrip: (t) => {
        setTrip(t);
        setRoomLoaded(true);
      },
      onMembers: (m) => {
        setMembers(m);
        setRoomLoaded(true);
      },
      onLocations: (l) => setLocations(l),
      onEvents: (ev) => setEvents(ev),
      onError: (err) => {
        setRoomError(
          err.message.toLowerCase().includes("permission")
            ? "Access denied. Only active members of this trip can view its map and riders."
            : formatFirebaseError(err)
        );
        setRoomLoaded(true);
      },
    });
    return unsub;
  }, [user, tripId]);

  const myMember = useMemo(
    () => members.find((m) => m.uid === user?.uid) || null,
    [members, user?.uid]
  );
  const isOrganiser = Boolean(user && trip && trip.createdBy === user.uid);
  const isTripActive = trip?.status === "active";
  const isSharing = Boolean(myMember?.sharingEnabled && isTripActive);

  // Clean up geolocation watch
  const stopGeolocationWatch = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    lastPublishedRef.current = null;
  }, []);

  // Manage browser geolocation watcher strictly in sync with explicit consent state
  useEffect(() => {
    if (!user || !tripId || !isSharing) {
      stopGeolocationWatch();
      return;
    }

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoNotice("Your browser does not support Geolocation. You remain in the trip as not sharing.");
      return;
    }

    const handlePosition = async (pos: GeolocationPosition) => {
      const next = {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracyMeters: Number.isFinite(pos.coords.accuracy) ? Math.max(0, pos.coords.accuracy) : 50,
        speedMps:
          pos.coords.speed !== null && Number.isFinite(pos.coords.speed) && pos.coords.speed >= 0
            ? Math.min(pos.coords.speed, 120)
            : null,
        headingDegrees:
          pos.coords.heading !== null &&
          Number.isFinite(pos.coords.heading) &&
          pos.coords.heading >= 0 &&
          pos.coords.heading <= 360
            ? pos.coords.heading
            : null,
        recordedAt: pos.timestamp || Date.now(),
      };

      const decision = shouldPublishLocation(lastPublishedRef.current, next, Date.now());
      if (!decision.publish) return;

      lastPublishedRef.current = {
        latitude: next.latitude,
        longitude: next.longitude,
        recordedAt: next.recordedAt,
      };
      setGeoNotice(null);

      try {
        await publishMyLocation(tripId, user.uid, next);
      } catch (err) {
        setGeoNotice(`Could not publish location update: ${formatFirebaseError(err)}`);
      }
    };

    const handleError = async (err: GeolocationPositionError) => {
      if (err.code === err.PERMISSION_DENIED) {
        setGeoNotice(
          "Location permission was denied. You remain in the trip as 'not sharing'. Allow location in browser settings to try again."
        );
        try {
          await setMySharingEnabled(tripId, user.uid, false);
        } catch {
          // ignore
        }
      } else if (err.code === err.POSITION_UNAVAILABLE) {
        setGeoNotice("GPS signal unavailable right now. Last known position remains marked honestly.");
      } else if (err.code === err.TIMEOUT) {
        setGeoNotice("Waiting for GPS fix… move outdoors for a clearer signal.");
      }
    };

    watchIdRef.current = navigator.geolocation.watchPosition(handlePosition, handleError, {
      enableHighAccuracy: true,
      maximumAge: 5_000,
      timeout: 15_000,
    });

    return () => {
      stopGeolocationWatch();
    };
  }, [user, tripId, isSharing, stopGeolocationWatch]);

  const handleConfirmStartSharing = async () => {
    if (!user || !tripId) return;
    setShowConsentModal(false);
    setGeoNotice(null);
    setActionBusy(true);
    try {
      await setMySharingEnabled(tripId, user.uid, true);
    } catch (err) {
      setGeoNotice(formatFirebaseError(err));
    } finally {
      setActionBusy(false);
    }
  };

  const handleStopSharing = async () => {
    if (!user || !tripId) return;
    stopGeolocationWatch();
    setGeoNotice(null);
    setActionBusy(true);
    try {
      await setMySharingEnabled(tripId, user.uid, false);
      await clearMyLocation(tripId, user.uid);
    } catch (err) {
      setGeoNotice(formatFirebaseError(err));
    } finally {
      setActionBusy(false);
    }
  };

  const handleLeaveTrip = async () => {
    if (!tripId) return;
    const confirmed = window.confirm(
      "Leave this trip? Your access will be revoked and your live location will be removed immediately."
    );
    if (!confirmed) return;
    stopGeolocationWatch();
    setActionBusy(true);
    try {
      await callLeaveTrip(tripId);
      router.push("/dashboard");
    } catch (err) {
      setGeoNotice(formatFirebaseError(err));
      setActionBusy(false);
    }
  };

  const handleEndTrip = async () => {
    if (!tripId) return;
    const confirmed = window.confirm(
      "End this trip for everyone? Location sharing will stop immediately for all riders and active coordinates will be cleared."
    );
    if (!confirmed) return;
    stopGeolocationWatch();
    setActionBusy(true);
    try {
      await callEndTrip(tripId);
    } catch (err) {
      setGeoNotice(formatFirebaseError(err));
    } finally {
      setActionBusy(false);
    }
  };

  const riderViewModels = useMemo<RiderViewModel[]>(() => {
    const realList: RiderViewModel[] = members.map((member) => {
      const location = locations[member.uid] || null;
      const effectiveStatus = computeEffectiveStatus(member, location, nowMs);
      const ageMs = location?.serverReceivedAt
        ? Math.max(0, nowMs - location.serverReceivedAt)
        : null;
      return {
        member,
        location,
        effectiveStatus,
        ageMs,
        formattedUpdated: formatRelativeTime(location?.serverReceivedAt, nowMs),
        isCurrentUser: member.uid === user?.uid,
      };
    });

    if (!simulateMockRiders) return realList;

    const mockList: RiderViewModel[] = buildMockRiders(mockTick, nowMs).map(
      ({ member, location }) => {
        const effectiveStatus = computeEffectiveStatus(member, location, nowMs);
        const ageMs = location?.serverReceivedAt
          ? Math.max(0, nowMs - location.serverReceivedAt)
          : null;
        return {
          member,
          location,
          effectiveStatus,
          ageMs,
          formattedUpdated: formatRelativeTime(location?.serverReceivedAt, nowMs),
          isCurrentUser: false,
        };
      }
    );

    return [...realList, ...mockList];
  }, [members, locations, nowMs, user?.uid, simulateMockRiders, mockTick]);

  const sharingCount = riderViewModels.filter((r) => r.member.sharingEnabled).length;

  const handleSelectRider = useCallback((uid: string) => {
    setSelectedUid(uid);
    setFocusTrigger((t) => t + 1);
  }, []);

  if (loading || (!roomLoaded && !roomError)) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading trip room…
      </div>
    );
  }

  if (roomError || !trip) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 text-center">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-700">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-slate-900">
            {roomError ? "Trip unavailable" : "Trip not found"}
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            {roomError ||
              "This trip may have been deleted or you are not an active member."}
          </p>
          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
            <Link
              href="/dashboard"
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Back to dashboard
            </Link>
            <Link
              href="/join"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-900 hover:bg-slate-50"
            >
              Join with code
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-slate-100">
      {/* Top bar — crisp status + persistent sharing indicator */}
      <header className="z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-900 px-3 py-2.5 text-white sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            href="/dashboard"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20"
            aria-label="Back to dashboard"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-base font-bold leading-tight sm:text-lg">
                {trip.name}
              </h1>
              {!isTripActive && (
                <span className="shrink-0 rounded-full bg-rose-500/20 px-2 py-0.5 text-[11px] font-semibold text-rose-200">
                  Ended
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-300 tabular-nums">
              {members.length} active {members.length === 1 ? "member" : "members"} · Map:{" "}
              {ACTIVE_MAP_PROVIDER}
            </p>
          </div>
        </div>

        {/* Sharing pill & fast control */}
        <div className="flex items-center gap-2">
          {isTripActive ? (
            isSharing ? (
              <div
                className="flex items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-600/20 px-2.5 py-1.5"
                data-testid="sharing-active-indicator"
              >
                <span className="relative flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
                </span>
                <span className="hidden text-xs font-semibold text-emerald-100 sm:inline">
                  Sharing with {members.length} {members.length === 1 ? "rider" : "riders"}
                </span>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={handleStopSharing}
                  disabled={actionBusy}
                  data-testid="stop-sharing-btn"
                >
                  <StopCircle className="h-4 w-4" />
                  Stop
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <span
                  className="hidden items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-medium text-slate-200 md:inline-flex"
                  data-testid="sharing-off-indicator"
                >
                  <MapPinOff className="h-3.5 w-3.5 text-slate-400" />
                  Location not shared
                </span>
                <Button
                  variant="success"
                  size="sm"
                  onClick={() => setShowConsentModal(true)}
                  disabled={actionBusy}
                  data-testid="start-sharing-btn"
                >
                  <Radio className="h-4 w-4" />
                  Share location
                </Button>
              </div>
            )
          ) : (
            <span className="rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300">
              Trip ended · locations cleared
            </span>
          )}
        </div>
      </header>

      {/* Honest status banners */}
      {!isOnline && (
        <div className="flex shrink-0 items-center justify-center gap-2 bg-amber-500 px-4 py-1.5 text-xs font-semibold text-slate-950">
          <AlertTriangle className="h-3.5 w-3.5" />
          No internet connection — showing last received positions with stale labels.
        </div>
      )}
      {geoNotice && (
        <div
          role="status"
          className="flex shrink-0 items-center justify-between gap-2 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-950 border-b border-amber-200"
        >
          <span>{geoNotice}</span>
          <button
            type="button"
            onClick={() => setGeoNotice(null)}
            className="font-bold text-amber-900 underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main split layout: desktop side panel / mobile bottom collapsible drawer */}
      <div className="relative flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Map area */}
        <div className="relative min-h-[260px] flex-1">
          <GroupMap
            riders={riderViewModels}
            selectedUid={selectedUid}
            onSelectRider={handleSelectRider}
            focusTrigger={focusTrigger}
          />

          {/* Floating safety + recenter controls */}
          <div className="pointer-events-none absolute top-3 right-3 z-[400] flex flex-col items-end gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedUid(null);
                setFocusTrigger((t) => t + 1);
              }}
              className="pointer-events-auto inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white/95 px-3 text-xs font-semibold text-slate-900 shadow-md backdrop-blur hover:bg-white"
              title="Fit all opted-in riders"
            >
              <Crosshair className="h-4 w-4 text-slate-700" />
              Fit group
            </button>
            <button
              type="button"
              onClick={() => setSimulateMockRiders((v) => !v)}
              className={`pointer-events-auto inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold shadow-md backdrop-blur transition-colors ${
                simulateMockRiders
                  ? "border-amber-400 bg-amber-100 text-amber-950"
                  : "border-slate-200 bg-white/95 text-slate-700 hover:bg-white"
              }`}
              data-testid="toggle-mock-riders-btn"
              title="Toggle clearly-labelled simulated riders for testing the map"
            >
              <FlaskConical className="h-3.5 w-3.5" />
              {simulateMockRiders ? "Demo riders ON" : "Demo riders"}
            </button>
          </div>

          {riderViewModels.every((r) => !r.location || r.effectiveStatus === "not_sharing") && (
            <div className="pointer-events-none absolute inset-x-4 bottom-6 z-[400] flex justify-center">
              <div className="pointer-events-auto flex max-w-sm flex-col items-center gap-2 rounded-2xl border border-slate-200 bg-white/95 px-5 py-4 text-center shadow-lg backdrop-blur">
                <MapPin className="h-6 w-6 text-slate-400" />
                <p className="text-sm font-semibold text-slate-900">
                  No riders are sharing location yet
                </p>
                <p className="text-xs text-slate-600">
                  Tap <strong>Share location</strong> to opt in, or toggle{" "}
                  <strong>Demo riders</strong> to test the map with simulated coordinates.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Desktop side panel */}
        <aside className="hidden w-96 shrink-0 flex-col border-l border-slate-200 bg-white lg:flex">
          <TripPanelContent
            riderViewModels={riderViewModels}
            sharingCount={sharingCount}
            selectedUid={selectedUid}
            onSelectRider={handleSelectRider}
            events={events}
            isTripActive={Boolean(isTripActive)}
            isOrganiser={isOrganiser}
            actionBusy={actionBusy}
            onLeaveTrip={handleLeaveTrip}
            onEndTrip={handleEndTrip}
            simulateMockRiders={simulateMockRiders}
          />
        </aside>

        {/* Mobile collapsible drawer */}
        <div
          className={`flex shrink-0 flex-col border-t border-slate-200 bg-white transition-all lg:hidden ${
            mobileDrawerOpen ? "max-h-[58dvh]" : "max-h-14"
          }`}
        >
          <button
            type="button"
            onClick={() => setMobileDrawerOpen((o) => !o)}
            className="flex h-14 shrink-0 items-center justify-between px-4 text-left"
            aria-expanded={mobileDrawerOpen}
          >
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-slate-700" />
              <span className="text-sm font-bold text-slate-900">
                Riders ({riderViewModels.length})
              </span>
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                {sharingCount} sharing
              </span>
            </div>
            {mobileDrawerOpen ? (
              <ChevronDown className="h-5 w-5 text-slate-500" />
            ) : (
              <ChevronUp className="h-5 w-5 text-slate-500" />
            )}
          </button>

          {mobileDrawerOpen && (
            <div className="min-h-0 flex-1 overflow-y-auto border-t border-slate-100">
              <TripPanelContent
                riderViewModels={riderViewModels}
                sharingCount={sharingCount}
                selectedUid={selectedUid}
                onSelectRider={(uid) => {
                  handleSelectRider(uid);
                  setMobileDrawerOpen(false);
                }}
                events={events}
                isTripActive={Boolean(isTripActive)}
                isOrganiser={isOrganiser}
                actionBusy={actionBusy}
                onLeaveTrip={handleLeaveTrip}
                onEndTrip={handleEndTrip}
                simulateMockRiders={simulateMockRiders}
              />
            </div>
          )}
        </div>
      </div>

      <ConsentModal
        open={showConsentModal}
        tripName={trip.name}
        activeMemberCount={members.length}
        onConfirm={handleConfirmStartSharing}
        onCancel={() => setShowConsentModal(false)}
      />
    </div>
  );
}

function TripPanelContent({
  riderViewModels,
  sharingCount,
  selectedUid,
  onSelectRider,
  events,
  isTripActive,
  isOrganiser,
  actionBusy,
  onLeaveTrip,
  onEndTrip,
  simulateMockRiders,
}: {
  riderViewModels: RiderViewModel[];
  sharingCount: number;
  selectedUid: string | null;
  onSelectRider: (uid: string) => void;
  events: TripEvent[];
  isTripActive: boolean;
  isOrganiser: boolean;
  actionBusy: boolean;
  onLeaveTrip: () => void;
  onEndTrip: () => void;
  simulateMockRiders: boolean;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
            Group riders ({riderViewModels.length})
          </h2>
          <span className="text-xs font-medium text-slate-500">
            {sharingCount} opted in
          </span>
        </div>

        {simulateMockRiders && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            Showing simulated test riders along NH44 (Bengaluru → Nandi Hills) for map UI
            testing. Real trip members remain separate.
          </div>
        )}

        <RiderList
          riders={riderViewModels}
          selectedUid={selectedUid}
          onSelectRider={onSelectRider}
        />

        {/* Safety / browser notice */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
          <strong className="text-slate-800">Browser tracking notice:</strong> Closing or
          locking your browser tab can pause location updates. Use RideTogether only as a
          passenger or while safely stopped. All GPS estimates are approximate.
        </div>

        {/* Recent events */}
        {events.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400">
              Trip activity
            </h3>
            <ul className="space-y-1.5 text-xs text-slate-600">
              {events.slice(0, 6).map((ev) => (
                <li key={ev.eventId} className="flex items-center justify-between gap-2">
                  <span className="truncate">{describeEvent(ev)}</span>
                  <span className="shrink-0 text-[11px] text-slate-400 tabular-nums">
                    {formatRelativeTime(ev.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Footer trip controls */}
      {isTripActive && (
        <div className="shrink-0 space-y-2 border-t border-slate-200 bg-slate-50 p-4">
          {isOrganiser ? (
            <Button
              variant="danger"
              fullWidth
              disabled={actionBusy}
              onClick={onEndTrip}
              data-testid="end-trip-btn"
            >
              <StopCircle className="h-4 w-4" />
              End trip for everyone
            </Button>
          ) : (
            <Button
              variant="secondary"
              fullWidth
              disabled={actionBusy}
              onClick={onLeaveTrip}
              data-testid="leave-trip-btn"
            >
              <LogOut className="h-4 w-4" />
              Leave trip
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function describeEvent(ev: TripEvent): string {
  const actor = ev.metadata?.actorName || "Rider";
  switch (ev.type) {
    case "trip_created":
      return `${actor} created the trip`;
    case "member_joined":
      return `${actor} joined the trip`;
    case "member_left":
      return `${actor} left the trip`;
    case "sharing_started":
      return `${actor} started sharing`;
    case "sharing_stopped":
      return `${actor} stopped sharing`;
    case "trip_ended":
      return `${actor} ended the trip`;
    default:
      return "Trip updated";
  }
}
