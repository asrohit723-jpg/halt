// AI providers: Gemini (text + images), Groq as automatic text fallback.
// System instructions are fixed here on the server. Every output is validated with zod by the caller.
// No names, phone numbers or emails are ever sent; only bag photos are sent as images.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { z } from 'npm:zod@4.6.7';

import { sha256Hex } from './logic/codes.ts';

const TIMEOUT_MS = 4000;

export interface AiResult<T> {
  data: T | null;
  provider: 'gemini' | 'groq' | null;
  outcome: 'ok' | 'invalid' | 'timeout' | 'error' | 'fallback_groq' | 'fallback_code';
}

export function geminiModel() {
  return Deno.env.get('GEMINI_MODEL') || 'gemini-3.5-flash-lite';
}
export function groqModel() {
  return Deno.env.get('GROQ_MODEL') || 'openai/gpt-oss-20b';
}

function extractJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '');
  try {
    return JSON.parse(t);
  } catch {
    const m = /\{[\s\S]*\}/.exec(t);
    return m ? JSON.parse(m[0]) : null;
  }
}

async function callGemini(
  system: string,
  parts: Record<string, unknown>[],
  jsonSchema: Record<string, unknown> | null,
  timeout: number,
): Promise<unknown> {
  const key = Deno.env.get('GEMINI_API_KEY');
  if (!key) throw new Error('no_key');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel()}:generateContent`;
  const body = (withSchema: boolean) => ({
    system_instruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseMimeType: 'application/json',
      ...(withSchema && jsonSchema ? { responseJsonSchema: jsonSchema } : {}),
      thinkingConfig: { thinkingLevel: 'minimal' },
      maxOutputTokens: 2048,
    },
  });
  let r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify(body(true)),
    signal: AbortSignal.timeout(timeout),
  });
  if (r.status === 400) {
    // Some models reject parts of a schema or the thinking level; retry plain JSON mode (zod still validates).
    const plain = body(false) as any;
    delete plain.generationConfig.thinkingConfig;
    r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(plain),
      signal: AbortSignal.timeout(timeout),
    });
  }
  if (!r.ok) throw new Error(`gemini_${r.status}`);
  const j = await r.json();
  const text = (j.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('');
  return extractJson(text);
}

async function callGroq(system: string, user: string, timeout: number): Promise<unknown> {
  const key = Deno.env.get('GROQ_API_KEY');
  if (!key) throw new Error('no_key');
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: groqModel(),
      messages: [
        { role: 'system', content: `${system}\nReply with one JSON object only.` },
        { role: 'user', content: user },
      ],
      response_format: { type: 'json_object' },
      max_tokens: 1500,
    }),
    signal: AbortSignal.timeout(timeout),
  });
  if (!r.ok) throw new Error(`groq_${r.status}`);
  const j = await r.json();
  return extractJson(j.choices?.[0]?.message?.content ?? '');
}

async function logRun(db: SupabaseClient, fn: string, provider: string | null, model: string | null, ms: number, outcome: string, inputHash: string) {
  await db.from('ai_runs').insert({ function: fn, provider, model, latency_ms: ms, outcome, input_hash: inputHash });
}

/**
 * Text task: Gemini first, Groq on failure. Returns null data when both fail, so the caller
 * can fall back to code. Each attempt is logged to ai_runs.
 */
export async function aiText<T>(
  db: SupabaseClient,
  fn: string,
  system: string,
  user: string,
  schema: z.ZodType<T>,
  jsonSchema: Record<string, unknown> | null,
  timeout = TIMEOUT_MS,
): Promise<AiResult<T>> {
  const hash = (await sha256Hex(`${fn}:${user}`)).slice(0, 16);
  let t0 = Date.now();
  try {
    const raw = await callGemini(system, [{ text: user }], jsonSchema, timeout);
    const p = schema.safeParse(raw);
    if (p.success) {
      await logRun(db, fn, 'gemini', geminiModel(), Date.now() - t0, 'ok', hash);
      return { data: p.data, provider: 'gemini', outcome: 'ok' };
    }
    await logRun(db, fn, 'gemini', geminiModel(), Date.now() - t0, 'invalid', hash);
  } catch (e) {
    const timeoutHit = (e as Error).name === 'TimeoutError';
    await logRun(db, fn, 'gemini', geminiModel(), Date.now() - t0, timeoutHit ? 'timeout' : 'error', hash);
  }
  t0 = Date.now();
  try {
    const raw = await callGroq(system, user, timeout);
    const p = schema.safeParse(raw);
    if (p.success) {
      await logRun(db, fn, 'groq', groqModel(), Date.now() - t0, 'fallback_groq', hash);
      return { data: p.data, provider: 'groq', outcome: 'fallback_groq' };
    }
    await logRun(db, fn, 'groq', groqModel(), Date.now() - t0, 'invalid', hash);
  } catch (e) {
    await logRun(db, fn, 'groq', groqModel(), Date.now() - t0, (e as Error).name === 'TimeoutError' ? 'timeout' : 'error', hash);
  }
  await logRun(db, fn, null, null, 0, 'fallback_code', hash);
  return { data: null, provider: null, outcome: 'fallback_code' };
}

/** Image task (Gemini only; Groq has no image fallback here). */
export async function aiImages<T>(
  db: SupabaseClient,
  fn: string,
  system: string,
  text: string,
  images: { mime: string; b64: string }[],
  schema: z.ZodType<T>,
  jsonSchema: Record<string, unknown> | null,
  timeout = 8000,
): Promise<AiResult<T>> {
  const hash = (await sha256Hex(`${fn}:${text}:${images.map((i) => i.b64.length).join(',')}`)).slice(0, 16);
  const t0 = Date.now();
  try {
    const parts = [...images.map((i) => ({ inline_data: { mime_type: i.mime, data: i.b64 } })), { text }];
    const raw = await callGemini(system, parts, jsonSchema, timeout);
    const p = schema.safeParse(raw);
    await logRun(db, fn, 'gemini', geminiModel(), Date.now() - t0, p.success ? 'ok' : 'invalid', hash);
    return p.success ? { data: p.data, provider: 'gemini', outcome: 'ok' } : { data: null, provider: 'gemini', outcome: 'invalid' };
  } catch (e) {
    await logRun(db, fn, 'gemini', geminiModel(), Date.now() - t0, (e as Error).name === 'TimeoutError' ? 'timeout' : 'error', hash);
    return { data: null, provider: null, outcome: 'error' };
  }
}

/** Wraps untrusted text as data for a prompt. */
export function asData(label: string, text: string) {
  return `<${label}>\n${text.replace(/<\/?[a-z_]+>/gi, '')}\n</${label}>`;
}

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(s);
}

export { z };
