// Who someone is in Halt: a traveller, a host, or both. People sign up as one or the other
// (user_metadata.role, 'traveller' unless they chose 'host'). Someone who signed up as a traveller
// becomes a host by listing a place; a host becomes a traveller by booking. The switch between the
// two sides only appears for people who are both.
import { useQuery } from '@tanstack/react-query';

import { useAuth } from './auth';
import { isPreview } from './preview';
import { supabase } from './supabase';

export type Role = 'traveller' | 'host';

export function signedUpAs(meta: Record<string, unknown> | undefined): Role {
  return meta?.role === 'host' ? 'host' : 'traveller';
}

export function useRoles() {
  const { session } = useAuth();
  const uid = session?.user.id;
  const base = signedUpAs(session?.user.user_metadata);
  const q = useQuery({
    queryKey: ['roles', uid],
    enabled: !!uid,
    staleTime: 60_000,
    queryFn: async () => {
      if (isPreview()) return { spots: 1, bookings: 1 };
      const [s, b] = await Promise.all([
        supabase.from('spots').select('id', { count: 'exact', head: true }).eq('owner_id', uid!),
        supabase.from('bookings').select('id', { count: 'exact', head: true }).eq('traveller_id', uid!),
      ]);
      return { spots: s.count ?? 0, bookings: b.count ?? 0 };
    },
  });
  const isHost = base === 'host' || (q.data?.spots ?? 0) > 0;
  const isTraveller = base === 'traveller' || (q.data?.bookings ?? 0) > 0;
  return { base, isHost, isTraveller, both: isHost && isTraveller, loading: !!uid && q.isLoading };
}
