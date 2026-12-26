# RideTogether Mobile (`mobile/`) — Android & iOS App

Built with **React Native + Expo Router + TypeScript (strict)** and connected to the **exact same Firebase backend** (Auth, Realtime Database, Cloud Functions, `database.rules.json`) as the Next.js website at the repository root.

Matches the **6-screen Light/Dark forest-green (`#1F6344`) RideTogether UI**:
1. **Live Map** (`app/(tabs)/map.tsx`) — full-bleed map, route polyline, avatar markers, floating trip pill + `Pause`/`Share` pill, `Riders on route` sheet with `Riding` / `Stopped` / `Stale` / `Offline` badges.
2. **My Trips** (`app/(tabs)/trips.tsx`) — Active hero card + `Open Map`, `+ Create Trip`, `Join with Code`, `Upcoming`, `Past Rides`.
3. **Trip Detail** (`app/trip/[tripId].tsx`) — map preview banner, joining code card (`Copy`/`Share`), organiser controls (`Start`/`Pause`/`End Trip`), `Riders` list, `Leave Trip`, sticky `View on Live Map`.
4. **Create Trip** (`app/trip/create.tsx`) — grouped form card with place search, consent-first `Share my live location` toggle (OFF by default), `Joining code ready` card.
5. **Join Trip** (`app/trip/join.tsx`) — code input + live preview + 3-point consent card + `Join & Share Location` / `Join Without Sharing`.
6. **You & Safety** (`app/(tabs)/you.tsx`) — Light/Dark theme toggle, profile editor, `Pause Location Sharing` (all trips), privacy & safety toggles, sign out & account deletion.

---

## Local Setup & Testing

```bash
cd mobile
cp .env.example .env
npm install --legacy-peer-deps

# Automated checks
npm run typecheck
npm test

# Start Expo (use a dev build for background GPS!)
npm start
```

> **Android emulator tip:** `10.0.2.2` maps to your PC's `localhost` for local Firebase Emulators. For a physical phone over Wi-Fi, replace `10.0.2.2` with your computer's local LAN IP (e.g., `192.168.1.10`) or connect your live Firebase project keys in `mobile/.env`.

---

## Generating an Installable Android APK (EAS Build)

`eas.json` is preconfigured with:
- **`development`** — Dev client APK (for testing native/background GPS while developing)
- **`preview`** — Standalone installable **Android APK** (`buildType: "apk"`)
- **`production`** — Signed Google Play **AAB** (`buildType: "app-bundle"`)

```bash
npm install --global eas-cli
eas login
eas build:configure

# Generate standalone APK for Android installation:
eas build --platform android --profile preview
```

### Important Before Public APK Release
1. Set live Firebase Web App env vars in `EAS Secrets` / `eas.json` (`EXPO_PUBLIC_FIREBASE_*`) with `EXPO_PUBLIC_USE_FIREBASE_EMULATOR=false`.
2. Deploy `database.rules.json` and Cloud Functions from the root repo (`firebase deploy --only database,functions`).
3. If using Google Maps tiles on Android production APK, add your restricted key under `expo.android.config.googleMaps.apiKey` in `app.json` (restricted by Android package `com.ridetogether.app` + SHA-1).
4. Test background GPS on at least 2 physical Android phones (screen locked, battery saver, GPS off, permission revoked, force-stop).
