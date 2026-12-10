# Feature expansion — audit and plan (non-AI)

This document records the Phase 0 audit of Tessera against the "Complete Non-AI Feature Expansion" request, and the status of each phase. No AI features are added; the existing optional AI assistant code is left untouched and stays off.

Legend: ✅ already existed · 🆕 added in this expansion · 🟡 partial · ⛔ not done (reason given)

## Phase 0 — audit summary

Tessera already had most of the scanning, contact and card features. The real gaps were the lead pipeline, richer events, exports in XLSX, recurring reminders, message templates, a document library, reports and team workspaces.

| Area | Before this work | Gap |
| --- | --- | --- |
| Front/back scanning, retake, gallery import, rotation, native document scanner with crop and perspective correction | ✅ `scan/camera.tsx`, `scan/review.tsx`, `features/scanner/*` | none found in code; untested on a device |
| OCR review, confidence highlighting, Indian/international phones (libphonenumber), multiple phones/emails | ✅ `features/ocr/parser/*`, review screen | none found |
| Duplicate detection on phone/email/name and merge that keeps notes, images, follow-ups, events | ✅ `features/duplicates`, `contact/merge.tsx` | none found |
| Contact enrichment (phones, emails, company, department, title, websites, socials, category, tags, notes), original card images kept | ✅ | none found |
| Events: name, location, dates, description; event mode tags scans; add existing contacts; CSV export | ✅ `app/events/*` | exhibition name, category, personal notes; pipeline dashboard; XLSX/VCF export; selected-contact export |
| Voice notes: record, duration, playback, delete, offline queue, upload/download through sync, mic permission | ✅ `features/notes/*`, sync engine | pause/resume; link a voice note to an event |
| Activity timeline (scanned, created, call, email, WhatsApp, note, reminder done, merged…) | ✅ `ActivityTimeline` | adding activities manually |
| Lead rating hot/warm/cold | ✅ | pipeline status (New → Lost), deal value, follow-up date in list, status/priority/company/date filters |
| Reminders with local notifications, overdue/today/upcoming, Done/Snooze, synced status | ✅ `features/reminders/*` | recurring reminders; completed list |
| Call / email / WhatsApp / share actions with interaction logging | ✅ `useContactActions` | reusable message templates with placeholders, edit before sending |
| Brochure / catalogue library | ⛔ missing | entire feature |
| Team workspaces | ⛔ missing | entire feature; needs an architectural decision (see below) |
| Digital cards: several cards, 5 templates, themes, photo/logo, per-field visibility, QR, vCard, share, active switch, regenerate link | ✅ `features/cards/*` | none in code; public links still need the web domain |
| Import CSV (mapping, preview, duplicate handling), VCF, phone contacts; export CSV/VCF | ✅ `features/data/*` | XLSX import/export; lead fields, notes and activity in exports |
| Reports from real data | 🟡 home screen counts only | reports screen |
| Offline-first SQLite + queue + LWW + per-account isolation | ✅ | every new table must join it |

## Decisions

- **Priority reuses `lead_rating`.** Hot / Warm / Cold already exists, syncs and is shown in several places, so it is presented as the lead's priority instead of adding a second, overlapping field.
- **Next follow-up is derived**, not stored: it is the earliest pending reminder for the contact. Storing it twice would drift.
- **Documents download on demand.** Brochures can be large, so other devices fetch a document only when it is opened or shared; metadata syncs normally.
- **XLSX** uses `fflate` (small, pure JS, MIT) to read and write the zip container. The sheet XML is generated and parsed in our own code. The widely used `xlsx` npm package is not used: its npm releases are outdated and have known advisories.
- **Messages are never sent automatically.** Templates fill in placeholders; the user edits the text and the system opens WhatsApp or the mail app. An interaction is logged only when the user confirms they sent it.
- **Team workspaces need your decision before implementation** (see the section at the end).

## Phase status

See the bottom of this file for the up-to-date status table, which is filled in as phases land.
