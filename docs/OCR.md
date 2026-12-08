# Scanning and OCR

Scanning accuracy matters more than anything else in Tessera. Recognition runs **on the device** with Google ML Kit, so no card image is uploaded for OCR. A deterministic parser built for business cards turns the recognised text into fields, and **nothing is saved until you have reviewed it**.

## Pipeline

```
Capture ──► Normalise image ──► ML Kit Text Recognition v2 ──► Parser ──► Review ──► Save
(camera /     crop to card frame,  per page; blocks → lines     fields +     confidence    contact, images,
 gallery /    long edge ≤ 2048 px, with frames; front and back  confidence   badges,       interaction, tags,
 document     JPEG 0.86–0.9        merged in reading order       0…1          duplicates    event, follow-up
 scanner)
```

| Step | Code |
| --- | --- |
| Camera with card frame, torch, QR mode, batch mode | `src/app/scan/camera.tsx`, `features/scanner/components/ScanOverlay.tsx` |
| Native document scanner (edge detection, perspective correction, auto capture) | `features/scanner/documentScanner.ts`: VisionKit on iOS, ML Kit Document Scanner on Android |
| Crop to the on-screen frame, rotate, resize, persist | `features/scanner/geometry.ts`, `imageProcessing.ts` |
| OCR | `features/ocr/engine.ts` (`recognizeCard`) |
| Parsing | `features/ocr/parser/*` (`parseBusinessCard`, `toDraft`, `fieldConfidences`) |
| Recognition flow and re-scan | `features/scanner/recognize.ts` (`recognizeCurrentScan`, `preserveConfirmed`) |
| Review UI | `src/app/scan/review.tsx`, `features/contacts/components/ContactDraftEditor.tsx` |
| Saving | `features/scanner/saveScan.ts` |

### Image handling

- **Camera capture:** the photo is cropped to the card-shaped frame you see. `cropRectForPhoto` maps the preview frame onto the photo, accounting for aspect fill and orientation. Images are downscaled so the long edge is at most 2048 px, which is plenty for ML Kit and keeps memory low.
- **Document scanner:** the image is already cropped and perspective-corrected, so it's only resized.
- **Gallery:** you can crop in the system picker, and the image is then normalised the same way.
- A rotate button on the review screen fixes sideways or upside-down captures, and recognition runs again.
- The originals are kept only if **Settings → Scanner → Keep card photos with contacts** is on. Images are stored in app storage, and uploaded to the private `card-images` bucket only when you're signed in.

### ML Kit

- Uses `@react-native-ml-kit/text-recognition` (Text Recognition v2). It runs offline: Android bundles the models, and iOS links the GoogleMLKit pods.
- The script comes from **Settings → Scanner → Card language**: Latin (default), Devanagari, Chinese, Japanese or Korean. The non-Latin recognisers also read the Latin text on the same card, such as emails and URLs.
- Each line keeps its block index and bounding box. When a card has two sides, the back is appended after the front, with block indices and vertical positions offset, so the parser sees one document in reading order.
- If ML Kit isn't in the build (Expo Go), `isOcrAvailable()` is false. The app then explains how to install a development build and lets you enter the contact by hand.

## Parser

`parseBusinessCard(doc, { defaultCountry })` works in passes. Each pass removes what it recognised, so later passes see less noise.

1. **Normalise lines:** unify quotes, dashes and odd spaces. Lines joined with separators (`|`, `•`, `·`, `▪`, or wide gaps) are split into segments. Inside phone-like tokens, OCR letter/digit confusions are fixed (`O`→`0`, `I`/`l`→`1`, `S`→`5`, `B`→`8`, `Z`→`2`).
2. **Contact points:**
   - **Emails:** repairs damage such as spaces around `@` and `(at)`. Valid syntax scores 0.96, repaired or partial matches 0.7.
   - **Websites and socials:** LinkedIn, Instagram, X/Twitter, Facebook, YouTube and GitHub URLs or handles. Explicit `https://` or `www.` scores 0.94; bare domains 0.78.
   - **Phones:** `libphonenumber-js` with full metadata and the default country (Settings → Scanner). Valid numbers score 0.95 and are typed as mobile, office, fax or toll-free from labels on the card (`M:`, `Mob`, `Tel`, `Direct`, `Fax`, `Toll free`, …), or from the number type when there's no label. Digit-run fallbacks score 0.4–0.6. Duplicate numbers (same E.164 or same digits) are merged.
   - **Indian tax and registration IDs** (GSTIN, PAN, CIN) become custom fields.
