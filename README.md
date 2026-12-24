# RideTogether

> *Know where your riding group is, without repeated phone calls.*

A consent-based group motorcycle ride coordination platform built from the **RideTogether Project Development Blueprint** — starting with a responsive Next.js website MVP, shared Firebase backend (Auth, Realtime Database, Cloud Functions, strict security rules), and a React Native / Expo mobile foundation ready for Phase 2.

---

## Core Principles

- **Consent first:** Location sharing is **OFF by default** for every trip. Each rider explicitly opts in inside the trip room and can stop sharing in one tap.
- **Honest location:** Every rider marker and card shows last-updated time, approximate GPS accuracy (`±Xm approx.`), and clear status (`Live`, `Stopped`, `Stale / delayed`, `Unavailable`, or `Not sharing`). Offline or stale coordinates are never presented as live.
- **Rider safety:** Designed for a passenger or a rider while safely stopped. Large touch controls (`44px–48px+`), no small precision taps, and no claims of collision detection, SOS dispatch, or guaranteed tracking.
- **Cross-platform backend:** One shared Firebase Auth, Realtime Database schema, and Cloud Functions backend serves both the Next.js website and the future Expo mobile app.

---

## Architecture & Folder Layout

```text
Ride Together/
├── src/
│   ├── app/
│   │   ├── page.tsx                 # Landing page
│   │   ├── login/page.tsx           # Sign in & Sign up
│   │   ├── dashboard/page.tsx       # Active & ended trips
│   │   ├── trips/new/page.tsx       # Create trip & share 6-char join code
│   │   ├── trips/[tripId]/page.tsx  # Live Trip Room (map + rider list + consent controls)
│   │   ├── join/page.tsx            # Join trip by code (preview + consent notice)
│   │   ├── join/[code]/page.tsx     # Direct invite link route
│   │   ├── settings/page.tsx        # Profile, bike label, avatar color & account deletion
│   │   └── privacy/page.tsx         # Privacy, retention, safety & compliance policy
│   ├── components/
│   │   ├── layout/                  # SiteHeader, SiteFooter
│   │   ├── map/                     # Map adapter (Google Maps JS API + Leaflet OSM fallback)
│   │   ├── trips/                   # RiderList, ConsentModal, JoinTripView
│   │   └── ui/                      # Button, Input, Avatar, Card, StatusBadge
│   └── lib/
│       ├── auth/                    # AuthProvider & useAuth hook
│       ├── firebase/                # Firebase Web SDK + Emulator wiring & trip services
│       ├── mock/                    # Clearly-labelled simulated rider fixture (NH44 route)
│       ├── types/                   # Shared TypeScript interfaces & thresholds
│       └── validation/              # Zod schemas, Haversine, drift filter & freshness logic
├── functions/                       # Trusted Firebase Cloud Functions (TypeScript)
│   └── src/
│       ├── helpers.ts               # Random join-code generator, SHA-256 hashing, sanitizers
│       ├── helpers.test.ts          # Cloud Functions unit tests
│       └── index.ts                 # createTrip, previewTripByCode, joinTrip, leaveTrip,
│                                    # endTrip, deleteAccountData, cleanupExpiredTrips
├── mobile/                          # Phase 2 React Native + Expo + TypeScript foundation
├── tests/
│   ├── unit/                        # Vitest unit tests (validation, freshness, drift filter)
│   ├── rules/                       # Firebase RTDB security rules tests (@firebase/rules-unit-testing)
│   └── e2e/                         # Playwright desktop & mobile browser flow tests
├── database.rules.json              # Strict Firebase Realtime Database security rules
├── firebase.json                    # Emulator & deployment configuration
└── .env.example                     # Client-side Firebase & optional Google Maps config template
```

---

## Local Setup (with Firebase Emulator Suite)

### Prerequisites
- Node.js LTS (tested with Node 23) and npm
- Java 17+ (required by Firebase Local Emulator Suite)
- Git

### 1. Install dependencies
```bash
npm install
npm --prefix functions install
```

### 2. Configure environment variables
Copy `.env.example` to `.env.local` (already preconfigured for local emulators):
```bash
cp .env.example .env.local
```
> **Never** put Firebase Admin credentials or private service-account keys into `.env.local`.

### 3. Build Cloud Functions & start Firebase Emulators
```bash
npm run functions:build
npm run emulators
```
- Auth Emulator: `http://127.0.0.1:9099`
- Realtime Database Emulator: `http://127.0.0.1:9000`
- Cloud Functions Emulator: `http://127.0.0.1:5001`
- Emulator UI: `http://127.0.0.1:4000`

### 4. Start the Next.js website (in a second terminal)
```bash
npm run dev
```
Open `http://localhost:3000`.

### Optional: Enable Google Maps JavaScript API
When `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is blank, RideTogether automatically renders an interactive **OpenStreetMap (Leaflet)** map requiring no billing or API key. To switch to Google Maps, add your HTTP-referrer-restricted key to `.env.local` and restart the dev server.

---

## Verification & Testing

```bash
# Type-check & lint
npm run typecheck
npm run lint

# Build Cloud Functions & website
npm run functions:build
npm run build

# Unit tests (frontend validation/freshness/drift filter + Cloud Functions helpers)
npm test
npm run functions:test

# Realtime Database security rules tests against live emulator
npm run test:rules

# Playwright end-to-end tests (requires emulators + Next.js server running)
npm run test:e2e
```

---

## Security Rules Summary (`database.rules.json`)

- Unauthenticated users cannot read or write any protected path.
- `joinCodes`, `rateLimits`, `trips` writes, `userTrips` writes, and `tripEvents` writes are **server-only** (Cloud Functions Admin SDK).
- Only **active members** (`membershipStatus === 'active'`) can read a trip's details, member list, locations, or events.
- Riders who leave a trip immediately lose read and write access, and their active location record is deleted.
- Riders can write **only their own** location record, only while the trip is `active`, only while `sharingEnabled === true`, with coordinate bounds, speed/accuracy bounds, and `serverReceivedAt === now`.
- Riders can always delete their own location record when turning sharing off.

---

## Mobile App (Phase 2 — `mobile/`)

The `mobile/` folder scaffolds the **React Native + Expo + TypeScript** app connected to the exact same Firebase project and RTDB schema, starting with foreground tracking (`expo-location`) and explicit consent. Per the blueprint, deploy and pilot the website MVP with 5–10 riders before hardening native background tracking and App Store / Play Store releases.

---

## Official Documentation

- Next.js: https://nextjs.org/docs
- React: https://react.dev/learn
- TypeScript: https://www.typescriptlang.org/docs/
- Tailwind CSS: https://tailwindcss.com/docs
- Firebase Auth / RTDB / Security Rules / Emulators: https://firebase.google.com/docs
- Google Maps JavaScript API: https://developers.google.com/maps/documentation/javascript
- Expo & Expo Location: https://docs.expo.dev/versions/latest/sdk/location/
