/**
 * recover-sign-in: a recovery code in place of the authenticator, and for nothing else.
 *
 * Someone who has signed in with their password and lost their phone cannot remove their own authenticator: only a session at the second level can
 * do that, which is the point of having one. So the removal runs here, holding the secret key, after the database has said the code is good and spent
 * it. This is the second place the secret key is used, after `accept-invite`, and it is reviewed with the same care: the key is in this function's
 * environment and nowhere else, and this function holds no table grant. Its whole reach is two calls it makes with the key: `spend_recovery_code`
 * (service_role only) and the auth admin API for the caller's own authenticators.
 *
 * The decision is in `core.ts`, which is tested. This file only connects it.
 *
 * Whose authenticator is removed is read from the session token and from nothing else, so a code cannot be used against anyone but the person
 * signed in. Public sign-up stays off and this creates no account.
 *
 * Deploy:  supabase functions deploy recover-sign-in --use-api
 * Secrets: the same SERVICE_ROLE_KEY that accept-invite uses (supabase secrets set SERVICE_ROLE_KEY=sb_secret_...), already set.
 */

import { createClient } from 'jsr:@supabase/supabase-js@2';
import { MESSAGES, recoverSignIn, type Deps, type Verdict } from './core.ts';

/** Where the app is served from; a wildcard would let any page drive this from a visitor's browser. */
const ALLOWED_ORIGINS = new Set([
  'https://venkatesh-knr.github.io',
  'http://localhost:5173',
  'http://localhost:4173',
]);

function corsHeaders(origin: string | null): Record<string, string> {
  const allowed = origin !== null && ALLOWED_ORIGINS.has(origin);
  return {
    'Access-Control-Allow-Origin': allowed ? origin : 'null',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function json(body: unknown, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) },
  });
}

/** The database's answer as the core expects it, or null for anything that is not one. */
function asVerdict(data: unknown): Verdict | null {
  if (typeof data !== 'object' || data === null) return null;
  const answer = data as { result?: unknown; left?: unknown; remaining?: unknown; until?: unknown };
  if (answer.result === 'ok' && typeof answer.left === 'number') return { result: 'ok', left: answer.left };
  if (answer.result === 'invalid' && typeof answer.remaining === 'number') return { result: 'invalid', remaining: answer.remaining };
  if (answer.result === 'locked' && typeof answer.until === 'string') return { result: 'locked', until: answer.until };
  return null;
}

Deno.serve(async (request: Request): Promise<Response> => {
  const origin = request.headers.get('Origin');

  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405, origin);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: MESSAGES.badRequest }, 400, origin);
  }

  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SERVICE_ROLE_KEY');
  if (url === undefined || serviceKey === undefined) {
    console.error('recover-sign-in is not configured: SUPABASE_URL or SERVICE_ROLE_KEY is missing.');
    return json({ error: MESSAGES.notConfigured }, 500, origin);
  }

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  const deps: Deps = {
    userFromToken: async (token) => {
      const { data, error } = await admin.auth.getUser(token);
      return error !== null || data.user === null ? null : { id: data.user.id };
    },
    spend: async (authUserId, code) => {
      const { data, error } = await admin.rpc('spend_recovery_code', { for_auth_user: authUserId, code });
      if (error !== null) {
        console.error('spend_recovery_code failed', error.message);
        return null;
      }
      return asVerdict(data);
    },
    factorIds: async (authUserId) => {
      const { data, error } = await admin.auth.admin.mfa.listFactors({ userId: authUserId });
      if (error !== null) {
        console.error('listFactors failed', error.message);
        return null;
      }
      return data.factors.map((factor) => factor.id);
    },
    deleteFactor: async (authUserId, factorId) => {
      const { error } = await admin.auth.admin.mfa.deleteFactor({ id: factorId, userId: authUserId });
      if (error !== null) console.error('deleteFactor failed', error.message);
      return error === null;
    },
  };

  const outcome = await recoverSignIn({ authorization: request.headers.get('Authorization'), body }, deps);
  return json(outcome.body, outcome.status, origin);
});
