import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { isConfigured, supabase } from './supabase';
import i18n from '@/i18n';
import { useApp } from './store';
import { PREVIEW_PROFILE, PREVIEW_USER, usePreview } from './preview';

interface AuthCtx {
  session: Session | null;
  ready: boolean;
}

const Ctx = createContext<AuthCtx>({ session: null, ready: false });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!isConfigured);
  const qc = useQueryClient();

  useEffect(() => {
    if (!isConfigured) return;
    supabase.auth
      .getSession()
      .then(({ data }) => setSession(data.session))
      .catch(() => {})
      .finally(() => setReady(true));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      if (!s) qc.clear();
    });
    return () => data.subscription.unsubscribe();
  }, [qc]);

  const preview = usePreview((s) => s.on);
  const value = preview
    ? { session: { user: { id: PREVIEW_USER.id, email: PREVIEW_USER.email } } as unknown as Session, ready: true }
    : { session, ready };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  return useContext(Ctx);
}

export interface Profile {
  user_id: string;
  name: string | null;
  phone: string | null;
  language: string | null;
  display_currency: string | null;
  last_mode: 'traveller' | 'host' | null;
  is_demo: boolean;
  blocked_reason: string | null;
}

export function useProfile() {
  const { session } = useAuth();
  const setLanguage = useApp((s) => s.setLanguage);
  const q = useQuery({
    queryKey: ['profile', session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      if (usePreview.getState().on) return { ...PREVIEW_PROFILE, last_mode: useApp.getState().mode } as Profile;
      const { data, error } = await supabase.from('profiles').select('*').eq('user_id', session!.user.id).maybeSingle();
      if (error) throw error;
      return data as Profile | null;
    },
  });
  useEffect(() => {
    const lang = q.data?.language;
    if (lang && lang !== i18n.language) {
      i18n.changeLanguage(lang);
      setLanguage(lang);
    }
  }, [q.data?.language, setLanguage]);
  return q;
}

/** Profile fields the user may change directly (RLS limits updates to these columns). */
export async function updateProfile(userId: string, patch: Partial<Pick<Profile, 'name' | 'language' | 'display_currency' | 'last_mode'>>) {
  if (usePreview.getState().on) {
    Object.assign(PREVIEW_PROFILE, patch);
    return;
  }
  const { error } = await supabase.from('profiles').update(patch).eq('user_id', userId);
  if (error) throw error;
}
