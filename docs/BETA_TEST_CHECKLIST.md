# Tessera beta — physical-device test checklist

For each tester (5–6 Android phones). Use made-up or your own cards and contacts only — no real customer data.
Record per item: ✅ pass · ❌ fail (what happened, screenshot) · ⏭ skipped. Note phone model and Android version at the top.

**Tester:** ____  **Phone / Android:** ____  **APK build ID:** ____  **Date:** ____

## 0. Install
- [ ] APK installs from the link (allow "install unknown apps" when asked).
- [ ] App opens with Wi-Fi **and** mobile data off on first launch after install — no "Metro"/"development server" screen.
- [ ] App icon and name show "Tessera".

## 1. Google Sign-In and logout
- [ ] "Continue with Google" opens the Google account chooser.
- [ ] After choosing an account you return to Tessera (not a browser page) and are signed in.
- [ ] Cancel the chooser → you're back on the sign-in screen with no error loop.
- [ ] Profile shows your name/email. Close and reopen the app → still signed in.
- [ ] Sign out → back to sign-in screen. Sign in again → your data comes back.

## 2. Scanning and OCR
- [ ] Scan a printed English card in good light → name, company, phone, email filled in correctly.
- [ ] Scan in poor light / at an angle → fields still readable, low-confidence fields are marked.
- [ ] Scan a card with a QR code (vCard) → details read from the QR.
- [ ] Deny camera permission once → a clear message with a way to open settings.

## 3. Front and back
- [ ] Capture front, then add back side → both images saved on the contact.
- [ ] Details from the back (e.g. second phone, address) are merged into the review screen.

## 4. Contacts
- [ ] Review screen: correct a field, save → contact opens with the corrected value.
- [ ] Add a contact manually (no card).
- [ ] Edit a contact, change phone and company, save; reopen → changes kept.
- [ ] Scan the same card again → duplicate warning offers Merge / Open / Save as new.
- [ ] Merge two contacts → nothing lost (notes, images, events, reminders on the kept contact).
- [ ] Delete a contact → it disappears; undo (if offered) restores it.

## 5. Events and exhibition leads
- [ ] Create an event with name, exhibition, category, dates, location, personal notes.
- [ ] Turn on event mode → scans are added to the event automatically.
- [ ] On the event: "Add" → "Enter details manually" → saved visitor appears in the event list.
- [ ] Dashboard tiles (Total, New, Contacted, …) match the list; tapping a tile filters it.
- [ ] Change a lead's status from the event list.
- [ ] Select 2–3 leads → export as Excel; open the file in Excel/Sheets → only those leads; personal notes are **not** in the file.

## 6. Voice notes
- [ ] Record a voice note, pause, resume, stop → length is correct.
- [ ] Play it back; it's linked to the event chosen in "Taken at".
- [ ] Record with no internet, reconnect → note uploads (check on a second device or after reinstall/sign-in).
- [ ] Deny microphone permission → clear message.

## 7. Lead pipeline
- [ ] Move a contact through statuses (New → Contacted → … → Converted / Lost).
- [ ] Set priority and a deal value (e.g. 1,50,000) → shown with your currency.
- [ ] Contacts tab → Filters: status, priority, follow-up due, captured date — results correct.
- [ ] Log a call/meeting manually → appears on the timeline; optional "Mark as Contacted" works.

## 8. Follow-up reminders
- [ ] Create a reminder 2 minutes ahead → notification arrives (also with the app closed).
- [ ] Tapping the notification opens the contact.
- [ ] Mark done → moves to Completed; overdue reminders show as overdue.
- [ ] Weekly repeating reminder → marking done creates the next one; Undo restores the original and removes the next one.
- [ ] Deny notifications → clear message; app still works.

## 9. WhatsApp and email
- [ ] "WhatsApp from a template" → text is editable → opens WhatsApp with the right number and text. **Nothing is sent until you press send in WhatsApp.**
- [ ] Back in Tessera, "Did you send it?" → Yes logs it on the timeline; No logs nothing.
- [ ] Same for email (opens the mail app with subject and body).
- [ ] Create, edit and delete your own template; built-in templates can only be copied.
- [ ] Contact with no phone number → WhatsApp is not offered or shows a clear message (no crash).

## 10. Brochures and catalogues
- [ ] Profile → Documents → add a PDF and an image (from Files/Drive).
- [ ] A file over 25 MB or an unsupported type is refused with a message.
- [ ] Image preview shows; PDF opens with another app ("Open in…").
- [ ] From a contact → Documents → Send → share sheet (WhatsApp/email); file arrives with its original name.
- [ ] After sharing, "Did you send it?" → Yes links the document to the contact.
- [ ] Sign in on a second phone → document appears and downloads when opened.

## 11. Import / export
- [ ] Export all contacts as Excel, CSV and VCF; open each (Excel/Sheets, phone contacts).
- [ ] Import a CSV and an .xlsx made in Excel/Sheets → column mapping preview → contacts created; duplicates handled as chosen.
- [ ] Import a .vcf from the phone's contacts app.
- [ ] Old .xls file → refused with "save as .xlsx" advice.
- [ ] Reports screen numbers match what you entered.

## 12. Offline and sync
- [ ] Airplane mode: scan, add contact, add note, change status, create reminder — all work.
- [ ] Turn network back on → everything syncs (check on a second phone signed in to the same account).
- [ ] Edit the same contact on two phones signed in to the same account → latest edit wins, no crash.
- [ ] Kill the app while offline with pending changes, reopen online → changes still sync.

## 13. Account switching and isolation
- [ ] Sign out of account A, sign in with Google account B → **none** of A's contacts, events, documents or voice notes are visible.
- [ ] Sign back into A → A's data is back and complete.
- [ ] Two testers never see each other's data.
- [ ] Profile → Delete account (only on a throw-away test account) → signed out; signing in again starts empty.

## Report
Send: failed items with steps, screenshots or screen recording, phone model, approximate time (to find logs).
