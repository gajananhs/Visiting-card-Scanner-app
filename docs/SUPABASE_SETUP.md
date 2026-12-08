# Supabase setup

Supabase is optional. Without it Tessera works fully offline on the device. Supabase adds:

- **Auth:** Google Sign-In only (Supabase Google provider, PKCE). There is no email/password UI, so no SMTP is needed.
- **Postgres:** a replica of the device data, protected by row level security.
- **Storage:** card images, voice notes, and card photos and logos.
- **Public card page:** the `get_public_card()` function, called by `web-card/` with the anon key.
- **Edge Functions:** `delete-account`, and the optional `ai-assistant`.

## 1. Create the project

1. Create a project at [supabase.com](https://supabase.com).
2. Copy **Project URL** and the **anon / publishable key** (Project Settings → API) into `.env.local` or EAS environment variables:
   ```
   EXPO_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon key>
   ```
   The service role key must **never** go in the app or the web page.

## 2. Apply the migrations

```bash
npx supabase login
npx supabase link --project-ref <ref>
npx supabase db push          # applies supabase/migrations/*.sql in order
```

| Migration | Creates |
| --- | --- |
| `20261208000000_init.sql` | `profiles` (with a sign-up trigger) and the 10 synced tables, mirroring the device schema. Also adds triggers that force `user_id = auth.uid()` and set `server_updated_at` from the server clock, RLS policies, pull indexes, three storage buckets with folder policies, `get_public_card(slug)` and `my_card_views()`. |
| `20261208000100_ai_quota.sql` | `ai_usage` (no client access) and `consume_ai_quota(limit)` for the assistant's daily quota |
| `20261208000200_table_grants.sql` | Table privileges: `authenticated` gets select/insert/update on the 11 synced tables; `anon` gets none. RLS decides which rows; without these grants a project whose default privileges omit them answers every query with `permission denied`. |

### What the policies enforce

- Every synced table has RLS on, with `select`, `insert` and `update` allowed only where `user_id = auth.uid()`. There is **no delete policy**: clients delete with `deleted_at`, so deletions replicate. Removing rows for real happens only through account deletion (cascade).
- An `enforce_owner` trigger overwrites `user_id` with `auth.uid()`, so a client can't write rows into someone else's account.
- `server_updated_at` is set with `clock_timestamp()` on every insert and update. Clients can't set it, so the pull cursor can be trusted.
- `digital_cards.view_count` can only be changed by `get_public_card()`. A trigger ignores client writes to it.
- **Public cards:** `anon` has no table access. `get_public_card(p_slug)` is `SECURITY DEFINER`. It returns only fields whose visibility flag is on, only for active, non-deleted cards, and only for well-formed slugs (14 base62 characters from a CSPRNG). It also counts the view.
- **Storage:**
  - `card-images` and `voice-notes` are private, and each user can read and write only objects under `<their uid>/…`.
  - `card-assets` (card photo and logo) is public-read, because the card page shows it; writes are still limited to the owner's folder.

The policies are tested. See [TESTING.md](TESTING.md#database-tests-rls).

## 3. Auth settings

Dashboard → Authentication → URL Configuration:

- **Site URL:** `tessera://auth/callback`
- **Redirect URLs:** `tessera://**`, plus `exp://**` while developing with a dev client on a LAN.

If you changed `APP_SCHEME`, use that scheme instead. The Google redirect lands in `src/app/auth/callback.tsx` (and in the in-app browser result); both share one code exchange in `src/services/supabase/oauth.ts`.

### Google Sign-In setup

The app opens Supabase's Google flow in an in-app browser and finishes with a PKCE code, so it needs a **Web application** OAuth client. No Android client, no SHA-256 fingerprint and no native Google SDK are involved.

1. Google Cloud Console → create or choose a project → **Google Auth Platform** → configure the consent screen (External, app name, support email). While it is in *Testing*, add each beta tester's Google address under **Audience → Test users** (up to 100).
2. **Clients → Create client → Web application.** Under *Authorized redirect URIs* add `https://<project-ref>.supabase.co/auth/v1/callback`. Copy the client ID and client secret.
3. Supabase Dashboard → Authentication → Providers → **Google**: enable it and paste the client ID and secret there. The secret lives only in Supabase; never put it in the app, in EAS variables or in git.
4. Keep the redirect allow list at `tessera://**` (section above).
5. Optional hardening once Google works: Authentication → Providers → **Email** → turn off, so password sign-ups can't be created through the API.

For local development, `supabase/config.toml` holds the same settings, so `npx supabase start` gives you a local stack.

## 4. Edge Functions

```bash
npx supabase functions deploy delete-account
npx supabase functions deploy ai-assistant        # optional
```

Both functions require a signed-in user (`verify_jwt = true`) and pin their dependencies in a per-function `deno.json`.

### delete-account

Called from Settings → Account → Delete account. It takes no configuration. It uses `SUPABASE_SERVICE_ROLE_KEY`, which Supabase gives every function automatically, to:

1. Remove every object under `<uid>/` in all three buckets.
2. Delete the auth user. All tables reference `auth.users` with `ON DELETE CASCADE`, so the user's rows go with it.

The app then wipes the device. App Store and Play Store rules require in-app account deletion, and this covers that.

### ai-assistant (optional)

The assistant is off until you add a model key:

```bash
npx supabase secrets set ANTHROPIC_API_KEY=<your key>
# optional
npx supabase secrets set AI_DAILY_LIMIT=50              # requests per user per day
npx supabase secrets set ANTHROPIC_MODEL=claude-opus-5-5
```

Without the key, the function returns `503 not_configured` and the app explains that the assistant isn't set up. See [AI.md](AI.md).

## 5. Public card site

Deploy `web-card/` to any static host (Netlify, Vercel, Cloudflare Pages, S3 + CloudFront). Then put the project URL and anon key in `web-card/assets/config.js`, and set `EXPO_PUBLIC_CARD_BASE_URL` in the app to the site's URL. Full steps: [web-card/README.md](../web-card/README.md).

## 6. Check it works

1. Tap **Continue with Google** in the app. After you pick an account the browser closes and you're signed in.
2. Add a contact. Within a few seconds Profile → Sync should show "Up to date", and the row appears in `public.contacts` with your `user_id`.
3. Sign in on a second device. The contact arrives there.
4. Create a digital card, make the email public and the phone hidden, then open the link QR on a phone without the app. Only the email shows, and **Save contact** downloads a `.vcf`.
