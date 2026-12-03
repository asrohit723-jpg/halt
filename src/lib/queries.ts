import { useQuery } from '@tanstack/react-query';

import { useAuth } from './auth';
import { supabase } from './supabase';

export function useCredits() {
  const { session } = useAuth();
  return useQuery({
    queryKey: ['credits', session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase.from('credit_balances').select('currency, amount');
      if (error) throw error;
      return (data ?? []) as { currency: string; amount: number }[];
    },
  });
}
