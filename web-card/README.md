# Tessera public card site

A tiny static site that shows a Tessera digital business card at
`https://<your-card-domain>/c/<slug>` — the URL encoded in the QR code. People
who receive a card **don't need the app**: they see the card, can call / email /
WhatsApp, and tap **Save contact** to download a vCard (`.vcf`).

No framework and no third-party scripts. A tiny build script only injects the public
configuration. Views are counted server-side by `get_public_card` (see *Views* below).

## How it works

1. `card.html` loads `assets/app.js`, which reads the slug from the URL.
2. It calls the Supabase RPC `public.get_public_card(p_slug)` with the
   project's **anon** key. The function (see `supabase/migrations`) is
   `SECURITY DEFINER` and returns **only the fields the owner marked public**,
   or `null` if the card is unknown, inactive or deleted. Private fields never
   leave the database.
3. The card is rendered with the same nine templates as the app
   (`assets/styles.css`) and the vCard is generated in the browser
   (`assets/vcard.js`, a port of `src/features/vcard/build.ts`).

All user-provided text is inserted with `textContent`; links are restricted to
`http(s)`, `tel:` and `mailto:`. Card pages send `noindex` so they stay out of
search engines.

## Configure

Edit `assets/config.js`:

```js
window.TESSERA_CONFIG = {
  supabaseUrl: 'https://<project-ref>.supabase.co',
  supabaseAnonKey: '<anon public key>', // never the service_role key
  appName: 'Tessera',
  appScheme: 'tessera',
};
```

If your Supabase project uses a custom domain, add it to `connect-src` in the
Content-Security-Policy in `vercel.json` / `_headers`.

Then set `EXPO_PUBLIC_CARD_BASE_URL=https://<your-card-domain>` for the app
build, so the app generates matching links and QR codes.

## Production deployment (EAS Hosting)

The live site is **https://gajanan12-tessera.expo.app** (EAS Hosting, free tier, on the
`@gajanan12/tessera` Expo project). `EXPO_PUBLIC_CARD_BASE_URL` in the EAS *production*
environment points at it.

```bash
TESSERA_SUPABASE_URL=https://<ref>.supabase.co \
TESSERA_SUPABASE_ANON_KEY=<anon key> \
TESSERA_ANDROID_CERT_SHA256=<release signing SHA-256> \
npm run web-card:deploy
```

`scripts/build.mjs` writes `web-card/dist` in the layout `eas deploy` serves in server
mode: `client/` (assets, `.well-known/assetlinks.json`, `+not-found.html`) and `server/`
(`index.html`, `card.html`, `c/[slug].html`, `404.html`, `_expo/routes.json` with the
security headers and the `noindex` rule for `/c/*`). It refuses any key whose role is not
`anon`. `npm run test:web-card` tests it.

## Event invitations (`/invite/<token>`)

`invite.html` + `assets/invite.js` show an event invitation to people who don't have the
app yet. The page reads a minimal preview through the token-gated
`get_public_event_invitation` RPC (anon key) and offers the download. Build options:

- `TESSERA_ANDROID_PLAY_URL`: the Google Play listing (`https://play.google.com/store/apps/details?id=app.tessera.cards`).
  The page adds `referrer=invite=<token>` so the installed app recovers the invitation.
- `TESSERA_ANDROID_APK_URL`: while the app is not on Google Play, the download URL of an
  **approved production** APK (never a development build). The Download button also copies
  the invitation link so the app can find it on first launch.

Neither set: the page explains that the download isn't available yet. Invitation pages are
`noindex`, `no-store` and `no-referrer`. `npm run test:web-invite` runs a browser test of the page.

## Views

Each page load sends a random, per-browser token (`localStorage`) with the slug. The
database hashes it with a daily salt and counts one view per visitor, card and day; it
stores no IP, user agent or location, skips crawlers and the card's owner, and caps views
per network. Only the owner can read the counts (`card_view_stats`).

## Other hosts

- **Vercel**: import the `web-card/` folder as a project (framework: *Other*,
  no build command, output directory `.`). `vercel.json` adds the `/c/:slug`
  rewrite and security headers.
- **Netlify / Cloudflare Pages**: publish `web-card/`; `_redirects` and
  `_headers` provide the same behaviour.
- Any other static host: either rewrite `/c/*` to `/card.html`, or use
  `/card.html?s=<slug>` links (also supported).

## App links (open the app when it is installed)

Templates are in `.well-known/`:

- `apple-app-site-association`: replace `TEAMID` with your Apple Team ID
  (bundle id `app.tessera.cards` or your `APP_BUNDLE_ID`). It must be served
  as `application/json` without redirects (configured in `vercel.json` /
  `_headers`).
- `assetlinks.json`: replace the fingerprint with your app signing
  certificate's SHA-256 (EAS: `eas credentials` → Android → Keystore; Play
  App Signing: Play Console → App integrity).

The app declares the matching associated domain / intent filter from
`EXPO_PUBLIC_CARD_BASE_URL` in `app.config.ts`.

## Local preview

```bash
npx serve web-card
```

Open `http://localhost:3000/card.html?s=<slug>` (the `/c/<slug>` rewrite only
exists on the configured hosts).
