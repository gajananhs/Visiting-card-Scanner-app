# Tessera public card site

A tiny static site that shows a Tessera digital business card at
`https://<your-card-domain>/c/<slug>` — the URL encoded in the QR code. People
who receive a card **don't need the app**: they see the card, can call / email /
WhatsApp, and tap **Save contact** to download a vCard (`.vcf`).

No build step, no framework, no analytics or third-party scripts.

## How it works

1. `card.html` loads `assets/app.js`, which reads the slug from the URL.
2. It calls the Supabase RPC `public.get_public_card(p_slug)` with the
   project's **anon** key. The function (see `supabase/migrations`) is
   `SECURITY DEFINER` and returns **only the fields the owner marked public**,
   or `null` if the card is unknown, inactive or deleted. Private fields never
   leave the database.
3. The card is rendered with the same five templates as the app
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

## Deploy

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
