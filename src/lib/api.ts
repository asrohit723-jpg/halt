// Every write goes through an Edge Function. Mutating calls carry a client-generated
// request_id so double taps and retries never create duplicates.
import { randomUUID } from 'expo-crypto';
import { FunctionsHttpError } from '@supabase/supabase-js';

import { isPreview, previewFn } from './preview';
import { isConfigured, supabase } from './supabase';

export class ApiError extends Error {
  code: string;
  details?: unknown;
  constructor(code: string, message: string, details?: unknown) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

export function newRequestId(): string {
  return randomUUID();
}

/**
 * Calls an Edge Function. Pass a stable requestId (e.g. from useRef) when the same user action
 * might be retried, so the server returns the saved response instead of acting twice.
 */
export async function callFn<T = any>(
  name: string,
  body: Record<string, unknown> = {},
  opts: { requestId?: string; mutating?: boolean } = {},
): Promise<T> {
  if (isPreview()) {
    try {
      return (await previewFn(name, body)) as T;
    } catch (e: any) {
      throw new ApiError(e.code ?? 'preview_error', e.message, e.details);
    }
  }
  if (!isConfigured) throw new ApiError('not_configured', 'Halt is not connected to its server yet.');
  const mutating = opts.mutating ?? true;
  const payload = mutating ? { ...body, request_id: opts.requestId ?? newRequestId() } : body;
  const { data, error } = await supabase.functions.invoke(name, { body: payload });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      let j: any = null;
      try {
        j = await error.context.json();
      } catch {
        /* not json */
      }
      throw new ApiError(j?.error ?? 'http_error', j?.message ?? error.message, j?.details);
    }
    throw new ApiError('network', error.message);
  }
  return data as T;
}
