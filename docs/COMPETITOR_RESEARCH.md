# Competitor Research

*Business-card scanner + digital card + lightweight networking CRM. Compiled 2026-12-08.*

**Method and caveats.** Direct page fetches were blocked in this research environment (zoho.com, covve.com, hihello.com, blinq.me, apps.apple.com did not resolve). All findings come from web-search excerpts of vendor pages, app-store listings, help centres and review sites. "Not found" means no evidence surfaced, not that the feature is missing. Third-party prices conflict often; treat them as rough. Vendor accuracy figures are marketing claims, not independent tests.

---

## 1. Product profiles

### Zoho Card Scanner
- **Scanning:** auto-detects card position, extracts data, fills fields and attaches the card image to the CRM record ([Play](https://play.google.com/store/apps/details?id=com.zoho.android.cardscanner)). Back side means a repeat "back side" scan (third-party write-ups: [WebSalesDesign](https://websalesdesign.com/zoho-business-card-scanner/), [TopLine](https://www.toplineresults.com/2020/06/business-card-scanning-with-zoho-crm/)). The listing claims **14 OCR languages** ([App Store](https://apps.apple.com/in/app/card-scanner/id588799392)). Also scans QR codes. Batch: reviewers complain there is "no multi save option". Human transcription: not found.
- **Contacts/CRM:** you correct errors by *swapping values between fields*. Syncs to Zoho CRM (as Lead or Contact), Salesforce, Google, Zoho Invoice/Books/Desk. Stores contacts locally. You can schedule follow-ups, add notes and use CRM email templates ([Zoho](https://www.zoho.com/crm/leadsapp.html)).
- **Digital card / QR sharing / NFC / wallet / analytics / AI:** not found.
- **Pricing:** free app. Salesforce sync is an in-app purchase ($4.99/mo or $49.99/yr).
- **Complaints:** 30–60 s to recognise a card; fails on designs that are not simple; address blocks read as one line and dumped into the "street" field; diacritics misread ([community](https://help.zoho.com/portal/en/community/topic/cardscanner-consistently-unsusable), [thread](https://help.zoho.com/portal/ja/community/topic/zoho-card-scanner-mobile-app-ocr-weakness-on-latin-2-special-characters-and-problems-reading-european-styled-addresses)). These posts are older.

### Covve Scan (and Covve Personal CRM)
- **Scanning:** cards, QR codes, event badges and digital cards. "Back-to-back scans… for high-volume lead capture" ([covve.com](https://covve.com/individual)). One directory claims dual-sided recognition (unverified). Human transcription: not found.
- **OCR claim:** "**96% accuracy in 60+ languages, online or offline**" for name, title, company, email and phone ([covve.com](https://covve.com/business-card-scanner)).
- **Contacts/CRM:** voice or text notes. Export to Excel, Outlook or Google Contacts. Native Salesforce, HubSpot, Zoho and Pipedrive, plus Zapier ([integrations](https://covve.com/integrations)). Team lead sharing and a "fully branded digital business card" ([HubSpot listing](https://ecosystem.hubspot.com/marketplace/listing/covve-scan-4661056)).
- **Reminders/AI:** the separate *Covve Personal CRM* app has automatic stay-in-touch reminders, a contact news engine, and claims data is "encrypted on your device" ([App Store](https://apps.apple.com/us/app/covve-intelligent-address-book/id958935377)). Zapier names Covve best for "smart contact enrichment" ([Zapier](https://zapier.com/blog/best-business-card-scanner-software/)).
- **Pricing:** free trial. Professional ~$120, Business ~$300, Enterprise ~$5,000 per user per year ([Capterra](https://www.capterra.com/p/227883/Covve-Scan/pricing/)). Markets itself as GDPR-compliant and made in Europe.
- **Complaints:** limited free scans; no multi-card capture; slow load and scan times ([G2](https://g2.com/products/business-card-scanner-by-covve/reviews), [AppSumo](https://appsumo.com/products/covve/reviews/)).

### HiHello
- **Scanning:** AI scanner with bulk scanning, edge detection and auto-capture ([App Store](https://apps.apple.com/us/app/hihello-digital-business-card/id1378114205)). "CardMunch 2.0" uses multiple AI models with a **human verification fallback** ([blog](https://www.hihello.com/blog/hihello-cardmunch)). Badge scanning, and a widget with a scan button. OCR language list: not found.
- **Contacts/CRM:** notes and tags (Professional and up); HiHello Events auto-tags contacts; CSV export; native HubSpot with tag mapping; Salesforce via Zapier ([support](https://support.hihello.com/hc/en-us/sections/28135336719643-Contact-Manager-for-Business-and-Enterprise)).
- **Digital card:** Free has 2 cards. Basic adds unlimited cards, colours and video. Professional adds a custom link and removes branding ([blog](https://www.hihello.com/blog/introducing-premium-digital-business-cards)).
- **Sharing:** QR, link, SMS, iMessage, AirDrop, NFC, Apple Watch, Siri, widgets, Live Activity, Apple and Google Wallet. **Recipients need no app** ([FAQ](https://www.hihello.com/faq)). Email signatures, including an org-wide signature manager for Google Workspace and M365. Virtual backgrounds with a QR code.
- **Analytics:** views, saves and contacts. **Reminders:** not found.
- **Pricing:** Free gives 5 scans/mo; Basic 10/mo; Professional ~$6/mo billed yearly, 30 scans/mo; Business ~$5/user/mo with a 5-user minimum ([DBC](https://www.digitalbusinesscard.com/posts/hihello-pricing)).
- **Complaints:** monthly scan caps ([support](https://support.hihello.com/hc/en-us/articles/12101671524379-Card-Scanner-FAQs)); support quality; losing access after a phone switch (small sample).

### Blinq
- **Scanning:** one "universal scanner" for badges, cards, QR codes and social profiles. Vendor claims it **works offline and syncs later** ([blog](https://blinq.me/blog/best-business-card-scanner-apps)). Languages and accuracy: not documented. Human verification: not found.
- **AI:** **AI Notetaker** records in-person conversations and attaches a summary and follow-up actions to the contact. Available on all plans, with transcription in 99+ languages and offline capture ([support](https://support.blinq.me/en/articles/71264-ai-notetaker-the-basics), [solution](https://blinq.me/solutions/ai-notetaker)). AI enrichment adds email, phone and LinkedIn, and can be switched off ([enrichment](https://blinq.me/solutions/enrichment)). "Relationship Intelligence" is a paid add-on.
- **Contacts/CRM:** follow-up tasks per contact. 20+ native CRM integrations on Business. A standalone reminder feature was not confirmed.
- **Sharing:** QR, link, SMS, widget, Apple and Google Wallet, with cards stacked in the wallet ([wallet](https://blinq.me/solutions/digital-business-card/apple-and-google-wallet)). NFC cards sold separately. Email signatures and virtual backgrounds for Zoom, Teams and Meet. Recipients need no app.
- **Analytics:** per-card usage; event attribution on Business; custom analytics on Enterprise.
- **Pricing:** Free (2 cards); Premium ~$9.99/mo; Business ~$6.99 per card/mo, 5-card minimum ([bl1nk](https://bl1nk.co/vs/blinq)).
- **Complaints:** thin free plan, limited design flexibility, support; rated 4.9/5 from 702 reviews ([Capterra](https://www.capterra.com/p/236861/Blinq/reviews/)).

### CamCard (INTSIG)
- **Scanning:** **16 languages** ([camcard.com](https://www.camcard.com/index.php?l=en-us)). Batch scanning, including with a desktop scanner ([INTSIG store](https://store.intsig.net/product/detail?ppid=CamCard_AD_EA_2)). Premium includes "**professional manual verification**" ([App Store](https://apps.apple.com/gb/app/camcard/id349447615)).
- **OCR claim:** "99.99%" ([App Store](https://apps.apple.com/us/app/-/id349447615)).
- **Contacts/CRM:** notes, tags, and groups by location. Excel/VCF export and Salesforce sync are Premium only. Reminders exist in the separate CamCard Business app ([listing](https://apps.apple.com/app/id914507252)).
- **Digital card:** templates, logo and photo; sharing by QR, link, SMS, email; QR widget. Wallet, signatures and virtual backgrounds: not found.
- **AI:** rebranded "AI Business Assistant": live transcription, AI summaries, speaker identification, meeting minutes.
- **Pricing:** limited free scans; Premium ~$9.99/mo or ~$50/yr (third-party).
- **Complaints:** forced move to subscription; ads even for paying users; cards lost on version or OS upgrades; accuracy declining ([JustUseApp](https://justuseapp.com/en/app/349447615/camcard-business-card-scanner/reviews)). Google Play ~3.0/5.
- **India:** **blocked by the Government of India** in the Nov 2020 and Feb 2022 app-ban orders ([Scroll](https://scroll.in/latest/979350/centre-bans-43-mobile-apps-cites-threat-to-indias-security-and-sovereignty), [TechRadar](https://www.techradar.com/news/over-50-chinese-apps-banned-in-fresh-crackdown-by-the-indian-government)).

### Popl
- **Scanning:** AI badge scanner reads badges, cards and QR codes, including encrypted badges. The listing mentions offline scanning ([App Store](https://apps.apple.com/us/app/-/id1503939262)). Badge scanning sits in the quote-only Event Lead Capture tier (demo required).
- **AI:** "waterfall" enrichment from 20+ data partners in 3–15 s, with claimed match rates "up to 95%" ([Popl](https://popl.co/pages/ai-enrichment)). Qualifying questions, auto-tags and **automated follow-up emails**.
- **Card/sharing:** custom themes; up to 5 cards on Pro+; Apple and Google Wallet; Apple Watch; NFC hardware; email-signature templates for teams; virtual backgrounds ([Popl](https://popl.co/pages/digital-business-card)).
- **Analytics:** "lifetime insights" even on Free; team analytics; event reporting.
- **Pricing:** Free basic card (sources conflict); Pro $7.99/mo; Pro+ $14.99/mo (adds lead export, contact sync, Zapier); Teams has a 5-seat minimum ([pricing](https://www.popl.co/pricing)). Events tier median ~$17.5k/yr ([Vendr](https://www.vendr.com/marketplace/popl)).
- **Complaints:** NFC taps not working reliably; renewal and refund disputes; slow support ([G2](https://www.g2.com/products/popl-lead-capture-digital-business-cards/reviews), [Trustpilot](https://www.trustpilot.com/review/popl.co?page=8)).

### Haystack
- **Scanning:** **unlimited AI card scanner on the free plan** ([pricing](https://thehaystackapp.com/pricing)). Double-sided scanning on iOS ([help](https://help.thehaystackapp.com/en/articles/1304921-how-can-i-scan-a-double-sided-business-card-on-ios)). Zapier rates it the best free scanner. Languages, human verification and batch: not found.
- **Contacts/CRM:** syncs with Google, iOS and Outlook contacts. Salesforce, HubSpot and Slack per the [Play listing](https://play.google.com/store/apps/details?id=com.theHaystackApp.haystack&hl=en_US); sources conflict on whether these are native or via Zapier. Lead-capture form. Can send a quick follow-up email after a scan.
- **Card/sharing:** unlimited cards with logo and photos on Free. QR, link, text, email, LinkedIn, widget. Smart email signatures and "exposure analytics" on Pro. Wallet, NFC and virtual backgrounds: not found.
- **Pricing:** Pro $4.50/user/mo billed yearly; Business $2.50/user/mo for 10+ users.
- **Complaints:** "always need to verify all information"; hard to find scanned cards; Simplified Chinese not displayed; few templates ([G2](https://www.g2.com/products/premium-haystack-haystack-digital-business-cards/reviews)).

---

## 2. Feature comparison matrix

Legend: **Y** = evidence found · **P** = partial, paid-tier only, or in a separate app · **N** = reported missing · **?** = not found

| Feature | Zoho | Covve | HiHello | Blinq | CamCard | Popl | Haystack |
|---|---|---|---|---|---|---|---|
| Auto-capture / edge detection | Y | ? | Y | ? | ? | ? | ? |
| Batch / rapid multi-scan | N (complaint) | Y (back-to-back) | Y (bulk) | ? | Y | ? | ? |
| Front + back | Y (re-scan) | P (unverified) | ? | ? | ? | ? | Y (iOS) |
| OCR languages | 14 | 60+ | ? | ? | 16 | ? | ? |
| Indic-script OCR documented | ? | ? | ? | ? | ? | ? | ? |
| Human verification | ? | ? | Y (fallback) | ? | P (Premium) | ? | ? |
| Offline scanning | P (local storage) | Y (claim) | ? | Y (claim) | ? | Y (claim) | ? |
| Badge / QR scanning | QR | Y | Y | Y | ? | Y | ? |
| Notes / tags | Notes (CRM) | Notes | P (Pro+) | Notes (AI) | Y | Y | ? |
| CRM integrations | Zoho, SF | SF, HubSpot, Zoho, Pipedrive | HubSpot, Zapier | 20+ (Business) | P (SF, Premium) | SF, HubSpot (Pro+) | Y (conflicting) |
| Contact export (CSV/vCard/Excel) | ? | Y | Y | ? | P (Premium) | P (Pro+) | ? |
| Digital card | ? | Y | Y | Y | Y | Y | Y |
| Wallet pass | ? | ? | Y | Y | ? | Y | ? |
| NFC | ? | ? | Y | Y (hardware) | ? | Y (hardware) | ? |
| Email signature | ? | ? | Y | Y | ? | Y | Y (Pro) |
| Virtual background | ? | ? | Y | Y | ? | Y | ? |
| Follow-up reminders | Y (via CRM) | P (Covve CRM app) | ? | P (AI action items) | P (Business app) | Y (auto emails) | P (quick email) |
| Share analytics | ? | ? | Y | Y | ? | Y | Y (Pro) |
| AI features | ? | Enrichment | AI scan, enrichment | Notetaker, enrichment | Transcription, summaries | Enrichment, badge AI | AI scan |
| Free scanning | Free app | Trial only | 5/mo | ? (unclear) | Limited | Paid/events | Unlimited |
| Entry paid price (approx.) | IAP $4.99/mo | ~$120/yr | ~$6/mo | ~$9.99/mo | ~$9.99/mo | $7.99/mo | $4.50/mo |

---

## 3. Key takeaways

1. **Two camps.** *Scanner-first* products (Zoho, Covve, CamCard) have strong OCR and CRM sync but weak or absent digital-card sharing. *Card-first* products (HiHello, Blinq, Popl, Haystack) have great sharing (wallet, signatures, NFC, widgets) but treat scanning as a capped add-on. Nobody combines both well **offline and for India**.
2. **The market is moving upmarket.** Popl and Blinq now sell event lead capture, enrichment and CRM attribution to teams. Individual professionals and small businesses get thinner free tiers.
3. **No competitor documents Indic-script OCR or Indian address and phone parsing.** Zoho, the only Indian vendor, gets complaints that it collapses address blocks into a single field.
4. **CamCard, the long-time category leader, has been blocked in India since 2020.** That leaves the scanner-first niche in India underserved, with trust and data residency as a selling point.
5. **Correction UX is where scanning breaks down.** Reviews of Zoho, Haystack and CamCard all describe manual re-entry. Only HiHello and CamCard offer human fallback, and that is slow or costly.

---

## 4. Prioritised opportunities

1. **On-device, offline-first OCR with unlimited free scans.** Covve, Blinq and Popl market offline capture; HiHello caps scans at 5/mo and Covve offers only a trial. On-device ML Kit or Vision OCR costs almost nothing per scan, so unlimited free scanning, which Haystack proves works as an acquisition hook, is sustainable. Offline queue with optional cloud re-processing later.
2. **India-specific parsing engine.** +91 mobiles and STD landlines, several numbers per card, WhatsApp numbers, GSTIN/PAN, 6-digit PIN codes with city and state lookup, Indian address structure (floor, building, area, landmark), "Pvt. Ltd."/"LLP", prefixes such as Dr., CA, Adv., Er. Bilingual cards (English with Hindi or a regional script): at minimum detect the script and keep the raw text.
3. **"Tap to assign" review screen.** Show the card image with OCR text boxes, colour-coded by confidence. Tap any unassigned text to send it to a field, or drag between fields. This goes beyond Zoho's field swap and addresses "always need to verify" (Haystack). One-tap "this is wrong" feedback improves the parser over time.
4. **Event / exhibition mode.** Continuous capture of card after card without leaving the camera, front and back pairing, an auto event tag, a quick hot/warm/cold rating, a voice note per lead, and processing deferred until there is network or battery. Reviewers ask Covve and Zoho for exactly this; Popl locks badge scanning behind a quote-only events tier.
5. **Recipient needs no app, and WhatsApp-first sharing.** A web card link, vCard download and QR code are table stakes (HiHello, Blinq). No WhatsApp-native share was found in the sources reviewed; in India it is a primary channel. Include "save to contacts" in one tap and an offline QR that encodes the vCard directly.
6. **Privacy-first field visibility.** Choose which fields to show per share or per card (for example, hide a personal mobile at trade fairs). Local-first storage, enrichment off by default, and clear DPDP-Act-aligned consent. Covve markets on-device encryption and GDPR compliance; CamCard's India blocking shows trust matters.
7. **Free native follow-up reminders.** "Remind me in 3 days" right after a scan, a daily follow-up list, and WhatsApp, email or SMS templates. Today reminders sit in separate apps (Covve CRM, CamCard Business), come via a CRM (Zoho), or are bundled into paid AI (Blinq, Popl).
8. **Lightweight CRM without paywalls on your own data.** Free tags, notes, groups, full-text search, plus CSV/Excel/vCard export and Google Contacts sync. CamCard (Premium), Popl (Pro+) and HiHello (notes and tags on Pro+) gate these. Zoho CRM and HubSpot connectors can come later.
9. **Durable data and portability.** Local database, optional encrypted backup, restore on phone switch, export anytime. This responds to CamCard data-loss complaints and HiHello account-loss reports.
10. **Fair, transparent INR pricing.** Avoid bait-and-switch subscriptions (CamCard) and refund friction (Popl). Consider a lifetime or one-time tier (requested in Blinq reviews) and per-seat plans for small teams below Blinq and HiHello's 5-seat minimums.
11. **Later-phase table stakes:** Apple and Google Wallet passes, email-signature generator, virtual background with QR, and basic view/save analytics (HiHello, Blinq, Popl all have them).
12. **Optional, opt-in AI layer:** voice note to summary and next step (cf. Blinq Notetaker, CamCard transcription), and duplicate merge. Keep it on-device or explicitly consented, in line with the privacy positioning.
