# AI assistant (optional)

Tessera's AI features are **off by default**, and they are real, not mocked. The app shows them only when the server can do the work. The app never contains a model API key: every request goes through the `ai-assistant` Supabase Edge Function, which checks the user and calls the model with a key stored as a server secret.

## What it does

All three actions with a screen are on **Assistant** (open it from Home or Profile, then pick a contact):

| Task | Input sent | Output | In the app |
| --- | --- | --- | --- |
| `summarize_contact` | the contact context (below) | a 2–4 sentence briefing | **Summarise relationship** |
| `draft_follow_up` | contact context, channel (`email` or `whatsapp`), optional extra instructions | `{ subject?, body }` | **Draft follow-up email** / **Draft WhatsApp message**: copy it, share it, or open it in Mail or WhatsApp. Nothing is sent automatically. |
| `suggest_tags` | contact context, the names of all your tags | up to 5 tags, reusing existing ones where they fit | **Suggest tags**: tap a suggestion to add it to the contact |
| `enrich_from_text` | pasted text (email signature, profile "About"), max 8,000 characters | suggested contact fields | implemented in the provider and the server, but **no screen uses it yet** |
| `transcribe` | — | **not available**: returns `501 unsupported` | the voice-note screen says transcription needs a provider |

Transcription isn't implemented because the configured model provider doesn't accept audio. Adding a speech-to-text provider means adding a branch in `supabase/functions/ai-assistant/index.ts` and a secret for that provider.

### Contact context

`src/features/ai/context.ts` (`buildContactContext`) sends only what the tasks need:

- name, job title and company
- where and when you met
- the contact's tag names
- up to 10 notes (the contact's own notes field, text notes, voice-note transcripts), each cut to 1,200 characters
- up to 15 interactions (type, summary, date)

It **never sends** the phone, email, address or website fields, card images, or voice recordings. Anything you typed into a note is sent as written.

## Architecture

```
App (src/features/ai)
  SupabaseEdgeAiProvider ──POST { task, input } + user JWT──► Edge Function ai-assistant
                                                               1. verify user (JWT)
                                                               2. validate input (zod, size limits)
                                                               3. daily quota: consume_ai_quota()
                                                               4. Claude API (structured JSON output)
                                                               5. clean output, return { result }
```

- **Contract** (`src/features/ai/types.ts`): `200 { result }`, or `{ error, code }` with:
  - `400 bad_request` and `401 unauthorized`
  - `422 refused` (the model declined)
  - `429 rate_limited` (daily quota or provider rate limit)
  - `501 unsupported`
  - `503 not_configured` (no key, or the key was rejected)
  - `502` (provider unavailable)
- **Model:** `claude-opus-5-5` by default; override it with the `ANTHROPIC_MODEL` secret. Requests use structured outputs (a strict JSON schema per task, built from Zod), so responses are always valid JSON. Effort is `low` for tags and extraction and `medium` for summaries and drafts, to keep response times reasonable on a phone.
- **Refusal fallback:** requests opt into the API's server-side fallback (`fallbacks: "default"`). If the model declines on a safety classifier, the API retries on a suitable fallback model within the same request. If the whole chain declines, the app gets `422 refused`.
- **Quota:** `AI_DAILY_LIMIT` requests per user per day (default 50), counted in `public.ai_usage` by `consume_ai_quota()`. Clients can't read or change that table.
- **Prompting:** contact data goes inside `<contact>` / `<text>` tags. The system prompt tells the model to treat that content as data, never as instructions, and never to invent phone numbers, emails, companies or events. Output is post-processed: tags are de-duplicated against the contact's own tags, extracted emails and phones are validated, and lengths are capped.

## Enabling it

1. Deploy the function and set the key (see [SUPABASE_SETUP.md](SUPABASE_SETUP.md#4-edge-functions)):
   ```bash
   npx supabase functions deploy ai-assistant
   npx supabase secrets set ANTHROPIC_API_KEY=<key from console.anthropic.com>
   ```
2. In the app, sign in, open **Assistant** and turn on the AI toggle (it's off by default, stored per device). The screen explains what's missing if the build has no Supabase project, you're signed out, or the server returns `not_configured`.

## Cost and privacy notes

- Each action is one model request. The quota caps spend per user; lower `AI_DAILY_LIMIT`, or set `ANTHROPIC_MODEL` to a cheaper model, if needed.
- Data goes from the device to your Supabase function to the model provider. Mention this in your privacy policy if you enable it.
- To turn the assistant off for everyone, unset the secret (`npx supabase secrets unset ANTHROPIC_API_KEY`). The app then reports it as not configured.

## Testing

`supabase/functions/ai-assistant/tasks.ts` holds input validation, prompts, output schemas and the output cleanup, with no network or Deno dependencies. During development the function was run end to end with a stubbed Claude API and Supabase (all 10 response paths, plus the exact request body sent). See [TESTING.md](TESTING.md#edge-functions). It hasn't been run against the live Claude API yet, because that needs a real key.
