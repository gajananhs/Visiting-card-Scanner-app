// Small HTTP helpers shared by Tessera's Edge Functions.
// Folders starting with "_" are not deployed as functions by the Supabase CLI.

export const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export type ErrorCode = 'not_configured' | 'unsupported' | 'rate_limited' | 'bad_request' | 'unauthorized' | 'refused';

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export function errorResponse(status: number, error: string, code?: ErrorCode): Response {
  return json(code ? { error, code } : { error }, status);
}

/** Handles CORS preflight and rejects anything that is not a POST. Returns null when the request may proceed. */
export function preflight(req: Request): Response | null {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return errorResponse(405, 'Method not allowed', 'bad_request');
  return null;
}
