# RideTogether (`ridetogether-app`) — Blueprint v1.0 Implementation

Android-first native group motorcycle trip coordination app built **strictly to the RideTogether Complete Product & Technical Implementation Blueprint (Version 1.0, 26 Dec 2026)**.

> **Note on repository layout:** The previous Next.js + Firebase + Google Maps prototype remains preserved intact at the repository root (`src/`, `functions/`, `mobile/`). This `ridetogether-app/` directory implements the uploaded PDF blueprint's exact stack: **React Native + Expo Router + TypeScript (strict) + Supabase (PostgreSQL, Auth, Realtime, RLS) + MapLibre React Native + `expo-location` / `expo-task-manager`**.

---

## Implemented Features

- **Authentication & Profiles (`app/(auth)/`, `app/(tabs)/profile.tsx`):**
  - Real Supabase email/password sign-up & sign-in with persistent AsyncStorage session
  - Display name & optional avatar URL editing
  - Privacy disclosure, retention summary, and controlled account deletion (`delete-account` Edge Function + `purge_my_account_data` RPC fallback)
- **Private Trip Rooms & Roles (`app/trip/`):**
  - Create room with title, optional note, start/destination search (Photon geocoder or current GPS), max riders (2–50), and invite expiry (1–168 hrs)
  - High-entropy random invite code generated server-side (`pgcrypto`); **only SHA-256 hash stored** in Postgres
  - Two-step **preview before join** (`preview_invite_code` → `redeem_invite_code`) handling invalid, expired, revoked, closed, full, and duplicate memberships
  - Host controls: Start trip (`waiting → active`), Complete, Cancel, regenerate/revoke invite code, remove member
  - Member controls: Leave trip (immediately stops GPS, revokes access, deletes live row)
  - Deep link scheme: `ridetogether://trip/join?code=XXXXX-XXXXX`
- **Consent-based Background GPS (`src/tasks/backgroundLocationTask.ts`, `src/services/locationService.ts`):**
  - `TaskManager.defineTask` registered at **module scope** (imported first in `app/_layout.tsx`)
  - Android foreground service with persistent notification
  - Prominent disclosure modal (`LocationDisclosureModal`) displayed **before** requesting location permissions
  - Validation per Blueprint §5.5: WGS84 bounds, timestamp skew check, accuracy metadata, impossible jump detection (`is_suspect`), separate `recorded_at` vs server-enforced `received_at`
  - Bounded local retry queue in AsyncStorage when offline
  - One row per `(trip_id, user_id)` upserted into `live_locations` (never a 1-second trail)
- **Live Map & Direct Distance (`src/features/map/TripMapView.tsx`):**
  - `@maplibre/maplibre-react-native` v11 with configurable compliant style URL + OSM attribution
  - Distinct rider markers; stale/offline markers styled differently and labelled `"Last known"`
  - Marker tap sheet with freshness badge, accuracy, speed (self), last update age, and **Haversine direct distance** explicitly labelled straight-line (not road distance)
  - **Centre on me** and **Fit all riders** controls (no aggressive auto-zoom)
  - Start/destination markers + GeoJSON road route polyline overlay
- **Configurable Road Routing & External Navigation (`src/services/routingService.ts`):**
  - Supports `osrm`, `openrouteservice`, or `none` via `.env`
  - Never invents fake routes or ETAs on provider failure
  - External navigation handoff via `geo:` / Apple Maps / Google Maps deep link
- **Security & Database (`supabase/`):**
  - `0001_initial_schema.sql` — `profiles`, `trips`, `trip_members`, `live_locations`, `trip_routes`, `trip_history`, `invite_attempts`
  - `0002_rls_and_rpcs.sql` — strict RLS on every table, membership helpers, `SECURITY DEFINER` RPCs, server-side `received_at` trigger, `supabase_realtime` publication
  - `tests/rls_verification.sql` — transactional Host / Member / Visitor / Left-Member isolation verification
  - `functions/delete-account/index.ts` — optional Supabase Edge Function (server-side `service_role` only)

---

## Required External Credentials & Setup

Nothing is mocked or faked. Configure the following before running against a live backend:

