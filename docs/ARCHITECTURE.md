# Architecture

Tessera is an offline-first React Native app. The device's SQLite database is the source of truth for the UI. Supabase is an optional replica that adds an account, multi-device sync and the public card page.

```
┌──────────────────────── Mobile app (Expo / React Native) ────────────────────────┐
│ src/app (Expo Router screens)                                                    │
│   │  hooks: useLiveQuery (re-runs on table changes), feature hooks                │
│   ▼                                                                              │
│ src/features/*  (scanner, ocr, contacts, cards, reminders, events, data, ai …)   │
│   │                                                                              │
│   ▼                                                                              │
│ src/db  repositories → mutations (write + enqueue) → expo-sqlite                 │
│   │                          │                                                   │
│   │                          └─► sync_queue ──► SyncEngine ──► Supabase           │
│ src/stores (Zustand: settings, auth, scan session, sync status, toasts, dialogs) │
└──────────────────────────────────────────────────────────────────────────────────┘
          ▲ ML Kit OCR, document scanner, camera, audio, notifications (native, on device)

┌────────────── Supabase ──────────────┐      ┌──────── web-card/ (static) ────────┐
│ Auth · Postgres + RLS · Storage      │◄─────┤ calls get_public_card(slug) with   │
│ Edge Functions: ai-assistant,        │ anon │ the anon key; renders + .vcf        │
│ delete-account                       │      └────────────────────────────────────┘
└──────────────────────────────────────┘
```

## Folder layout

```
src/
  app/                 Expo Router routes only (every file is a screen; _layout.tsx = navigator)
    (tabs)/            Home, Contacts, Scan, My Card, Profile (custom tab bar with raised Scan button)
    scan/              camera.tsx (full-screen modal), review.tsx
    contact/           new, [id] (detail), [id]/edit, [id]/note, merge
    cards/[id]/        edit (builder), share
    c/[slug].tsx       deep link for a received card
    reminders/ events/ data/ settings/ auth/   feature screens
    assistant.tsx      optional AI assistant
    onboarding.tsx
  components/ui/       design-system primitives (Text, Button, Card, TextField, BottomSheet, …)
  components/          navigation (TabBar), common (SyncBadge, OptionList), StartupError
  features/            feature modules: logic, hooks and feature-specific components
    scanner/  ocr/  duplicates/  contacts/  cards/  vcard/  notes/  reminders/
    events/  data/  ai/  sync/  account/  home/
  db/                  schema + migrations, Database contract, repositories, mutations, change events
  stores/              Zustand stores (settings persisted to AsyncStorage)
  services/            Supabase client (session in SecureStore-wrapped storage), file helpers
  theme/               colours (light/dark), typography, spacing, radii, shadows, motion
  lib/                 dates, ids (CSPRNG UUIDs/slugs), strings, haptics
  test-utils/          node:sqlite Database for Jest
supabase/              migrations, SQL tests, Edge Functions, config.toml
web-card/              static public card site
```

## Layers and rules

- **Screens** (`src/app`) compose feature hooks and UI primitives. They don't write SQL.
- **Repositories** (`src/db/repositories`) are the only code that queries SQLite. Every function takes an optional `Database`, so tests can inject one.
- **Mutations** (`src/db/mutations.ts`): every write to a synced table goes through `insertRow` / `updateRow` / `softDeleteWhere`. These stamp `updated_at`, add the row to `sync_queue` and emit a change event. Deletes are soft (`deleted_at`), so they replicate.
- **Live queries** (`useLiveQuery`) re-run when the tables they depend on change, so the UI updates after local edits and after a sync applies remote rows.
- **Native capabilities** are wrapped in small modules (`ocr/engine.ts`, `scanner/documentScanner.ts`, `reminders/notifications.ts`, `notes/useVoiceRecorder.ts`). Each has an `isAvailable` check, so the UI can explain what's missing instead of crashing.
- **Secrets:** the app holds only the Supabase URL and anon key. The service role key and model API keys exist only as Edge Function secrets.

## Navigation map

```
Root Stack
├─ onboarding (fade)                       first launch only
├─ (tabs)
│   ├─ index        Home: greeting, quick actions, due follow-ups, recent scans, active event
│   ├─ contacts     search, filters (favourites, tag, event), sort
│   ├─ scan         scan hub: card scan, QR, gallery, document scanner, batch/event mode
│   ├─ card         My Card pager → share / edit
│   └─ profile      account, sync status, data, settings, about
├─ scan/camera (fullScreenModal) → scan/review (gestures disabled until save/discard)
├─ contact/[id] → edit / note (modal) · contact/new (modal) · contact/merge (modal)
├─ cards/[id]/edit · cards/[id]/share (modal) · c/[slug] (received card)
├─ reminders, reminders/edit (modal) · events, events/[id], events/edit (modal)
├─ data (import/export) · data/import · tags (modal) · assistant
├─ settings/* · auth/sign-in (modal) · auth/callback (Google redirect)
```

Deep links: `tessera://c/<slug>` and, when `EXPO_PUBLIC_CARD_BASE_URL` is set, `https://<host>/c/<slug>` (iOS Universal Links, Android App Links).

## State

| Store | Persisted | Purpose |
| --- | --- | --- |
| `settingsStore` | AsyncStorage | theme, onboarding, display name, OCR script, default country, scanner and reminder defaults, active event |
| `authStore` | Supabase session (SecureStore-encrypted) | user, Google sign-in, sign out |
| `scanStore` | no | current scan session: pages, OCR result, draft, field confidences, confirmations, leftover text, batch counter |
| `syncStore` | no | last sync, pending count, errors |
| `toastStore`, `dialogStore` | no | global feedback UI |

Long-lived data (contacts, cards, reminders, …) lives in SQLite, not in stores.

## Data model

All synced tables share `id` (UUID), `user_id`, `created_at`, `updated_at` (client clock, used for conflicts) and `deleted_at`. Postgres adds `server_updated_at`, the pull cursor.

| Table | Notes |
| --- | --- |
| `contacts` | name parts, title, department, company, JSON lists for phones / emails / websites / socials / custom fields, address, notes, lead rating, favourite, source, met at / on, raw OCR text; `search_text` (device only) |
| `tags`, `contact_tags` | coloured tags with soft-deletable links |
| `contact_card_images` | front/back scans; `local_uri` (device) + `storage_path` (private bucket) |
| `contact_notes` | text or voice; `audio_local_uri` (device) + `audio_storage_path` |
| `contact_interactions` | timeline entries (scanned, called, emailed, note, reminder done, …) |
| `follow_up_reminders` | due time, status, snooze; `notification_id` (device only) |
| `networking_events`, `event_contacts` | events and who you met there |
| `digital_cards` | slug, kind, theme JSON, fields JSON, visibility JSON, active/primary flags, photo/logo (public bucket URL) |

Device-only tables: `sync_queue` (one entry per row awaiting upload) and `app_meta` (pull cursors and flags).

## Design system

`src/theme` defines one neutral ramp, one brand accent (pine `#0D8A72`, mint `#34C3A2` in dark mode) and semantic colours (success, warning, danger, info). It also sets an Inter type scale, a 4-pt spacing scale, radii, elevation and motion tokens (durations and springs). Components read tokens through `useTheme()`, and dark mode follows the system unless you override it. Press feedback uses a Reanimated spring scale (`ScalePressable`) with optional haptics.
