import { FunctionsFetchError, FunctionsHttpError, FunctionsRelayError, type SupabaseClient } from '@supabase/supabase-js';

import {
  AiRequestError,
  AiUnavailableError,
  type AiContactContext,
  type AiProvider,
  type AiTask,
  type EnrichmentSuggestion,
  type FollowUpChannel,
  type FollowUpDraft,
} from './types';

export const AI_FUNCTION_NAME = 'ai-assistant';

interface ErrorBody {
  error?: string;
  code?: string;
}

async function readErrorBody(error: FunctionsHttpError): Promise<{ status: number; body: ErrorBody }> {
  const response = error.context as Response | undefined;
  const status = response?.status ?? 500;
  try {
    const body = (await response?.json()) as ErrorBody;
    return { status, body: body ?? {} };
  } catch {
    return { status, body: {} };
  }
}

/** AI provider backed by the `ai-assistant` Supabase Edge Function. */
export class SupabaseEdgeAiProvider implements AiProvider {
  readonly name = 'Event Card Scanner AI (server)';

  constructor(private readonly client: SupabaseClient) {}

  private async call<T>(task: AiTask, input: object): Promise<T> {
    const { data, error } = await this.client.functions.invoke<{ result: T }>(AI_FUNCTION_NAME, {
      body: { task, input },
    });
    if (error) {
      if (error instanceof FunctionsHttpError) {
        const { status, body } = await readErrorBody(error);
        if (body.code === 'not_configured' || status === 503) {
          throw new AiUnavailableError(
            'server_not_configured',
            'The AI assistant is not set up on the server yet (missing model API key).',
          );
        }
        if (body.code === 'unsupported' || status === 501) {
          throw new AiUnavailableError('unsupported', body.error ?? 'This assistant feature is not available on the server.');
        }
        if (status === 401) throw new AiUnavailableError('signed_out', 'Please sign in again to use the assistant.');
        if (status === 429 || body.code === 'rate_limited') {
          throw new AiRequestError('Too many requests right now — try again in a minute.');
        }
        throw new AiRequestError(body.error ?? 'The assistant could not complete this request.');
      }
      if (error instanceof FunctionsRelayError) {
        throw new AiUnavailableError(
          'server_not_configured',
          'The ai-assistant function is not deployed to your Supabase project.',
        );
      }
      if (error instanceof FunctionsFetchError) {
        throw new AiRequestError('No connection. The assistant needs internet access.');
      }
      throw new AiRequestError(error instanceof Error ? error.message : 'The assistant request failed.');
    }
    if (!data || typeof data !== 'object' || !('result' in data)) {
      throw new AiRequestError('The assistant returned an unexpected response.');
    }
    return data.result;
  }

  async summarizeContact(ctx: AiContactContext): Promise<string> {
    const r = await this.call<{ summary: string }>('summarize_contact', { contact: ctx });
    return r.summary;
  }

  draftFollowUp(ctx: AiContactContext, channel: FollowUpChannel, instructions?: string): Promise<FollowUpDraft> {
    return this.call<FollowUpDraft>('draft_follow_up', { contact: ctx, channel, instructions: instructions ?? '' });
  }

  async suggestTags(ctx: AiContactContext, existingTags: string[]): Promise<string[]> {
    const r = await this.call<{ tags: string[] }>('suggest_tags', { contact: ctx, existingTags });
    return Array.isArray(r.tags) ? r.tags.filter((t) => typeof t === 'string' && t.trim()).slice(0, 8) : [];
  }

  async enrichFromText(text: string): Promise<EnrichmentSuggestion> {
    const r = await this.call<{ fields: EnrichmentSuggestion }>('enrich_from_text', { text: text.slice(0, 8000) });
    return r.fields ?? {};
  }

  async transcribe(audio: { base64: string; mimeType: string }): Promise<string> {
    const r = await this.call<{ transcript: string }>('transcribe', audio);
    return r.transcript;
  }
}
