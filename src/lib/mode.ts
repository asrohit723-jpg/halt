import { router } from 'expo-router';

import { updateProfile } from './auth';
import { useApp, type Mode } from './store';
import { supabase } from './supabase';
import { isPreview } from './preview';

/** Switch persona. Going to host mode without a spot opens host onboarding. */
export async function switchMode(userId: string | undefined, to: Mode) {
  if (to === 'host' && userId && !isPreview()) {
    const { data } = await supabase.from('spots').select('id').eq('owner_id', userId).limit(1);
    if (!data?.length) {
      router.push('/host/onboarding');
      return;
    }
  }
  useApp.getState().setMode(to);
  if (userId) updateProfile(userId, { last_mode: to }).catch(() => {});
  router.replace(to === 'host' ? '/(host)/today' : '/(traveller)/home');
}
