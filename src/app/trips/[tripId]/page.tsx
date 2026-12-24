"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Crosshair,
  Flag,
  FlaskConical,
  LogOut,
  MapPin,
  MapPinOff,
  Megaphone,
  Moon,
  Pause,
  Play,
  Radio,
  Route as RouteIcon,
  Share2,
  ShieldAlert,
  Sun,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/lib/auth/context";
import { GroupMap } from "@/components/map/GroupMap";
import { RouteLocationPicker } from "@/components/map/RouteLocationPicker";
import { RiderList } from "@/components/trips/RiderList";
import { ConsentModal } from "@/components/trips/ConsentModal";
import { Button } from "@/components/ui/Button";
import {
  callEndTrip,
  callLeaveTrip,
  callSendStopRequest,
  callSetTripRoute,
  callUpdateRideStatus,
  clearMyLocation,
  publishMyLocation,
  setMySharingEnabled,
  subscribeTripRoom,
} from "@/lib/firebase/trips";
import { buildMockRiders } from "@/lib/mock/demoRiders";
import {
  computeGroupSpreadMeters,
  formatElapsedTimer,
  formatRouteDistance,
} from "@/lib/routing";
import {
  RiderLocation,
  RiderViewModel,
  Trip,
  TripEvent,
  TripMember,
  TripRoute,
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

  const [mapTheme, setMapTheme] = useState<"dark" | "light">("dark");
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [focusTrigger, setFocusTrigger] = useState(0);
  const [ridersOpen, setRidersOpen] = useState(false);
  const [showConsentModal, setShowConsentModal] = useState(false);
  const [showRouteModal, setShowRouteModal] = useState(false);
  const [draftRoute, setDraftRoute] = useState<TripRoute | null>(null);
  const [geoNotice, setGeoNotice] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [simulateMockRiders, setSimulateMockRiders] = useState(false);
  const [mockTick, setMockTick] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isOnline, setIsOnline] = useState(true);
  const [copiedLink, setCopiedLink] = useState(false);

  const watchIdRef = useRef<number | null>(null);
  const lastSeenStopEventRef = useRef<string | null>(null);
  const lastPublishedRef = useRef<{
    latitude: number;
    longitude: number;
    recordedAt: number;
  } | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 4500);
  }, []);

  // Tick every 1s so the synced ELAPSED timer & relative timestamps stay crisp
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1_000);
    return () => clearInterval(id);
  }, []);

  // Online/offline detection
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

  // Optional mock rider simulation
  useEffect(() => {
    if (!simulateMockRiders) return;
    const id = setInterval(() => setMockTick((t) => t + 1), 4_000);
    return () => clearInterval(id);
  }, [simulateMockRiders]);

  // Redirect unauthenticated users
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
      onEvents: (ev) => {
        setEvents(ev);
        const latestStop = ev.find((item) => item.type === "stop_requested");
        if (
          latestStop &&
          lastSeenStopEventRef.current &&
          latestStop.eventId !== lastSeenStopEventRef.current &&
          Date.now() - latestStop.createdAt < 15_000
        ) {
          showToast(
            `${latestStop.metadata?.actorName || "A rider"}: Please stop at the next safe place.`
          );
        }
        if (latestStop) {
          lastSeenStopEventRef.current = latestStop.eventId;
        }
      },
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
  }, [user, tripId, showToast]);

  const myMember = useMemo(
    () => members.find((m) => m.uid === user?.uid) || null,
    [members, user?.uid]
  );
  const isOrganiser = Boolean(user && trip && trip.createdBy === user.uid);
  const isTripActive = trip?.status === "active";
  const isSharing = Boolean(myMember?.sharingEnabled && isTripActive);

  // Elapsed timer synchronized across ALL riders & newly joining riders
  const elapsedMs = useMemo(() => {
    if (!trip) return 0;
    const base = trip.elapsedAccumulatedMs || 0;
    if (trip.rideStatus === "started" && trip.rideStartedAt) {
      return base + Math.max(0, nowMs - trip.rideStartedAt);
    }
    return base;
  }, [trip, nowMs]);

  const stopGeolocationWatch = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    lastPublishedRef.current = null;
  }, []);

  // Geolocation watcher strictly tied to explicit consent flag
  useEffect(() => {
    if (!user || !tripId || !isSharing) {
      stopGeolocationWatch();
      return;
    }

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoNotice(
        "Your browser does not support Geolocation. You remain in the trip as not sharing."
      );
      return;
    }

    const handlePosition = async (pos: GeolocationPosition) => {
      const next = {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracyMeters: Number.isFinite(pos.coords.accuracy)
          ? Math.max(0, pos.coords.accuracy)
          : 50,
        speedMps:
          pos.coords.speed !== null &&
          Number.isFinite(pos.coords.speed) &&
          pos.coords.speed >= 0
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
        setGeoNotice(
          "GPS signal unavailable right now. Last known position remains marked honestly."
        );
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

  const handleRideAction = async (action: "start" | "pause" | "resume") => {
    if (!tripId) return;
    setActionBusy(true);
    try {
      await callUpdateRideStatus(tripId, action);
      showToast(
        action === "start"
          ? "Ride started live for all riders!"
          : action === "pause"
          ? "Ride paused for the group."
          : "Ride resumed live for all riders!"
      );
    } catch (err) {
      setGeoNotice(formatFirebaseError(err));
    } finally {
      setActionBusy(false);
    }
  };

  const handleNotifyGroup = async () => {
    if (!tripId) return;
    setActionBusy(true);
    try {
      await callSendStopRequest(tripId);
      showToast("Sent safe-stop request to all active riders.");
    } catch (err) {
      setGeoNotice(formatFirebaseError(err));
    } finally {
      setActionBusy(false);
    }
  };

  const handleSaveRoute = async () => {
    if (!tripId || !draftRoute || (!draftRoute.start && !draftRoute.end)) return;
    setActionBusy(true);
    try {
      await callSetTripRoute(tripId, draftRoute);
      setShowRouteModal(false);
      setFocusTrigger((t) => t + 1);
      showToast("Route updated live for all riders.");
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
      "Finish this trip for everyone? Location sharing will stop immediately for all riders and active coordinates will be cleared."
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

  const handleCopyShareLink = async () => {
    try {
      const url = window.location.href;
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      showToast("Trip room link copied.");
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // ignore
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
  const spreadMeters = useMemo(
    () =>
      computeGroupSpreadMeters(
        riderViewModels
          .filter((r) => r.location && r.effectiveStatus !== "not_sharing")
          .map((r) => ({
            latitude: r.location!.latitude,
            longitude: r.location!.longitude,
          }))
      ),
    [riderViewModels]
  );

  const handleSelectRider = useCallback((uid: string) => {
    setSelectedUid(uid);
    setFocusTrigger((t) => t + 1);
  }, []);

  if (loading || (!roomLoaded && !roomError)) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-950 text-sm text-slate-400">
        Loading live ride map…
      </div>
    );
  }

  if (roomError || !trip) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 px-4 text-center text-white">
        <div className="max-w-md rounded-2xl border border-white/10 bg-slate-900 p-8 shadow-2xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/20 text-rose-400">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-xl font-bold">
            {roomError ? "Trip unavailable" : "Trip not found"}
          </h1>
          <p className="mt-2 text-sm text-slate-300">
            {roomError ||
              "This trip may have been deleted or you are not an active member."}
          </p>
          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
            <Link
              href="/dashboard"
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-violet-600 px-5 text-sm font-semibold text-white hover:bg-violet-500"
            >
              Back to dashboard
            </Link>
            <Link
              href="/join"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-white/15 bg-white/5 px-5 text-sm font-semibold text-white hover:bg-white/10"
            >
              Join with code
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isDark = mapTheme === "dark";
  const hasRoute = Boolean(trip.route?.start && trip.route?.end);
  const dateLabel = new Date(trip.createdAt).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

  const panelSurface = isDark
    ? "bg-[#11131a]/95 text-slate-100 border-white/10"
    : "bg-white/95 text-slate-900 border-slate-200";
  const floatingIconClass = isDark
    ? "bg-[#141720]/90 text-slate-100 border-white/12 hover:bg-[#1e2230]"
    : "bg-white/95 text-slate-800 border-slate-200 hover:bg-slate-50";

  return (
    <div
      className={`relative flex h-dvh w-full overflow-hidden ${
        isDark ? "bg-slate-950 text-white" : "bg-slate-100 text-slate-900"
      }`}
    >
      {/* Main Full-Bleed Map Viewport */}
      <div className="relative flex-1 min-w-0">
        <GroupMap
          riders={riderViewModels}
          route={trip.route}
          theme={mapTheme}
          selectedUid={selectedUid}
          onSelectRider={handleSelectRider}
          focusTrigger={focusTrigger}
        />

        {/* FLOATING TOP HEADER PILL (matches reference screenshot!) */}
        <header className="pointer-events-none absolute top-3 inset-x-3 z-[450] flex items-center gap-2 sm:top-4 sm:inset-x-4">
          <Link
            href="/dashboard"
            className={`pointer-events-auto inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border shadow-lg backdrop-blur-md transition-colors ${floatingIconClass}`}
            aria-label="Back to dashboard"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>

          <div
            className={`pointer-events-auto flex min-w-0 flex-1 items-center gap-2.5 rounded-full border px-3.5 py-2 shadow-xl backdrop-blur-md sm:max-w-xl ${panelSurface}`}
          >
            {/* Consent sharing quick toggle pill */}
            {isTripActive ? (
              isSharing ? (
                <button
                  type="button"
                  onClick={handleStopSharing}
                  disabled={actionBusy}
                  data-testid="stop-sharing-btn"
                  title="Sharing live location — tap to stop"
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 text-emerald-400 ring-1 ring-emerald-500/40 transition-colors hover:bg-emerald-500/30"
                >
                  <Radio className="h-4 w-4 animate-pulse" />
                  <span
                    className="hidden text-xs font-bold sm:inline"
                    data-testid="sharing-active-indicator"
                  >
                    Stop
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowConsentModal(true)}
                  disabled={actionBusy}
                  data-testid="start-sharing-btn"
                  title="Location not shared — tap to opt in"
                  className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-bold ring-1 transition-colors ${
                    isDark
                      ? "bg-white/10 text-slate-200 ring-white/15 hover:bg-emerald-500/25 hover:text-emerald-300"
                      : "bg-slate-100 text-slate-700 ring-slate-300 hover:bg-emerald-50 hover:text-emerald-700"
                  }`}
                >
                  <MapPinOff className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline" data-testid="sharing-off-indicator">
                    Share
                  </span>
                </button>
              )
            ) : (
              <span className="inline-flex h-8 shrink-0 items-center rounded-full bg-rose-500/20 px-2.5 text-[11px] font-bold text-rose-400">
                Ended
              </span>
            )}

            {/* Trip title + Route summary */}
            <button
              type="button"
              onClick={() => {
                if (isOrganiser && isTripActive) {
                  setDraftRoute(trip.route);
                  setShowRouteModal(true);
                }
              }}
              className="min-w-0 flex-1 text-left"
              title={isOrganiser && isTripActive ? "Tap to add or edit Start / End route" : undefined}
            >
              <div className="flex items-center gap-2">
                <p className="truncate text-sm font-bold leading-tight tabular-nums">
                  {trip.route?.distanceMeters
                    ? `${dateLabel} · ${formatRouteDistance(trip.route.distanceMeters)}`
                    : trip.name}
                </p>
                {trip.rideStatus === "started" && (
                  <span
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-violet-500/25 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-violet-300 ring-1 ring-violet-400/40"
                    data-testid="ride-live-badge"
                  >
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-violet-300" />
                    Live
                  </span>
                )}
                {trip.rideStatus === "paused" && (
                  <span
                    className="inline-flex shrink-0 items-center rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-300"
                    data-testid="ride-paused-badge"
                  >
                    Paused
                  </span>
                )}
              </div>
              <p
                className={`truncate text-xs ${
                  isDark ? "text-slate-400" : "text-slate-500"
                }`}
              >
                {hasRoute
                  ? `${trip.route!.start!.name} → ${trip.route!.end!.name}`
                  : isOrganiser && isTripActive
                  ? "Tap to add Start → End route"
                  : `${members.length} riders in trip`}
              </p>
            </button>
          </div>
        </header>

        {/* FLOATING LEFT-EDGE ACTION BUTTONS (matches reference screenshot!) */}
        <div className="pointer-events-none absolute top-18 left-3 z-[440] flex flex-col gap-2 sm:top-20 sm:left-4">
          <div className="pointer-events-auto flex flex-col gap-2">
            {/* Light / Dark map visibility toggle */}
            <button
              type="button"
              onClick={() => setMapTheme((t) => (t === "dark" ? "light" : "dark"))}
              className={`inline-flex h-11 w-11 items-center justify-center rounded-xl border shadow-lg backdrop-blur-md transition-colors ${floatingIconClass}`}
              aria-label={isDark ? "Switch to light map" : "Switch to dark map"}
              title={isDark ? "Switch to light daylight map" : "Switch to dark navigation map"}
              data-testid="map-theme-toggle"
            >
              {isDark ? <Sun className="h-5 w-5 text-amber-400" /> : <Moon className="h-5 w-5 text-slate-700" />}
            </button>

            {/* Share invite link */}
            <button
              type="button"
              onClick={handleCopyShareLink}
              className={`relative inline-flex h-11 w-11 items-center justify-center rounded-xl border shadow-lg backdrop-blur-md transition-colors ${
                isDark
                  ? "border-emerald-500/45 bg-emerald-950/75 text-emerald-400 hover:bg-emerald-900/70"
                  : "border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
              }`}
              title="Copy trip room link"
              aria-label="Copy trip room link"
            >
              {copiedLink ? <Check className="h-5 w-5" /> : <Share2 className="h-5 w-5" />}
              {isTripActive && (
                <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-slate-950" />
              )}
            </button>

            {/* Add / Edit Start-End route (organiser) */}
            {isOrganiser && isTripActive && (
              <button
                type="button"
                onClick={() => {
                  setDraftRoute(trip.route);
                  setShowRouteModal(true);
                }}
                className={`inline-flex h-11 w-11 items-center justify-center rounded-xl border shadow-lg backdrop-blur-md transition-colors ${floatingIconClass}`}
                title="Set Start & End route"
                aria-label="Set Start and End route"
                data-testid="edit-route-btn"
              >
                <RouteIcon className="h-5 w-5 text-violet-400" />
              </button>
            )}

            {/* Fit route & group */}
            <button
              type="button"
              onClick={() => {
                setSelectedUid(null);
                setFocusTrigger((t) => t + 1);
              }}
              className={`inline-flex h-11 w-11 items-center justify-center rounded-xl border shadow-lg backdrop-blur-md transition-colors ${floatingIconClass}`}
              title="Fit all riders and route"
              aria-label="Fit group and route"
            >
              <Crosshair className="h-5 w-5" />
            </button>

            {/* Toggle Demo Riders */}
            <button
              type="button"
              onClick={() => setSimulateMockRiders((v) => !v)}
              className={`inline-flex h-11 w-11 items-center justify-center rounded-xl border shadow-lg backdrop-blur-md transition-colors ${
                simulateMockRiders
                  ? "border-amber-400 bg-amber-500/25 text-amber-300"
                  : floatingIconClass
              }`}
              title={simulateMockRiders ? "Turn off simulated riders" : "Show simulated test riders"}
              aria-label="Toggle demo riders"
              data-testid="toggle-mock-riders-btn"
            >
              <FlaskConical className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Floating Honest Status / Toast Banners */}
        <div className="pointer-events-none absolute top-18 inset-x-16 z-[430] flex flex-col items-center gap-2 sm:top-20">
          {!isOnline && (
            <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full bg-amber-500 px-4 py-1.5 text-xs font-bold text-slate-950 shadow-lg">
              <AlertTriangle className="h-3.5 w-3.5" />
              Offline — showing last known positions
            </div>
          )}

          {geoNotice && (
            <div
              role="status"
              className="pointer-events-auto flex max-w-md items-center gap-2 rounded-2xl border border-amber-400/40 bg-slate-900/92 px-3.5 py-2 text-xs font-medium text-amber-200 shadow-lg backdrop-blur"
            >
              <span>{geoNotice}</span>
              <button
                type="button"
                onClick={() => setGeoNotice(null)}
                className="shrink-0 font-bold text-amber-400 underline"
              >
                OK
              </button>
            </div>
          )}

          {toast && (
            <div
              role="status"
              className="pointer-events-auto rounded-full border border-violet-400/40 bg-violet-950/92 px-4 py-1.5 text-xs font-semibold text-violet-100 shadow-xl backdrop-blur"
            >
              {toast}
            </div>
          )}

          {trip.rideStatus === "started" && !isSharing && isTripActive && (
            <button
              type="button"
              onClick={() => setShowConsentModal(true)}
              className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-emerald-400/50 bg-emerald-950/90 px-4 py-1.5 text-xs font-semibold text-emerald-200 shadow-xl backdrop-blur hover:bg-emerald-900"
            >
              <Radio className="h-3.5 w-3.5 animate-pulse text-emerald-400" />
              Ride is live — tap to share your location
            </button>
          )}
        </div>

        {/* Empty map helper hint */}
        {riderViewModels.every((r) => !r.location || r.effectiveStatus === "not_sharing") &&
          !hasRoute && (
            <div className="pointer-events-none absolute inset-x-4 bottom-48 z-[420] flex justify-center sm:bottom-52">
              <div
                className={`pointer-events-auto flex max-w-xs flex-col items-center gap-1.5 rounded-2xl border px-4 py-3 text-center shadow-xl backdrop-blur-md ${panelSurface}`}
              >
                <MapPin className="h-5 w-5 text-violet-400" />
                <p className="text-xs font-bold">No route or live GPS yet</p>
                <p className={`text-[11px] ${isDark ? "text-slate-400" : "text-slate-600"}`}>
                  Tap the <strong>Route</strong> icon to set Start → End, tap{" "}
                  <strong>Share</strong> to opt in, or tap the <strong>Flask</strong> icon for
                  simulated riders.
                </p>
              </div>
            </div>
          )}

        {/* FLOATING BOTTOM NAVIGATION HUD (matches reference screenshot!) */}
        <div className="pointer-events-none absolute inset-x-2 bottom-2 z-[450] flex justify-center sm:inset-x-4 sm:bottom-4">
          <div
            className={`pointer-events-auto w-full max-w-xl rounded-3xl border p-3 shadow-2xl backdrop-blur-xl ${panelSurface}`}
          >
            {/* Grab bar */}
            <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-slate-500/40" />

            {/* Stats Row: SPREAD | ROUTE | ELAPSED */}
            <div className="grid grid-cols-12 gap-2">
              <div
                className={`col-span-4 rounded-2xl border-2 px-3 py-2.5 ${
                  isDark
                    ? "border-violet-500/70 bg-violet-950/30"
                    : "border-violet-500 bg-violet-50"
                }`}
              >
                <p className="text-lg font-extrabold leading-tight tracking-tight tabular-nums sm:text-xl">
                  {spreadMeters !== null ? formatRouteDistance(spreadMeters) : "—"}
                </p>
                <p
                  className={`mt-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    isDark ? "text-violet-300" : "text-violet-700"
                  }`}
                >
                  Spread
                </p>
              </div>

              <div
                className={`col-span-8 grid grid-cols-2 divide-x rounded-2xl border px-3 py-2.5 ${
                  isDark
                    ? "divide-white/10 border-white/10 bg-white/[0.03]"
                    : "divide-slate-200 border-slate-200 bg-slate-50"
                }`}
              >
                <div className="pr-2">
                  <p className="text-base font-extrabold leading-tight tabular-nums sm:text-lg">
                    {trip.route?.distanceMeters
                      ? formatRouteDistance(trip.route.distanceMeters)
                      : "Not set"}
                  </p>
                  <p
                    className={`mt-0.5 text-[10px] font-bold uppercase tracking-wider ${
                      isDark ? "text-slate-400" : "text-slate-500"
                    }`}
                  >
                    Route
                  </p>
                </div>
                <div className="pl-3">
                  <p
                    className="text-base font-extrabold leading-tight tabular-nums sm:text-lg"
                    data-testid="hud-elapsed-timer"
                  >
                    {formatElapsedTimer(elapsedMs)}
                  </p>
                  <p
                    className={`mt-0.5 text-[10px] font-bold uppercase tracking-wider ${
                      isDark ? "text-slate-400" : "text-slate-500"
                    }`}
                  >
                    Elapsed
                  </p>
                </div>
              </div>
            </div>

            {/* Action Row: Riders | Notify | Start/Pause | Finish/Leave */}
            <div
              className={`mt-2.5 grid grid-cols-4 divide-x rounded-2xl border ${
                isDark
                  ? "divide-white/10 border-white/10 bg-white/[0.04]"
                  : "divide-slate-200 border-slate-200 bg-slate-50"
              }`}
            >
              <button
                type="button"
                onClick={() => setRidersOpen((o) => !o)}
                className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-l-2xl px-1 transition-colors ${
                  isDark ? "hover:bg-white/10" : "hover:bg-slate-200/70"
                }`}
                data-testid="hud-riders-btn"
              >
                <div className="flex items-center gap-1">
                  <Users className="h-4 w-4" />
                  <span className="text-xs font-bold tabular-nums">
                    {sharingCount}/{riderViewModels.length}
                  </span>
                </div>
                <span className={`text-[10px] font-semibold ${isDark ? "text-slate-400" : "text-slate-600"}`}>
                  Riders
                </span>
              </button>

              <button
                type="button"
                onClick={handleNotifyGroup}
                disabled={actionBusy || !isTripActive}
                className={`flex min-h-14 flex-col items-center justify-center gap-1 px-1 transition-colors disabled:opacity-45 ${
                  isDark ? "hover:bg-white/10" : "hover:bg-slate-200/70"
                }`}
                title="Send safe-stop request to active riders"
                data-testid="hud-notify-btn"
              >
                <Megaphone className="h-4 w-4" />
                <span className={`text-[10px] font-semibold ${isDark ? "text-slate-400" : "text-slate-600"}`}>
                  Notify
                </span>
              </button>

              {/* Synced Ride Start / Pause / Resume Control */}
              {isTripActive ? (
                isOrganiser ? (
                  trip.rideStatus === "started" ? (
                    <button
                      type="button"
                      onClick={() => handleRideAction("pause")}
                      disabled={actionBusy}
                      className="flex min-h-14 flex-col items-center justify-center gap-1 px-1 text-amber-400 transition-colors hover:bg-amber-500/15 disabled:opacity-50"
                      data-testid="hud-pause-ride-btn"
                    >
                      <Pause className="h-4 w-4" />
                      <span className="text-[10px] font-bold">Pause</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        handleRideAction(trip.rideStatus === "paused" ? "resume" : "start")
                      }
                      disabled={actionBusy}
                      className="flex min-h-14 flex-col items-center justify-center gap-1 px-1 text-emerald-400 transition-colors hover:bg-emerald-500/15 disabled:opacity-50"
                      data-testid="hud-start-ride-btn"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      <span className="text-[10px] font-bold">
                        {trip.rideStatus === "paused" ? "Resume" : "Start"}
                      </span>
                    </button>
                  )
                ) : (
                  <div
                    className={`flex min-h-14 flex-col items-center justify-center gap-1 px-1 ${
                      trip.rideStatus === "started"
                        ? "text-violet-400"
                        : trip.rideStatus === "paused"
                        ? "text-amber-400"
                        : isDark
                        ? "text-slate-400"
                        : "text-slate-500"
                    }`}
                    data-testid="hud-rider-sync-status"
                  >
                    {trip.rideStatus === "started" ? (
                      <Radio className="h-4 w-4 animate-pulse" />
                    ) : trip.rideStatus === "paused" ? (
                      <Pause className="h-4 w-4" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                    <span className="text-[10px] font-bold">
                      {trip.rideStatus === "started"
                        ? "Ride Live"
                        : trip.rideStatus === "paused"
                        ? "Paused"
                        : "Waiting"}
                    </span>
                  </div>
                )
              ) : (
                <div className="flex min-h-14 flex-col items-center justify-center gap-1 px-1 text-slate-500">
                  <Flag className="h-4 w-4" />
                  <span className="text-[10px] font-semibold">Ended</span>
                </div>
              )}

              {/* Finish (organiser) / Leave (rider) */}
              {isTripActive ? (
                isOrganiser ? (
                  <button
                    type="button"
                    onClick={handleEndTrip}
                    disabled={actionBusy}
                    className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-r-2xl px-1 text-rose-400 transition-colors hover:bg-rose-500/15 disabled:opacity-50"
                    data-testid="end-trip-btn"
                  >
                    <Flag className="h-4 w-4" />
                    <span className="text-[10px] font-bold">Finish</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleLeaveTrip}
                    disabled={actionBusy}
                    className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-r-2xl px-1 text-rose-400 transition-colors hover:bg-rose-500/15 disabled:opacity-50"
                    data-testid="leave-trip-btn"
                  >
                    <LogOut className="h-4 w-4" />
                    <span className="text-[10px] font-bold">Leave</span>
                  </button>
                )
              ) : (
                <Link
                  href="/dashboard"
                  className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-r-2xl px-1 text-slate-400 hover:bg-white/10"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span className="text-[10px] font-semibold">Exit</span>
                </Link>
              )}
            </div>

            {!isTripActive && (
              <p
                className="mt-2 text-center text-[11px] font-semibold text-rose-400"
                data-testid="trip-ended-label"
              >
                Trip ended · locations cleared
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Desktop Right Side Panel */}
      <aside className="hidden w-96 shrink-0 flex-col border-l border-slate-200 bg-white text-slate-900 lg:flex">
        <RiderPanelContent
          riderViewModels={riderViewModels}
          sharingCount={sharingCount}
          selectedUid={selectedUid}
          onSelectRider={handleSelectRider}
          events={events}
          simulateMockRiders={simulateMockRiders}
          trip={trip}
        />
      </aside>

      {/* Mobile Slide-Up Riders Drawer */}
      {ridersOpen && (
        <div
          className="fixed inset-0 z-[500] flex items-end bg-slate-950/60 backdrop-blur-xs lg:hidden"
          onClick={() => setRidersOpen(false)}
        >
          <div
            className="max-h-[75dvh] w-full overflow-hidden rounded-t-3xl bg-white text-slate-900 shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h2 className="text-base font-bold">
                Group Riders ({riderViewModels.length})
              </h2>
              <button
                type="button"
                onClick={() => setRidersOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                aria-label="Close riders list"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <RiderPanelContent
                riderViewModels={riderViewModels}
                sharingCount={sharingCount}
                selectedUid={selectedUid}
                onSelectRider={(uid) => {
                  handleSelectRider(uid);
                  setRidersOpen(false);
                }}
                events={events}
                simulateMockRiders={simulateMockRiders}
                trip={trip}
              />
            </div>
          </div>
        </div>
      )}

      {/* Route Edit Modal (organiser) */}
      {showRouteModal && (
        <div
          className="fixed inset-0 z-[550] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 text-slate-900 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-bold">Set Trip Route (Start → End)</h2>
              <button
                type="button"
                onClick={() => setShowRouteModal(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                aria-label="Close route editor"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <RouteLocationPicker value={draftRoute} onChange={setDraftRoute} compact />
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setShowRouteModal(false)}>
                Cancel
              </Button>
              <Button
                onClick={handleSaveRoute}
                disabled={actionBusy || !draftRoute || (!draftRoute.start && !draftRoute.end)}
                data-testid="save-route-btn"
              >
                {actionBusy ? "Saving…" : "Save & sync route"}
              </Button>
            </div>
          </div>
        </div>
      )}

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

function RiderPanelContent({
  riderViewModels,
  sharingCount,
  selectedUid,
  onSelectRider,
  events,
  simulateMockRiders,
  trip,
}: {
  riderViewModels: RiderViewModel[];
  sharingCount: number;
  selectedUid: string | null;
  onSelectRider: (uid: string) => void;
  events: TripEvent[];
  simulateMockRiders: boolean;
  trip: Trip;
}) {
  return (
    <div className="space-y-5 p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Group riders ({riderViewModels.length})
        </h2>
        <span className="text-xs font-semibold text-emerald-700">
          {sharingCount} opted in
        </span>
      </div>

      {trip.route?.start && trip.route?.end && (
        <div className="rounded-xl border border-violet-200 bg-violet-50 p-3 text-xs text-violet-950">
          <p className="font-bold text-violet-800">Planned route</p>
          <p className="mt-1">
            {trip.route.start.name} → {trip.route.end.name}
          </p>
          {trip.route.distanceMeters && (
            <p className="mt-0.5 text-violet-700 tabular-nums">
              {formatRouteDistance(trip.route.distanceMeters)} approx.
            </p>
          )}
        </div>
      )}

      {simulateMockRiders && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Showing simulated test riders along NH44 (Bengaluru → Nandi Hills) for map UI
          testing.
        </div>
      )}

      <RiderList
        riders={riderViewModels}
        selectedUid={selectedUid}
        onSelectRider={onSelectRider}
      />

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
        <strong className="text-slate-800">Safety notice:</strong> RideTogether is for
        passengers or riders while safely stopped. All GPS estimates are approximate and
        mobile browser tabs may pause updates in the background.
      </div>

      {events.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Trip activity
          </h3>
          <ul className="space-y-1.5 text-xs text-slate-600">
            {events.slice(0, 8).map((ev) => (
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
    case "route_updated":
      return `${actor} updated route`;
    case "ride_started":
      return `${actor} started the ride`;
    case "ride_paused":
      return `${actor} paused the ride`;
    case "ride_resumed":
      return `${actor} resumed the ride`;
    case "stop_requested":
      return `${actor}: Stop at next safe place`;
    case "trip_ended":
      return `${actor} finished the trip`;
    default:
      return "Trip updated";
  }
}
