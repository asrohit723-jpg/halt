// Booking-scoped chat between the traveller and the host of the spot.
import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "./auth";
import { isPreview } from "./preview";
import { supabase } from "./supabase";

export interface ChatMessage {
  id: string;
  booking_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
  /** Set on a message that is still being sent. */
  pending?: boolean;
}

const COLUMNS = "id, booking_id, sender_id, body, created_at, read_at";
const key = (bookingId: string | undefined) => ["messages", bookingId] as const;
const unreadKey = (bookingId: string | undefined) =>
  ["messages", bookingId, "unread"] as const;

// Preview mode: threads live in memory, nothing reaches the server.
const PREVIEW_OTHER = "00000000-0000-4000-8000-0000000000bb";
const previewThreads: Record<string, ChatMessage[]> = {};
function previewThread(bookingId: string): ChatMessage[] {
  return (previewThreads[bookingId] ??= [
    {
      id: `${bookingId}-greeting`,
      booking_id: bookingId,
      sender_id: PREVIEW_OTHER,
      body: "Hi! Your bags are welcome here. Message me if your plans change.",
      created_at: new Date(Date.now() - 5 * 60_000).toISOString(),
      read_at: null,
    },
  ]);
}

const byTime = (a: ChatMessage, b: ChatMessage) =>
  a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0;
function addMessage(
  list: ChatMessage[] | undefined,
  m: ChatMessage,
): ChatMessage[] {
  const rest = (list ?? []).filter((x) => x.id !== m.id);
  return [...rest, m].sort(byTime);
}

/** All messages of a booking, oldest first, kept live over realtime. */
export function useMessages(bookingId: string | undefined) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: key(bookingId),
    enabled: !!bookingId,
    queryFn: async (): Promise<ChatMessage[]> => {
      if (isPreview()) return [...previewThread(bookingId!)];
      const { data, error } = await supabase
        .from("messages")
        .select(COLUMNS)
        .eq("booking_id", bookingId!)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as ChatMessage[];
    },
  });

  useEffect(() => {
    if (!bookingId || isPreview()) return;
    const channel = supabase
      .channel(`messages:${bookingId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `booking_id=eq.${bookingId}`,
        },
        (payload) => {
          const m = payload.new as ChatMessage;
          qc.setQueryData<ChatMessage[]>(key(bookingId), (old) => {
            // A message of mine that is still pending is replaced by the real row.
            const cleaned = (old ?? []).filter(
              (x) =>
                !(
                  x.pending &&
                  x.sender_id === m.sender_id &&
                  x.body === m.body
                ),
            );
            return addMessage(cleaned, m);
          });
          qc.invalidateQueries({ queryKey: unreadKey(bookingId) });
        },
      )
      // Read receipts arrive as updates.
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "messages",
          filter: `booking_id=eq.${bookingId}`,
        },
        (payload) => {
          const m = payload.new as ChatMessage;
          qc.setQueryData<ChatMessage[]>(key(bookingId), (old) =>
            old?.map((x) => (x.id === m.id ? { ...x, read_at: m.read_at } : x)),
          );
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [bookingId, qc]);

  return q;
}

/** Send a message. Appears at once, then is replaced by the stored row. */
export function useSendMessage(bookingId: string | undefined) {
  const qc = useQueryClient();
  const { session } = useAuth();
  const uid = session?.user.id;
  return useMutation({
    mutationFn: async (body: string): Promise<ChatMessage> => {
      const text = body.trim();
      if (!text) throw new Error("empty");
      if (isPreview()) {
        const m: ChatMessage = {
          id: `p-${Date.now()}`,
          booking_id: bookingId!,
          sender_id: uid!,
          body: text,
          created_at: new Date().toISOString(),
          read_at: null,
        };
        previewThread(bookingId!).push(m);
        return m;
      }
      const { data, error } = await supabase
        .from("messages")
        .insert({ booking_id: bookingId!, sender_id: uid!, body: text })
        .select(COLUMNS)
        .single();
      if (error) throw error;
      return data as ChatMessage;
    },
    onMutate: async (body) => {
      await qc.cancelQueries({ queryKey: key(bookingId) });
      const temp: ChatMessage = {
        id: `tmp-${Math.random().toString(36).slice(2)}`,
        booking_id: bookingId!,
        sender_id: uid!,
        body: body.trim(),
        created_at: new Date().toISOString(),
        read_at: null,
        pending: true,
      };
      qc.setQueryData<ChatMessage[]>(key(bookingId), (old) =>
        addMessage(old, temp),
      );
      return { tempId: temp.id };
    },
    onSuccess: (row, _body, ctx) => {
      qc.setQueryData<ChatMessage[]>(key(bookingId), (old) =>
        addMessage(
          (old ?? []).filter((x) => x.id !== ctx?.tempId),
          row,
        ),
      );
    },
    onError: (_e, _body, ctx) => {
      qc.setQueryData<ChatMessage[]>(key(bookingId), (old) =>
        (old ?? []).filter((x) => x.id !== ctx?.tempId),
      );
    },
  });
}

/** Marks the other party's messages as read. */
export async function markMessagesRead(bookingId: string) {
  if (isPreview()) {
    for (const m of previewThread(bookingId))
      m.read_at ??= new Date().toISOString();
    return;
  }
  await supabase.rpc("mark_messages_read", { p_booking: bookingId });
}

/** How many messages from the other party this booking's thread has not been read yet (for a badge on "Message"). */
export function useUnreadCount(bookingId: string | undefined) {
  const { session } = useAuth();
  const uid = session?.user.id;
  return useQuery({
    queryKey: unreadKey(bookingId),
    enabled: !!bookingId && !!uid,
    refetchInterval: 30_000,
    queryFn: async (): Promise<number> => {
      if (isPreview())
        return previewThread(bookingId!).filter(
          (m) => m.sender_id !== uid && !m.read_at,
        ).length;
      const { count, error } = await supabase
        .from("messages")
        .select("id", { count: "exact", head: true })
        .eq("booking_id", bookingId!)
        .neq("sender_id", uid!)
        .is("read_at", null);
      if (error) throw error;
      return count ?? 0;
    },
  });
}
