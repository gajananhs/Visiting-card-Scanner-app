# Clerk + Supabase setup (Google sign-in only)

Tessera signs people in with **Clerk** (Google only) and keeps all data in **Supabase**, which accepts Clerk session tokens through its official Clerk third-party auth integration. Supabase Auth is no longer used, and its sign-ups are disabled.

Everything in this file marked **You** must be done by you in a dashboard. Do not paste secret keys into chat or commit them.

## How it works

| Piece | What it does |
|---|---|
| `@clerk/expo` in the app | Google sign-in (`useSSO`, `oauth_google`). The session is stored encrypted in the secure store and restored after a restart. Short-lived session tokens are refreshed by Clerk. |
| Supabase client | Created with `accessToken: () => clerk.session.getToken()`, so every database, Storage and Edge Function request carries the current Clerk session token. |
| Supabase third-party auth (Clerk) | Verifies the token's signature and issuer. The `role: authenticated` claim (added by Clerk's Supabase integration) selects the Postgres role. |
| RLS | `user_id = public.requesting_user_id()`, which is the token's `sub` when it is a Clerk user id (`user_…`), and otherwise null. Ownership columns are `text`. The owner can never be changed, and no client can write a row for anyone else. |
| Storage | Objects live under `<clerk user id>/…`. The first folder must equal the caller. |
| Edge Functions | Deployed with `verify_jwt = false`. Each function verifies the Clerk token itself (RS256 signature against Clerk's JWKS, issuer, expiry, role, `user_…` subject) and fails closed if it is not configured. |
| `delete-account` | Deletes the caller's files, then the caller's rows, then the Clerk user. The id comes only from the verified token. |

There is no identity-mapping table: Clerk ids are stored directly, as both vendors' guides recommend. The production audit found no Supabase users or rows, so nothing needed mapping. The migration refuses to run if data exists.

## 1. Create the Clerk application (You)

1. Go to https://dashboard.clerk.com and choose **Create application**. Name it **Tessera**.
2. Under sign-in options, enable **Google** only. Leave email, phone, username, password and every other provider off.
3. Go to **User & authentication**:
   - Turn **off** every method except Google: email address sign-in, email codes and links, passwords, phone, username, passkeys and Web3.
   - Make sure **no extra sign-up fields are required**, such as username, phone, or legal consent. Tessera's sign-in screen has a single Google button and cannot collect them.
4. **Development vs production.**
   - A Clerk **production** instance needs a domain you own. You add DNS records for it, for example `clerk.<your-domain>`.
   - No domain has been chosen for Tessera yet. For the beta you can use the **development** instance. Check its user limits and the "development" labels in Clerk's dashboard first.
   - Switching to production later gives new keys (`pk_live_…`). Repeat steps 2–6 with them.

## 2. Google OAuth credentials (You)

1. In Clerk, go to **User & authentication → SSO connections → Add connection → For all users → Google**.
2. Turn on **Enable for sign-up and sign-in** and **Use custom credentials**.
3. Copy the **Authorized Redirect URI** that Clerk shows.
4. In Google Cloud Console, go to **APIs & Services**:
   - **OAuth consent screen:** choose External, app name Tessera, scopes `email` and `profile`. While it is in *Testing*, add your ~20 testers' Google accounts as test users. Otherwise, publish it.
   - **Credentials → Create credentials → OAuth client ID → Web application.** Under *Authorized redirect URIs*, add the URI copied from Clerk.
5. Paste the Google **Client ID** and **Client Secret** into Clerk's Google connection and save. Enter them only in the Clerk dashboard.

The app uses Clerk's browser-based Google flow, so only the **Web** client is needed. An Android OAuth client is only for Clerk's optional native Google button, which Tessera does not use.

## 3. Native application settings in Clerk (You)

Go to Clerk Dashboard → **Native applications**:

1. **Enable the Native API.**
2. Add the Android app:
   - **Package name:** `app.tessera.cards`
   - **SHA-256 fingerprint** of the EAS signing certificate: `AE:79:C7:44:68:65:AB:F5:84:59:C4:E3:FB:A1:95:A7:03:F1:D2:C7:98:DB:35:08:81:53:A9:0E:36:26:45:CB`. This is read from the signed beta APK. Confirm it under expo.dev → Tessera → Credentials → Android.
3. **No redirect allowlist entry is needed for Android.** The Android app returns from Google to `clerk://app.tessera.cards.hosted-callback`. Clerk authorises that URL for the package registered in step 2, and the `@clerk/expo` config plugin adds its intent filter to the APK. Clerk Production was checked on 2026-12-12: it rejects `tessera://auth/callback` ("Redirect url mismatch") and accepts the `clerk://…hosted-callback` URL only for this package.
   - Only an iOS or web build would use `tessera://auth/callback`. That URL would then have to be added under **Allowlist for mobile SSO redirect**.

## 4. Connect Clerk to Supabase (You)

1. In Clerk, open https://dashboard.clerk.com/setup/supabase and choose **Activate Supabase integration**. This adds the `role: authenticated` claim to session tokens.
2. Copy the **Clerk domain** it shows, for example `xxxx.clerk.accounts.dev` or `clerk.<your-domain>`.
3. In Supabase (project *Tessera*), go to **Authentication → Sign In / Providers → Third-party auth → Add provider → Clerk**, paste the Clerk domain, and save.

The Clerk domain and the publishable key are not secrets: you can give them to Claude in chat. Claude can then also register the domain with Supabase (step 3) and set `CLERK_ISSUER` (step 5) through the Management API.

## 5. Edge Function secrets (You; enter secrets in the dashboard only)

In Supabase, go to **Edge Functions → Secrets** and add:

| Name | Value | Secret? |
|---|---|---|
| `CLERK_ISSUER` | `https://<clerk domain>`. This is Clerk Dashboard → API keys → **Frontend API URL**. | No |
| `CLERK_SECRET_KEY` | Clerk Dashboard → API keys → **Secret key** (`sk_…`). Used only by `delete-account` to delete the Clerk user. | **Yes.** It never goes in the app, EAS or chat. |

Until both are set, the functions refuse every request with "misconfigured". Nothing is ever deleted by mistake.

## 6. EAS environment variables

The `production` environment, used by the `production-apk` profile, needs:

| Variable | Status | Value |
|---|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | ✅ set | `https://zxtprlmajnvzktznzqzp.supabase.co` |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | ✅ set (matches the project) | public anon key |
| `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` | ❌ **missing** | `pk_test_…` or `pk_live_…` from Clerk → API keys |

Add the publishable key yourself (expo.dev → Tessera → Environment variables → production, visibility *Plain text*; it is public), or give it to Claude to add with `eas env:create`.

Sign-in is mandatory. Without the publishable key the app cannot be used: it stays on the sign-in screen and says sign-in isn't configured.

## 7. Verify (Claude, after steps 1–6)

```bash
SUPABASE_URL=… SUPABASE_ANON_KEY=… CLERK_SECRET_KEY=… node supabase/tests/live/clerk_e2e.mjs
```

```bash
SUPABASE_URL=… SUPABASE_ANON_KEY=… CLERK_SECRET_KEY=… npx jest -c jest.live.config.js
```

- `clerk_e2e.mjs` creates throwaway Clerk users A, B and C. It then checks token acceptance, new and returning users, RLS on every table, forged, expired and revoked tokens, Storage isolation in all four buckets, Edge Function authorization, and account deletion. It removes everything afterwards.
- `jest.live.config.js` runs the app's sync engine against production: offline queue, retries, offline-to-online upload, a second phone, and another account.

Creating sessions through Clerk's Backend API may be limited to development instances. Run these tests against the instance you configured.

## Rollback

`supabase/rollback/20261211000000_clerk_third_party_auth.down.sql` restores Supabase Auth ownership. It only runs while Tessera holds no rows or files, because Clerk ids cannot be converted back to UUIDs. Once real data exists, fix forward.

## Local data on phones

- Signing in never deletes local data.
- Rows created while signed out are attached to the account that signs in, and uploaded.
- Rows owned by a retired Supabase Auth account (UUID owners from old builds) are treated the same way, because no such account can ever sign in again.
- Only rows belonging to a *different Clerk account* trigger the "data from another account" prompt.
