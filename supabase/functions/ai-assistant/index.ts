// ai-assistant — optional AI features for Tessera.
//
// The mobile app never holds a model API key. It calls this function with the
// signed-in user's JWT; the function checks the user, applies a daily quota,
// and calls the Claude API with ANTHROPIC_API_KEY stored as a function secret.
//
// Contract (see src/features/ai/types.ts):
//   POST { task, input }  ->  200 { result }
//   errors -> { error, code? } with 400 bad_request, 401, 422 refused,
//   429 rate_limited, 501 unsupported, 503 not_configured, 502 upstream failure.
//
// Secrets / env:
//   ANTHROPIC_API_KEY  (required to enable the assistant)
//   ANTHROPIC_MODEL    (optional, default claude-opus-5-5)
//   AI_DAILY_LIMIT     (optional, requests per user per day, default 50)
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { z } from 'zod';

import { authenticate } from '../_shared/auth.ts';
import { errorResponse, json, preflight } from '../_shared/http.ts';
import {
  buildPrompt,
  enrichmentSchema,
  followUpSchema,
  normalizeEnrichment,
  normalizeFollowUp,
  normalizeTags,
  requestSchema,
  summarySchema,
  SYSTEM_PROMPT,
  tagsSchema,
  type AssistantRequest,
} from './tasks.ts';

const DEFAULT_MODEL = 'claude-opus-5-5';

class RefusedError extends Error {}
class EmptyOutputError extends Error {}

let client: Anthropic | null = null;
function getClient(apiKey: string): Anthropic {
  client ??= new Anthropic({ apiKey, maxRetries: 2, timeout: 90_000 });
  return client;
}

async function generate<S extends z.ZodType>(
  anthropic: Anthropic,
  schema: S,
  prompt: { user: string; effort: 'low' | 'medium' },
): Promise<z.infer<S>> {
  const response = await anthropic.beta.messages.parse({
    model: Deno.env.get('ANTHROPIC_MODEL') || DEFAULT_MODEL,
    max_tokens: 16000,
    // If the model declines on a safety classifier, the API retries on a
    // suitable fallback model inside the same request.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: prompt.user }],
    output_config: { effort: prompt.effort, format: betaZodOutputFormat(schema) },
  });
  if (response.stop_reason === 'refusal') throw new RefusedError('refused');
  if (response.parsed_output == null) throw new EmptyOutputError(`no parsed output (stop_reason=${response.stop_reason})`);
  return response.parsed_output;
}

async function runTask(anthropic: Anthropic, req: Exclude<AssistantRequest, { task: 'transcribe' }>) {
  const prompt = buildPrompt(req);
  switch (req.task) {
    case 'summarize_contact': {
      const out = await generate(anthropic, summarySchema, prompt);
      return { summary: out.summary.trim() };
    }
    case 'draft_follow_up': {
      const out = await generate(anthropic, followUpSchema, prompt);
      return normalizeFollowUp(out, req.input.channel);
    }
    case 'suggest_tags': {
      const out = await generate(anthropic, tagsSchema, prompt);
      return { tags: normalizeTags(out.tags, req.input.contact.tags) };
    }
    case 'enrich_from_text': {
      const out = await generate(anthropic, enrichmentSchema, prompt);
      return { fields: normalizeEnrichment(out) };
    }
  }
}

Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;

  let auth;
  try {
    auth = await authenticate(req);
  } catch (e) {
    console.error('auth setup failed', e);
    return errorResponse(500, 'The function is misconfigured.');
  }
  if (!auth) return errorResponse(401, 'Please sign in to use the assistant.', 'unauthorized');

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse(400, 'Request body must be JSON.', 'bad_request');
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return errorResponse(400, 'Invalid request for the assistant.', 'bad_request');
  const request = parsed.data;

  if (request.task === 'transcribe') {
    return errorResponse(
      501,
      'Voice note transcription is not available: no speech-to-text provider is configured on the server.',
      'unsupported',
    );
  }

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!apiKey) return errorResponse(503, 'The AI assistant is not configured on this server.', 'not_configured');

  const dailyLimit = Number.parseInt(Deno.env.get('AI_DAILY_LIMIT') ?? '50', 10);
  const { data: allowed, error: quotaError } = await auth.userClient.rpc('consume_ai_quota', {
    p_daily_limit: Number.isFinite(dailyLimit) ? dailyLimit : 50,
  });
  if (quotaError) {
    console.error('quota check failed', quotaError);
    return errorResponse(500, 'Could not check your assistant quota.');
  }
  if (allowed !== true) {
    return errorResponse(429, "You've reached today's assistant limit. Try again tomorrow.", 'rate_limited');
  }

  try {
    const result = await runTask(getClient(apiKey), request);
    return json({ result });
  } catch (e) {
    if (e instanceof RefusedError) {
      return errorResponse(422, 'The assistant declined this request.', 'refused');
    }
    if (e instanceof Anthropic.RateLimitError) {
      return errorResponse(429, 'The assistant is busy right now. Try again in a minute.', 'rate_limited');
    }
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
      console.error('model provider rejected the API key', e.status);
      return errorResponse(503, 'The AI assistant is not configured correctly on this server.', 'not_configured');
    }
    if (e instanceof Anthropic.APIError) {
      console.error('model provider error', e.status, e.message);
      return errorResponse(502, 'The AI provider is temporarily unavailable. Try again shortly.');
    }
    console.error('assistant task failed', e);
    return errorResponse(502, 'The assistant could not complete this request.');
  }
});
