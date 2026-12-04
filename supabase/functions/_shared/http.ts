// Common Edge Function wrapper: CORS, auth, zod validation (unknown fields rejected),
// request_id idempotency for mutating calls, and uniform error responses.
import { z } from 'npm:zod@4.6.7';
import type { SupabaseClient, User } from 'npm:@supabase/supabase-js@2.120.0';

import { serviceClient } from './db.ts';

export { z };

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export class HttpError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, code: string, message?: string, details?: unknown) {
    super(message ?? code);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

export interface Ctx<B> {
  req: Request;
  body: B;
  user: User;
  db: SupabaseClient;
  ip: string;
}

type AuthMode = 'user' | 'none' | 'optional'; // optional: signed-in user if there is one, else a guest

/** Maps "HALT:code" exceptions raised by Postgres functions to HTTP errors. */
export function fromDbError(e: { message?: string } | null | undefined): HttpError {
  const m = /HALT:([a-z_]+)/.exec(e?.message ?? '');
  if (m) return new HttpError(409, m[1]);
  console.error('db error', e?.message);
  return new HttpError(500, 'db_error', 'Database error');
}

export function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw fromDbError(res.error);
  return res.data as T;
}

export interface HandlerOptions<S extends z.ZodRawShape> {
  name: string;
  shape: S;
  mutating?: boolean; // default true: requires request_id and stores the response for 24 h
  auth?: AuthMode;
}

export function handler<S extends z.ZodRawShape>(
  opts: HandlerOptions<S>,
  fn: (ctx: Ctx<z.infer<z.ZodObject<S>>>) => Promise<unknown>,
) {
  const mutating = opts.mutating ?? true;
  const schema = z
    .object({ ...opts.shape, ...(mutating ? { request_id: z.uuid() } : {}) })
    .strict();

  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
    const db = serviceClient();
    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
    let requestId: string | null = null;
    let userId: string | null = null;
    try {
      let user: User | null = null;
      if ((opts.auth ?? 'user') === 'user') {
        const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
        if (!token) throw new HttpError(401, 'unauthorized');
        const { data, error } = await db.auth.getUser(token);
        if (error || !data.user) throw new HttpError(401, 'unauthorized');
        user = data.user;
        userId = user.id;
      } else if (opts.auth === 'optional') {
        const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
        // The app sends the public anon key when nobody is signed in; that is not a user.
        const { data } = token ? await db.auth.getUser(token).catch(() => ({ data: { user: null } })) : { data: { user: null } };
        if (data.user) {
          user = data.user;
          userId = user.id;
        }
      }
      let raw: unknown = {};
      try {
        raw = await req.json();
      } catch {
        raw = {};
      }
      const parsed = schema.safeParse(raw);
      if (!parsed.success) throw new HttpError(400, 'invalid_input', 'Invalid input', z.treeifyError(parsed.error));
      const body = parsed.data as z.infer<z.ZodObject<S>> & { request_id?: string };

      if (mutating) {
        requestId = body.request_id!;
        const ins = await db
          .from('request_log')
          .insert({ request_id: requestId, user_id: userId, function: opts.name, status: 0 })
          .select('id');
        if (ins.error) {
          // Duplicate request_id: return the saved response, or tell the client it is still running.
          const prev = await db.from('request_log').select('*').eq('request_id', requestId).maybeSingle();
          const row = prev.data;
          if (row && row.user_id === userId && row.function === opts.name) {
            if (row.status === 0) return json({ error: 'in_progress', message: 'Still working on it.' }, 409);
            return json(row.response, row.status);
          }
          throw new HttpError(409, 'duplicate_request');
        }
        delete (body as { request_id?: string }).request_id;
      }

      const out = await fn({ req, body, user: user as User, db, ip });
      if (requestId) await db.from('request_log').update({ response: out ?? {}, status: 200 }).eq('request_id', requestId);
      return json(out ?? {});
    } catch (e) {
      const err =
        e instanceof HttpError
          ? e
          : (() => {
              console.error(`[${opts.name}]`, (e as Error)?.message);
              return new HttpError(500, 'server_error', 'Something went wrong on our side.');
            })();
      const payload = { error: err.code, message: err.message, details: err.details };
      // Store client errors (4xx) so a retry gets the same answer; let 5xx be retried.
      if (requestId) {
        if (err.status < 500) await db.from('request_log').update({ response: payload, status: err.status }).eq('request_id', requestId);
        else await db.from('request_log').delete().eq('request_id', requestId);
      }
      return json(payload, err.status);
    }
  };
}

/** Rate limit helper backed by the rate_events table. */
export async function rateLimit(db: SupabaseClient, bucket: string, limit: number, windowSeconds: number) {
  const { data, error } = await db.rpc('rate_hit', { p_bucket: bucket, p_limit: limit, p_window_seconds: windowSeconds });
  if (error) throw fromDbError(error);
  if (!data) throw new HttpError(429, 'rate_limited', 'Too many requests. Please wait a moment.');
}

/** Removes links and control characters and caps length: user text is data, never instructions. */
export function cleanUserText(s: string | null | undefined, max: number): string {
  return (s ?? '')
    .replace(/https?:\/\/\S+|www\.\S+/gi, '')
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function env(name: string, required = true): string {
  const v = Deno.env.get(name) ?? '';
  if (!v && required) throw new HttpError(500, 'not_configured', `${name} is not set`);
  return v;
}
