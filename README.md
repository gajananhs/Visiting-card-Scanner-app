# Event Card Scanner by Canares

Event Card Scanner by Canares (project codename Tessera; Android package `app.tessera.cards`) is a native mobile app for **Android and iOS**, built with React Native and Expo. It does three jobs:

1. **Scans business cards** on the device. Google ML Kit OCR reads the card, a parser built for business cards splits it into fields, and you review the result. Each field shows a confidence level, and Tessera warns you if the contact already exists.
2. **Makes your own digital business cards.** There are five templates, and you choose which fields are public. You share a card with a QR code, a link, WhatsApp or a `.vcf` file, and people who receive it don't need the app.
3. **Works as a small networking CRM.** Contacts, tags, text and voice notes, follow-up reminders, events and CSV/VCF import and export all work offline first, with optional sync to Supabase.

> Expo Go can't run Tessera. On-device OCR (ML Kit), the native document scanner and voice recording are native modules, so you need a **development build**: `npx expo run:android` / `npx expo run:ios`, or `eas build --profile development`. See [docs/BUILD.md](docs/BUILD.md).

## Features

| Area | What's included |
| --- | --- |
| Scanner | Camera with a card-shaped frame, torch, gallery import, native document scanner (VisionKit on iOS, ML Kit Document Scanner on Android) with edge detection and perspective correction, front and back sides, batch mode for events, QR mode (card links, vCard/MECARD, URLs). |
| OCR and review | ML Kit Text Recognition v2 for Latin, Devanagari, Chinese, Japanese and Korean scripts. The parser finds name, title, company, department, phones (libphonenumber), emails, websites, socials, address and tax IDs. Each field gets a high, medium or low confidence. Low-confidence fields must be confirmed before saving, and leftover text can be assigned to any field. |
| Duplicates | Matches on phone and email, plus fuzzy name and company. You can merge into an existing contact, choosing a value for each field that differs. |
| Contacts | Search (ignoring accents), filters and sort, favourites, lead rating, tags with colours, timeline of interactions, text notes, voice notes with playback, call / email / WhatsApp / maps actions, save to the phone's address book, vCard sharing. |
| Digital cards | Several cards (personal, work, …), five templates, accent colour, font, alignment, light or dark, photo and logo, and a public or hidden switch for each field. Link QR, offline vCard QR, public link page, view counts. |
| Follow-ups and events | Reminders with local notifications (Done and Snooze actions), grouped by overdue, today and upcoming. Events with an "active event" mode that tags every scan. |
| Data | CSV import (column mapping, duplicate handling), VCF import, import from the phone's contacts, CSV and VCF export. |
| Sync | Offline-first SQLite with a change queue; Supabase Auth, Postgres (row level security) and Storage. Last write wins on conflicts. On a shared phone, one account's data never syncs into another's, and signing out can keep or remove local data. |
| AI (optional) | Contact summary, follow-up drafts (email or WhatsApp) and tag suggestions, through a Supabase Edge Function. Field extraction from pasted text is implemented on the server, but no screen uses it yet; voice transcription isn't available. The app never holds a model key. The assistant is off by default and only works once the server is configured. |
| Settings | Appearance (system, light or dark), scanner (card language, default phone country, keep card photos), notifications, sync, privacy (permission status, storage used, export, wipe this phone), account (sign in, delete account). |

## Quick start

```bash
npm install
cp .env.example .env.local   # optional: Supabase + card site URL
npx expo run:android         # or: npx expo run:ios (macOS + Xcode)
```

Signing in with Google is **required**: onboarding ends with *Continue with Google* and every app screen sits in the `src/app/(app)` route group, which only exists while a Clerk session is active (deep links included). Without `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` the app stays on the sign-in screen and explains that sign-in isn't configured. Once signed in, data is stored on the device first and works offline.

Checks:

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # expo lint
npm test            # jest (22 suites, 175 tests)
```

## Documentation

| Doc | Contents |
| --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Folder layout, layers, navigation map, state, data model, design system |
| [docs/BUILD.md](docs/BUILD.md) | Environment variables, development builds, EAS profiles, Android and iOS release builds, deep links |
| [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md) | Creating the project, migrations, auth redirects, storage, Edge Functions and secrets |
| [docs/OCR.md](docs/OCR.md) | Scan pipeline, ML Kit, parser heuristics, confidence and review rules |
| [docs/SYNC.md](docs/SYNC.md) | Offline-first design, queue, conflict policy, files, failure handling |
| [docs/AI.md](docs/AI.md) | Assistant architecture, function contract, enabling it, privacy |
| [docs/TESTING.md](docs/TESTING.md) | Test suites, database (RLS) tests, manual device checklist |
| [web-card/README.md](web-card/README.md) | The public card page (static site) and how to deploy it |
| [docs/COMPETITOR_RESEARCH.md](docs/COMPETITOR_RESEARCH.md) | Product research behind the feature set |

## Tech stack

Expo SDK 58 · React Native 0.88 (New Architecture) · React 19 · TypeScript · Expo Router · expo-camera · `@react-native-ml-kit/text-recognition` · `react-native-document-scanner-plugin` · expo-image-picker / image-manipulator · expo-sqlite · expo-notifications · expo-audio · Reanimated 4 · Gesture Handler · react-native-svg · Zustand · React Hook Form + Zod · libphonenumber-js · qrcode · Supabase (Auth, Postgres, Storage, Edge Functions).
