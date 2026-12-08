# Testing

## Before every commit

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # expo lint (includes React Compiler rules)
npm test            # jest
```

Jest needs **Node 22.13 or newer**: the database tests use Node's built-in `node:sqlite`.

## Unit and integration tests (Jest)

22 suites and 175 tests, all passing on the last commit. They run in Node with the `jest-expo` preset; nothing needs a device.

| Area | Suite | Tests | What it covers |
| --- | --- | --- | --- |
| OCR parser | `ocr/parser/__tests__/parser.test.ts` | 28 | Realistic cards: Indian corporate (title, department, GSTIN, address split into parts), a doctor with honorific and degrees, an all-caps SME card with two mobiles, a US card with social links, names with initials, fax and office numbers, OCR damage (spaced emails, letter/digit confusion), a bilingual Devanagari card, the company taken from the email domain, minimal and empty input, confidence levels |
| | `parser.edge.test.ts` | 16 | More Indian formats (STD codes, `.co.in`, company-only cards, CA prefixes, no duplicate numbers) and PIN-code → state lookup |
| Scanner | `scanner/__tests__/geometry.test.ts` | 6 | Guide frame and crop maths from the preview to the photo; downscaling before OCR |
| | `scanner/__tests__/qrAssign.test.ts` | 7 | QR codes found on a card (Tessera links, other URLs, vCard, MECARD, text); tap-to-assign of OCR lines to fields |
| Duplicates | `duplicates/__tests__/duplicates.test.ts` | 10 | Matching on phone (any format), email, name + company; ranking; merge conflicts and unions |
| vCard | `vcard/__tests__/vcard.test.ts` | 12 | Escaping, 75-octet folding (UTF-8 safe), public-only export of digital cards, social URLs; reading vCard 2.1 quoted-printable, folded lines, MECARD and multi-contact files |
| CSV import/export | `data/__tests__/csv.test.ts` | 11 | Formula-injection protection, BOM and quoting, header mapping for Google, Outlook, LinkedIn and Indian scanner-app exports, E.164 normalisation, round-trip |
| | `data/__tests__/plan.test.ts` | 6 | Import plans: skip, merge or keep-both duplicates, de-duplication within the file |
| Digital cards | `cards/__tests__/*` (5 suites) | 33 | Every template renders; private fields never appear in public mode; form validation; QR payload keeps only public fields and shrinks to fit; card URL building; mapping the public RPC response (absent keys = private); QR matrix and SVG path |
| Contacts | `contacts/__tests__/*` (3 suites) | 16 | Call, SMS, WhatsApp, email, website and map URLs; alphabetical and company sections; draft validation |
| Reminders, events | `reminders/…/grouping`, `events/…/format` | 4 + 2 | Due-date groups and quick options; event date ranges and lead filters |
| AI | `ai/__tests__/context.test.ts` | 2 | The assistant context contains only the allowed fields; long notes are cut |
| Database | `db/__tests__/contactsRepository.test.ts` | 5 | Real schema in SQLite: create plus sync queue, accent- and case-insensitive search including tags, case-insensitive tag reuse, delete cascade, merging duplicates |
| Sync | `sync/__tests__/engine.test.ts` | 15 | The full engine against SQLite and an in-memory Supabase with a server clock: push, claim, soft delete, both conflict directions, backoff, image upload, removing replaced or deleted public card files (only in the user's folder, never failing the push), pull cursor, overlap window, paging, file download |
| Accounts | `account/__tests__/ownership.test.ts` | 2 | Detecting and removing another account's rows on a shared phone |

`src/test-utils/sqlite.ts` gives tests a real, migrated SQLite database (`createMigratedTestDatabase()`) with the same `Database` contract as expo-sqlite. Repository and sync tests therefore run the production SQL, not mocks.

## Database tests (RLS)

`supabase/tests/` checks the migrations against a real PostgreSQL server (15 or newer). `supabase_stubs.sql` provides the parts of Supabase they need (`auth.uid()`, roles, `storage.objects`). **Never run the stubs against a real Supabase project.**

```bash
createdb tessera_test
```

```bash
psql -d tessera_test -v ON_ERROR_STOP=1 \
  -f supabase/tests/supabase_stubs.sql \
  -f supabase/migrations/20261208000000_init.sql \
  -f supabase/migrations/20261208000100_ai_quota.sql \
  -f supabase/tests/rls_test.sql \
  -f supabase/tests/ai_quota_test.sql
```

The run ends with `ALL RLS CHECKS PASSED` and `ALL AI QUOTA CHECKS PASSED`. Any failed check stops it with an error.

`rls_test.sql` checks that:

- a profile is created when a user signs up
- a row can't be inserted under another user's `user_id`
- clients can't set a card's `view_count`
- another user can't read, update or hard-delete your contacts and cards
- anonymous visitors can't read the `digital_cards` table
- `get_public_card` returns name and email when they're public, but hides private fields (address, WhatsApp, a hidden photo)
- invalid and unknown slugs return nothing; inactive cards disappear
- views are counted without moving the sync cursor
- nobody can upload into another user's storage folder

`ai_quota_test.sql` checks that:

- the daily limit is enforced and each user has their own counter
- the usage table can't be read or written directly
- anonymous users can't call the quota function

Last run: PostgreSQL 16, both files passed.

## Edge Functions

The functions run on Deno in Supabase, so Jest doesn't cover them. During development both were run end to end in Node, with `Deno.env`/`Deno.serve` shimmed and `fetch` stubbed for Supabase Auth, PostgREST, Storage and the Claude API. This harness isn't committed, because it needs its own `node_modules` with the Deno import-map packages.

- **`ai-assistant`:** checked all 10 response paths (four successful tasks, then 501, 400, 401, 422 refusal, 429 quota and 503 without a key). Also checked the exact Claude request: model, `max_tokens`, `fallbacks: "default"`, effort, and strict JSON schema output.
- **`delete-account`:** returned 401 without a token. With a valid token, it removed every file under the user's folder in all three buckets, recursively, then deleted the user with the service role.

To run them for real:

```bash
npx supabase start
```

```bash
npx supabase functions serve
```

Then call them with a user's access token. The AI function also needs `ANTHROPIC_API_KEY` in `supabase/functions/.env`.

## Build validation

Run in this environment on the last commit:

| Check | Result |
| --- | --- |
| `EXPO_OFFLINE=1 npx expo prebuild --clean` | ✅ Android and iOS projects generated |
| Generated `AndroidManifest.xml` / `Info.plist` reviewed | ✅ Camera, microphone, photos, contacts and notification permissions with usage strings; no location or overlay permissions; App Links / Associated Domains only when `EXPO_PUBLIC_CARD_BASE_URL` is set |
| `npm run export:check` (Hermes bundles for Android and iOS) | ✅ |
| `npx expo-doctor` | 18/20. The two failures are network checks (Expo API, React Native Directory) that can't run without internet here. |

**Not done here:** native compiles (`eas build`, Gradle or Xcode), and running on a phone, emulator or simulator. This environment has no Android SDK and no macOS. iOS in particular has **not been tested**. Before release, do one development build per platform and go through the list below.

## Manual device checklist

ML Kit OCR, the camera, contacts and notifications need a **development build** (`eas build --profile development`); they don't work in Expo Go.

**Scanning**

- [ ] Scan a card in good light, low light and at an angle, with the guide frame and with the document scanner (Settings → Scanner). The document scanner should find the edges and straighten the card.
- [ ] Low-confidence fields are flagged on the review screen, and nothing is saved until you confirm.
- [ ] Scan both sides of a card; the fields merge.
- [ ] From an event, scan five cards in a row with **Save & scan next**. Each card gets its own review and is linked to the event.
- [ ] Import a card photo from the gallery.
- [ ] Scan a card for an existing contact; the duplicate warning appears, and merging keeps both sets of details.
- [ ] Turn on airplane mode: scanning and saving still work.

**Digital cards**

- [ ] Create a card with each template and check it in light and dark mode.
- [ ] Publish it and scan the QR code with another phone that doesn't have the app. The web page shows only the public fields, and **Save contact** downloads a VCF that imports correctly on iOS and Android.
- [ ] Turn **Public link** off; the page shows "card unavailable".

**Contacts and CRM**

- [ ] Add a text note and a voice note; play the voice note back.
- [ ] Set a reminder a few minutes ahead. The notification arrives, and tapping it opens the contact. Snooze works.
- [ ] Create an event and link contacts to it.
- [ ] Import contacts from CSV and from the address book. Export to CSV and VCF and open the files in other apps.

**Sync**

- [ ] Sign in on two phones; edit offline on both. After reconnecting, the later edit wins on both phones.
- [ ] Sign out and choose **Remove data**. Sign in as another user on the same phone; nothing from the first account appears.
- [ ] Delete the account. All rows and files are removed from Supabase.

**Accessibility**

- [ ] Try the largest font size, VoiceOver and TalkBack.
- [ ] Try a small phone (iPhone SE size) and a tablet.
