import { useEffect, useMemo, useState } from "react";
import {
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useLocalSearchParams } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import {
  Avatar,
  ErrorState,
  IconButton,
  SkeletonList,
  SpotPhoto,
} from "@/components/ui";
import { useAuth } from "@/lib/auth";
import {
  markMessagesRead,
  type ChatMessage,
  useMessages,
  useSendMessage,
} from "@/lib/chat";
import { time } from "@/lib/format";
import { useBooking } from "@/lib/queries";
import { colors, MIN_TAP, radius, space, type } from "@/lib/theme";
import { useNow } from "@/lib/useNow";

type Item =
  | { kind: "day"; key: string; label: string }
  | {
      kind: "msg";
      key: string;
      m: ChatMessage;
      mine: boolean;
      seen: boolean;
      tail: boolean;
    };

const dayKey = (iso: string, tz?: string) => {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(
      new Date(iso),
    );
  } catch {
    return iso.slice(0, 10);
  }
};

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { session } = useAuth();
  const uid = session?.user.id;
  const bq = useBooking(id);
  const b = bq.data;
  const tz = b?.spots.timezone;
  const mq = useMessages(id);
  const send = useSendMessage(id);
  const now = useNow(60_000);
  const [text, setText] = useState("");
  const [kbOpen, setKbOpen] = useState(false);
  const isTraveller = !!b && !!uid && b.traveller_id === uid;

  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      () => setKbOpen(true),
    );
    const hide = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => setKbOpen(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const messages = mq.data;
  const incomingUnread = useMemo(
    () =>
      (messages ?? []).filter((m) => m.sender_id !== uid && !m.read_at).length,
    [messages, uid],
  );
  // Mark the other party's messages as read on open and whenever new ones arrive while the chat is open.
  useEffect(() => {
    if (!id || !uid || !incomingUnread) return;
    markMessagesRead(id)
      .then(() => qc.invalidateQueries({ queryKey: ["messages", id] }))
      .catch(() => {});
  }, [id, uid, incomingUnread, qc]);

  const label = (iso: string) => {
    const today = dayKey(new Date(now).toISOString(), tz);
    const yesterday = dayKey(new Date(now - 86_400_000).toISOString(), tz);
    const k = dayKey(iso, tz);
    if (k === today) return t("chat.today");
    if (k === yesterday) return t("chat.yesterday");
    try {
      return new Intl.DateTimeFormat(i18n.language, {
        weekday: "short",
        day: "numeric",
        month: "short",
        timeZone: tz,
      }).format(new Date(iso));
    } catch {
      return k;
    }
  };

  // Newest first, because the list is inverted (it opens at the newest message and keeps it in view).
  const items = useMemo(() => {
    const out: Item[] = [];
    const list = messages ?? [];
    const lastMine = [...list].reverse().find((m) => m.sender_id === uid);
    list.forEach((m, i) => {
      const prev = list[i - 1];
      const next = list[i + 1];
      if (!prev || dayKey(prev.created_at, tz) !== dayKey(m.created_at, tz))
        out.push({ kind: "day", key: `d-${m.id}`, label: label(m.created_at) });
      const tail =
        !next ||
        next.sender_id !== m.sender_id ||
        dayKey(next.created_at, tz) !== dayKey(m.created_at, tz);
      out.push({
        kind: "msg",
        key: m.id,
        m,
        mine: m.sender_id === uid,
        seen: !!m.read_at && lastMine?.id === m.id,
        tail,
      });
    });
    return out.reverse();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, uid, tz, i18n.language, now]);

  const submit = (body: string) => {
    const v = body.trim();
    if (!v || !b) return;
    send.mutate(v);
    setText("");
  };

  const chips = isTraveller
    ? [t("chat.quickLate"), t("chat.quickEarly"), t("chat.quickWhere")]
    : [t("chat.hostSafe"), t("chat.hostClose"), t("chat.hostSoon")];
  const hasSent = (messages ?? []).some((m) => m.sender_id === uid);

  const header = b ? (
    <View
      style={{
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
      }}
    >
      {isTraveller ? (
        <SpotPhoto
          spotType={b.spots.type}
          seed={b.spots.id}
          height={44}
          style={{ width: 44, borderRadius: radius.sm }}
        />
      ) : (
        <Avatar name={b.traveller_first_name ?? t("chat.guest")} size={44} />
      )}
      <View style={{ flex: 1 }}>
        <Text style={type.h3} numberOfLines={1}>
          {isTraveller
            ? b.spots.name
            : (b.traveller_first_name ?? t("chat.guest"))}
        </Text>
        <Text style={type.small} numberOfLines={1}>
          {isTraveller
            ? t("chat.dropoffAt", { when: time(b.drop_at, tz) })
            : t("chat.bags", { count: b.bag_count })}
        </Text>
      </View>
    </View>
  ) : (
    <View style={{ flex: 1 }} />
  );

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.bg }}
      edges={["top"]}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: space.md,
          paddingHorizontal: space.lg,
          paddingVertical: space.sm,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        }}
      >
        <IconButton
          icon="chevron-back"
          label={t("common.back")}
          onPress={() =>
            router.canGoBack()
              ? router.back()
              : router.replace("/(traveller)/bookings")
          }
        />
        {header}
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {bq.isError || mq.isError ? (
          <View style={{ padding: space.lg }}>
            <ErrorState
              error={bq.error ?? mq.error}
              onRetry={() => {
                bq.refetch();
                mq.refetch();
              }}
            />
          </View>
        ) : !b || !messages ? (
          <View style={{ padding: space.lg }}>
            <SkeletonList count={3} height={56} />
          </View>
        ) : (
          <FlatList
            style={{ flex: 1 }}
            data={items}
            inverted
            keyExtractor={(i) => i.key}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={
              Platform.OS === "ios" ? "interactive" : "on-drag"
            }
            contentContainerStyle={{
              paddingHorizontal: space.lg,
              paddingVertical: space.md,
            }}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={
              // An inverted list flips its empty component too.
              <View
                style={{
                  alignItems: "center",
                  gap: space.sm,
                  paddingVertical: space.xxxl,
                  transform: [{ scaleY: -1 }],
                }}
              >
                <Ionicons
                  name="chatbubbles-outline"
                  size={40}
                  color={colors.faint}
                />
                <Text style={[type.h3, { textAlign: "center" }]}>
                  {t("chat.emptyTitle")}
                </Text>
                <Text style={[type.small, { textAlign: "center" }]}>
                  {t("chat.emptyText")}
                </Text>
              </View>
            }
            renderItem={({ item }) =>
              item.kind === "day" ? (
                <Text
                  style={[
                    type.tiny,
                    {
                      textAlign: "center",
                      marginVertical: space.md,
                      fontWeight: "600",
                    },
                  ]}
                >
                  {item.label}
                </Text>
              ) : (
                <View
                  style={{
                    alignItems: item.mine ? "flex-end" : "flex-start",
                    marginBottom: item.tail ? space.md : 3,
                  }}
                >
                  <View
                    style={{
                      maxWidth: "80%",
                      paddingHorizontal: space.md + 2,
                      paddingVertical: space.sm + 2,
                      borderRadius: 20,
                      borderBottomRightRadius: item.mine && item.tail ? 6 : 20,
                      borderBottomLeftRadius: !item.mine && item.tail ? 6 : 20,
                      backgroundColor: item.mine
                        ? colors.accent
                        : colors.surface,
                      opacity: item.m.pending ? 0.6 : 1,
                    }}
                  >
                    <Text
                      style={[
                        type.body,
                        { color: item.mine ? colors.onAccent : colors.text },
                      ]}
                      selectable
                    >
                      {item.m.body}
                    </Text>
                  </View>
                  {item.tail ? (
                    <Text
                      style={[type.tiny, { marginTop: 4, marginHorizontal: 4 }]}
                    >
                      {time(item.m.created_at, tz)}
                      {item.seen ? ` · ${t("chat.seen")}` : ""}
                    </Text>
                  ) : null}
                </View>
              )
            }
          />
        )}

        {b && messages && !hasSent ? (
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: space.sm,
              paddingHorizontal: space.lg,
              paddingBottom: space.sm,
            }}
          >
            {chips.map((c) => (
              <Pressable
                key={c}
                onPress={() => submit(c)}
                accessibilityRole="button"
                style={{
                  paddingHorizontal: space.md + 2,
                  paddingVertical: space.sm,
                  borderRadius: radius.pill,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.bg,
                }}
              >
                <Text
                  style={[
                    type.small,
                    { color: colors.text, fontWeight: "500" },
                  ]}
                >
                  {c}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-end",
            gap: space.sm,
            paddingHorizontal: space.lg,
            paddingTop: space.sm,
            paddingBottom: kbOpen
              ? space.sm
              : Math.max(space.md, insets.bottom),
            borderTopWidth: 1,
            borderTopColor: colors.border,
            backgroundColor: colors.bg,
          }}
        >
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={t("chat.placeholder")}
            placeholderTextColor={colors.faint}
            multiline
            maxLength={1000}
            accessibilityLabel={t("chat.placeholder")}
            style={[
              type.body,
              {
                flex: 1,
                maxHeight: 120,
                minHeight: MIN_TAP,
                backgroundColor: colors.surface,
                borderRadius: 24,
                paddingHorizontal: space.lg,
                paddingTop: 13,
                paddingBottom: 13,
              },
            ]}
          />
          <Pressable
            onPress={() => submit(text)}
            disabled={!text.trim() || !b}
            accessibilityRole="button"
            accessibilityLabel={t("chat.send")}
            style={{
              width: MIN_TAP,
              height: MIN_TAP,
              borderRadius: MIN_TAP / 2,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: text.trim() ? colors.accent : colors.surfaceAlt,
            }}
          >
            <Ionicons
              name="arrow-up"
              size={22}
              color={text.trim() ? colors.onAccent : colors.faint}
            />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