### 1. Create a Supabase project
1. Create a free-tier project at https://supabase.com
2. Run the SQL migrations in order in **SQL Editor**:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_rls_and_rpcs.sql`
3. Verify Auth → Providers → **Email** is enabled.
4. Run `supabase/tests/rls_verification.sql` in SQL Editor (it rolls back all synthetic test rows automatically) to confirm RLS isolation passes.
5. Verify **Database → Replication / Realtime** includes `trips`, `trip_members`, `live_locations`, `trip_routes`, and test Realtime privacy with a non-member account.
6. *(Optional for full Auth deletion)* Deploy the Edge Function:
   ```bash
   supabase functions deploy delete-account
   ```

### 2. Configure `.env`
Copy `.env.example` to `.env` inside `ridetogether-app/` and fill in:
- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY` *(anon/publishable key ONLY — never `service_role`!)*
- `EXPO_PUBLIC_MAP_STYLE_URL` — compliant MapLibre/OSM-derived style JSON (e.g., MapTiler, Stadia Maps, Protomaps, Geoapify, or self-hosted tiles). Do **not** use the standard public `tile.openstreetmap.org` server for high-volume production traffic.
- `EXPO_PUBLIC_MAP_ATTRIBUTION`
- `EXPO_PUBLIC_ROUTING_PROVIDER` (`osrm` | `openrouteservice` | `none`)
- `EXPO_PUBLIC_ROUTING_BASE_URL` (and `EXPO_PUBLIC_ROUTING_API_KEY` if using OpenRouteService)

---

## Android Native Permissions Explained

Configured in `app.json`:

| Permission | Why it is required |
|---|---|
| `ACCESS_COARSE_LOCATION` / `ACCESS_FINE_LOCATION` | Foreground GPS coordinates when user opts in to sharing or taps "Centre on me" / "Use my GPS" |
| `ACCESS_BACKGROUND_LOCATION` | Continuing location updates when the screen is locked during an active trip (requested ONLY after prominent disclosure) |
| `FOREGROUND_SERVICE` / `FOREGROUND_SERVICE_LOCATION` | Required by Android 14+ to run an active location foreground service with a persistent notification |
| `POST_NOTIFICATIONS` | Allows displaying the required persistent tracking notification on Android 13+ |
| `INTERNET` / `ACCESS_NETWORK_STATE` | Supabase Auth, Realtime, map tiles, and routing requests |

> **Platform limitations (Blueprint §5.2):** Background location depends on Android version, OEM battery management, user settings, permissions, and network signal. A foreground service improves continuity but **cannot guarantee tracking after force-stop, reboot, crash, or OS shutdown**.

---

## Development & Android Build Commands

> **Important:** Expo Go does **not** support custom native modules like `@maplibre/maplibre-react-native` or Android background foreground services. Use an **Expo Development Build / EAS Build**.

```bash
cd ridetogether-app
npm install --legacy-peer-deps

# Automated checks
npm run typecheck
npm test

# Create Android Development Build (APK) via EAS
npm install --global eas-cli
eas login
eas build:configure
eas build --platform android --profile development

# Or local Android build (requires Android Studio + Android SDK)
npx expo prebuild
npm run android
```

---

## Physical-Device Acceptance Test Checklist (Blueprint §10)

Test with **at least 2–3 physical Android phones**, separate user accounts, and mixed Wi-Fi/mobile networks:

- [ ] **Create room:** Host gets unique invite code; room belongs to host.
- [ ] **Join room:** Valid code joins after preview; invalid/expired/revoked/full codes rejected.
- [ ] **Private room:** Non-member cannot read trip, members, or coordinates (table query + Realtime).
- [ ] **Start sharing:** Prominent disclosure modal shown, consent accepted, persistent notification appears.
- [ ] **Live map:** Other joined members see marker move without manual refresh.
- [ ] **Distance:** Direct Haversine distance updates and explicitly says "direct".
- [ ] **Stale location:** Stopping updates transitions badge to Stale (30s) → Offline (2m) labelled "Last known".
- [ ] **Stop sharing:** Updates stop, row deleted, status changes to Not sharing.
- [ ] **Leave room:** Member immediately loses access to private room data and coordinates.
- [ ] **End trip:** Trip moves to Completed/Cancelled, sharing stops, live coordinates cleared.
- [ ] **Screen locked:** Foreground service continues while allowed by OS/battery settings.
- [ ] **Network loss:** Offline state shown; queued retries flush on reconnect; old location never shown as live.
- [ ] **Permission revoked:** Revoking location in Android settings stops updates and surfaces clear error.
- [ ] **Force-stop / reboot:** Verified honestly that OS halts tracking until user re-opens app and resumes.

---

## Known Limitations

- Public OSRM demo server (`router.project-osrm.org`) is for evaluation/testing only — switch to a self-hosted or commercial provider for production traffic.
- Real Android APK compilation, MapLibre native rendering, and locked-screen background GPS cannot be verified inside a desktop CLI environment without physical Android devices and live Supabase/tile credentials.
