import type { ContactDraft } from '@/types/models';

/**
 * Tessera's AI assistant is optional and off by default. The app never holds
 * an LLM API key: every request goes to the `ai-assistant` Supabase Edge
 * Function, which authenticates the user and calls the model provider with a
 * key stored as a server-side secret.
 *
 * Edge function contract (POST, JSON):
 *   request  { task: AiTask, input: object }
 *   success  200 { result: <task result> }
 *   failure  4xx/5xx { error: string, code?: 'not_configured' | 'unsupported' | 'rate_limited' | 'bad_request' | 'unauthorized' | 'refused' }
 *
 * Implementation: supabase/functions/ai-assistant (see docs/AI.md).
 */
export type AiTask = 'summarize_contact' | 'draft_follow_up' | 'suggest_tags' | 'enrich_from_text' | 'transcribe';

/** Only the fields needed for a task are sent; see `buildContactContext`. */
export interface AiContactContext {
  name: string;
  jobTitle: string;
  company: string;
  metAt: string;
  metOn: string | null;
  tags: string[];
  notes: string[];
  interactions: { type: string; summary: string; occurredAt: string }[];
}

export type FollowUpChannel = 'email' | 'whatsapp';

export interface FollowUpDraft {
  subject?: string;
  body: string;
}

/** Suggested contact fields extracted from free text — always shown for review, never saved automatically. */
export type EnrichmentSuggestion = Partial<
  Pick<ContactDraft, 'fullName' | 'jobTitle' | 'company' | 'department' | 'metAt' | 'notes'>
> & {
  phones?: string[];
  emails?: string[];
  websites?: string[];
};

export interface AiProvider {
  readonly name: string;
  summarizeContact(ctx: AiContactContext): Promise<string>;
  draftFollowUp(ctx: AiContactContext, channel: FollowUpChannel, instructions?: string): Promise<FollowUpDraft>;
  suggestTags(ctx: AiContactContext, existingTags: string[]): Promise<string[]>;
  enrichFromText(text: string): Promise<EnrichmentSuggestion>;
  /** Speech-to-text for voice notes. Fails with AiUnavailableError if the server has no transcription provider. */
  transcribe?(audio: { base64: string; mimeType: string }): Promise<string>;
}

export type AiUnavailableReason = 'disabled' | 'not_configured' | 'signed_out' | 'server_not_configured' | 'unsupported';

export class AiUnavailableError extends Error {
  constructor(
    public readonly reason: AiUnavailableReason,
    message: string,
  ) {
    super(message);
    this.name = 'AiUnavailableError';
  }
}

export class AiRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiRequestError';
  }
}