3. **Address:** each leftover line gets an address-likeness score (street words, numbers, city/state names, PIN or ZIP). The best run of adjacent lines is chosen and split into street, city, state, postal code and country. Indian context, decided by default country, a `+91` number or a `.in` domain, turns on 6-digit PIN validation against a PIN-prefix → state table.
4. **People and organisation:**
   - **Name:** scored on capitalisation, word count and position. It gets boosted when its words match the local part of an email (`priya.rao@` → "Priya Rao"). Honorifics (Mr, Ms, Dr, Prof, Er, CA, CS, Adv, Shri, Smt, Capt, Col, …) go to `prefix`, and degree lines ("MBBS, MD") aren't taken as names.
   - **Designation:** matched against a title dictionary (Founder, Director, Manager, Engineer, Consultant, Partner, …). "Manager – Sales" is split into title + department.
   - **Company:** company suffixes (Pvt Ltd, LLP, Inc, GmbH, …) and similarity to the email or website domain.
5. **Leftovers:** anything not used shows up as tappable chips on the review screen. You can assign a chip to any field (name, title, phone, email, website, address, notes, …); `features/scanner/assign.ts` suggests a target.

Every field carries a confidence from 0 to 1 and its source line indices.

## Confidence and review rules

| Confidence | Level | Review UI |
| --- | --- | --- |
| ≥ 0.8 | high | no marker |
| 0.5 – 0.8 | medium | amber dot, listed in the "Check the …" banner |
| < 0.5 | low | red dot, listed in the banner, **and saving asks for explicit confirmation** |

- A banner at the top of the review screen lists every medium or low field you haven't confirmed yet ("Check the name, phone — marked with a dot below").
- You confirm a field with its **Looks right** button, or by editing it.
- If any low-confidence field is still unconfirmed when you tap **Save**, a dialog names those fields: "Tessera wasn't sure about the … Save these details anyway?" (**Review** / **Save anyway**). Uncertain OCR data is never saved without you seeing it.
- Validation (Zod) runs first: the contact needs at least a name, company, phone or email, and phones and emails must be well-formed.
- Re-running recognition (for example after rotating or adding the back side) keeps every field you already confirmed or edited (`preserveConfirmed`).
- Duplicate detection runs on the draft as you edit. A phone or email match is decisive; name + company similarity (Sørensen–Dice) is strong. You can save as new, update the existing contact, or merge field by field.
- Saving records a "Scanned" timeline entry, the card images (if enabled), tags, the active event, and optionally a follow-up reminder ("Save & scan next" keeps batch mode going).

## QR codes

The camera's QR mode and the scan hub classify a payload (`features/scanner/qrClassify.ts`) as:

- **Tessera card link** (`tessera://c/<slug>` or `https://<card host>/c/<slug>`): opens the received-card screen.
- **vCard / MECARD:** parsed into a draft and sent to the same review screen.
- **URL:** offered to open in the in-app browser.
- **Anything else:** shown as text.

## Improving accuracy

- Parser behaviour is pinned by `src/features/ocr/parser/__tests__`: 33 cases built from realistic Indian and US card layouts, including multi-number cards, degree lines, GSTIN, addresses with and without PIN codes, and noisy OCR.
- To add a case, put the OCR lines in `__fixtures__/` and the expected fields in a test. Run `npx jest src/features/ocr`.
- Known limits:
  - Very stylised fonts, vertical text and low-contrast cards still need manual fixes.
  - Non-Latin names are recognised, but the name heuristics are tuned for Latin script.
  - Address splitting is tuned and tested for Indian and US formats; other countries fall back to street + city text.
